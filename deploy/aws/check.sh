#!/bin/sh
# What `terraform test` cannot see, checked without an AWS account. CI runs it; it needs
# `terraform init -backend=false` done, and Docker's compose command (no engine). It writes no file.
set -eu
cd "$(dirname "$0")"
tf=${TERRAFORM:-terraform}
fail() { echo "WRONG: $1" >&2; exit 1; }

# A rule or a permission written as its own resource does not show in the tests of the group and of
# the role policy.
if grep -nE "aws_vpc_security_group_ingress_rule|aws_security_group_rule" ./*.tf; then fail "an inbound rule of its own"; fi
if grep -nE "aws_iam_role_policy_attachment|aws_iam_policy_attachment|managed_policy_arns|inline_policy" ./*.tf; then fail "a policy attached to the role"; fi
[ "$(cat ./*.tf | grep -c '^resource "aws_iam_role_policy" ')" = 1 ] || fail "the role has not exactly one policy"

# Only the service publishes a port, and only on the machine's own address.
compose=$(DB_PASSWORD=x OPERATOR_API_KEY=x docker compose -f compose.yaml config)
[ "$(echo "$compose" | grep -c 'published:')" = 1 ] || fail "not exactly one published port"
[ "$(echo "$compose" | grep -c 'host_ip: 127.0.0.1')" = 1 ] || fail "the published port is not on 127.0.0.1"

# The start script as the machine receives it, and the one it writes, which sh reads only when apart.
boot=$(echo 'templatefile("boot.sh.tftpl", {region="us-east-1", name="charge-service", registry="r.example", service_image="r.example/charge-service", provider_image="r.example/fake-provider", compose=file("compose.yaml")})' |
  "$tf" console | tr -d '\r' | sed '1d;$d')
start=$(printf '%s\n' "$boot" | sed -n "/<<'START'\$/,/^START\$/p" | sed '1d;$d')
[ -n "$boot" ] && [ -n "$start" ] || fail "the start script did not render"
printf '%s\n' "$boot" | sh -n
printf '%s\n' "$start" | sh -n
echo "ok: inbound rules, role, published port, start scripts"
