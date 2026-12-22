#!/bin/sh
# After a load run on the cluster (deploy/run-load.sh), once the queue has drained: asks the database
# whether anything was lost or doubled (load/check.sql) and compares it with what the provider
# recorded. Exits 1 on any difference.
#
# The comparison means something only when the database and the provider started empty together,
# since the provider keeps its payments in memory:
#   kubectl --context k3d-charge -n charge delete pod postgres-0
#   kubectl --context k3d-charge -n charge rollout restart deployment/provider deployment/charge-service
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
kubectl() { command kubectl --context k3d-charge "$@"; }
sql() { kubectl -n charge exec -i postgres-0 -- psql -U charges -d charges -v ON_ERROR_STOP=1 -At -F '|' "$@"; }

report=$(sql < "$root/load/check.sql")
echo "$report"
succeeded=$(sql -c "select count(*) from charge where status = 'SUCCEEDED'")
failed=$(sql -c "select count(*) from charge where status = 'FAILED'")
provider=$(kubectl get --raw /api/v1/namespaces/charge/services/provider:8081/proxy/payments)
echo "database: SUCCEEDED $succeeded, FAILED $failed"
echo "provider: $provider"

field() { echo "$provider" | sed -n "s/.*\"$1\":\([0-9]*\).*/\1/p"; }
wrong=0
# All four checks of load/check.sql must be there and be zero: a missing line is not a clean one.
[ "$(echo "$report" | grep -c '^problems:.*|0$')" = 4 ] ||
    { echo "WRONG: the database has lost or doubled something, or a check did not run" >&2; wrong=1; }
[ $((succeeded + failed)) -gt 0 ] || { echo "WRONG: there is no finished charge to compare" >&2; wrong=1; }
[ "$(field approved)" = "$succeeded" ] || { echo "WRONG: payments approved and charges SUCCEEDED differ" >&2; wrong=1; }
[ "$(field declined)" = "$failed" ] || { echo "WRONG: payments declined and charges FAILED differ" >&2; wrong=1; }
[ "$(field askedAgain)" = 0 ] || { echo "WRONG: the provider was asked to charge a recorded payment again" >&2; wrong=1; }
[ "$wrong" = 0 ] && echo "the database and the provider agree"
exit "$wrong"
