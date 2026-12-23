#!/bin/sh
# Runs the load of Stage 1.7 ($RATE requests a second, 50 by default, for 5 minutes, load/charges.js) from
# a Job inside the cluster, and takes one service copy away in the middle (after $KILL_AT seconds, default 150):
# KILL=crash kills its process with SIGKILL (the default); KILL=delete deletes the pod by force.
# Writes the k6 summary to the standard output when it ends. Needs the cluster up (deploy/cluster-up.sh).
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
KILL_AT=${KILL_AT:-150}
KILL=${KILL:-crash}
RATE=${RATE:-50}
node=k3d-charge-server-0
# This cluster and no other, whatever context is selected.
kubectl() { command kubectl --context k3d-charge "$@"; }

# k6's image goes in the same way as the others in cluster-up.sh (one platform, then ctr), unless it is there.
if ! docker exec "$node" ctr -n k8s.io images ls -q | grep -q 'grafana/k6:1.1.0'; then
    docker pull grafana/k6:1.1.0 >/dev/null
    docker save --platform linux/amd64 -o /tmp/k6.tar grafana/k6:1.1.0
    docker cp /tmp/k6.tar "$node:/tmp/k6.tar"
    docker exec "$node" ctr -n k8s.io images import --platform linux/amd64 /tmp/k6.tar >/dev/null
    docker exec "$node" rm -f /tmp/k6.tar
    rm -f /tmp/k6.tar
fi

kubectl -n charge delete job k6 --ignore-not-found >/dev/null
kubectl -n charge create configmap k6-script --from-file="$root/load/charges.js" --dry-run=client -o yaml | kubectl apply -f - >/dev/null
sed "s/name: RATE, value: \"50\"/name: RATE, value: \"$RATE\"/" "$root/deploy/load/k6-job.yaml" | kubectl apply -f - >/dev/null
echo "load started at $(date +%H:%M:%S)"

sleep "$KILL_AT"
victim=$(kubectl -n charge get pods -l app=charge-service -o jsonpath='{.items[0].metadata.name}')
echo "$KILL: $victim at $(date +%H:%M:%S) (copies: $(kubectl -n charge get deploy charge-service -o jsonpath='{.status.readyReplicas}/{.spec.replicas}'))"
if [ "$KILL" = crash ]; then
    # SIGKILL to the container's process, from the node: the JVM gets no time to tell Kafka it is leaving,
    # as in a crash. (`kubectl delete --force` is not that: the process still gets SIGTERM first, and its
    # consumers leave the group in order.)
    id=$(kubectl -n charge get pod "$victim" -o jsonpath='{.status.containerStatuses[0].containerID}')
    docker exec "$node" ctr -n k8s.io tasks kill -s SIGKILL "${id#containerd://}"
else
    kubectl -n charge delete pod "$victim" --grace-period=0 --force --wait=false 2>&1 | tail -1
fi

# The Job ends as complete or, when a k6 threshold is missed, as failed: wait for either.
waited=0
until [ -n "$(kubectl -n charge get job k6 -o jsonpath='{.status.succeeded}{.status.failed}')" ]; do
    [ "$waited" -lt 900 ] || { echo "the k6 job did not end in 900 s" >&2; exit 1; }
    sleep 10; waited=$((waited + 10))
done
kubectl -n charge logs job/k6
[ "$(kubectl -n charge get job k6 -o jsonpath='{.status.succeeded}')" = 1 ] || { echo "a k6 threshold was missed" >&2; exit 1; }
