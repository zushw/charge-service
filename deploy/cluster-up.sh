#!/bin/sh
# Brings the whole system up on the local cluster, in the Ubuntu where the Docker engine is:
# creates the cluster `charge` or starts it, loads the four images from the engine into it, applies
# deploy/k8s and waits until every pod is ready. Needs deploy/build-images.sh to have run.
# The cluster's settings and what it costs in memory are in deploy/README.md.
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
cluster=charge
# Every command below names this cluster: without it kubectl acts on whatever context happens to be
# selected on the machine, which need not be this one.
kubectl() { command kubectl --context "k3d-$cluster" "$@"; }

if k3d cluster list "$cluster" >/dev/null 2>&1; then
    k3d cluster start "$cluster" >/dev/null   # a no-op on a running cluster; a failure stops the script
else
    k3d cluster create "$cluster" --servers 1 --agents 0 --no-lb \
        --image rancher/k3s:v1.36.8-k3s1 \
        --k3s-arg "--disable=traefik@server:0" --k3s-arg "--disable=servicelb@server:0" \
        --wait --timeout 300s
fi

# Loaded from the engine, so applying pulls nothing from the internet. `k3d image import` is not used:
# with this engine (Docker 29, images kept by containerd) it fails with "content digest ... not
# found", because the archive lists the other platforms of an image whose content is not there. Saving
# one platform and importing that one works.
node="k3d-$cluster-server-0"
for image in charge-service:dev fake-provider:dev postgres:17-alpine apache/kafka-native:4.1.0; do
    tar=/tmp/cluster-image.tar
    docker save --platform linux/amd64 -o "$tar" "$image"
    docker cp "$tar" "$node:$tar"
    docker exec "$node" ctr -n k8s.io images import --platform linux/amd64 "$tar" >/dev/null
    docker exec "$node" rm -f "$tar"
    rm -f "$tar"
    echo "imported $image"
done

# KEDA before the manifests: scaling.yaml is one of its resources, and its admission webhook has to be
# answering when that is applied. The manifest is 782,690 bytes, from the release page of version 2.21.2,
# and is applied only if it is the one whose SHA-256 GitHub shows for that release file.
keda=$(mktemp)
curl -fsSL -o "$keda" https://github.com/kedacore/keda/releases/download/v2.21.2/keda-2.21.2.yaml
echo "92f869dfbc7f028cdde5f976dc6d3851d746783c47c2f8f68d8ff689f97c89e0  $keda" | sha256sum -c - >/dev/null
kubectl apply --server-side -f "$keda" >/dev/null
rm -f "$keda"
for workload in keda-operator keda-metrics-apiserver keda-admission; do
    kubectl -n keda rollout status "deployment/$workload" --timeout=300s
done

kubectl apply -k "$root/deploy/k8s"
# The images keep their tag from one build to the next, so on a second run nothing above would replace
# the running pods: restart the two built here.
kubectl -n charge rollout restart deployment/charge-service deployment/provider >/dev/null
for workload in statefulset/postgres statefulset/kafka deployment/provider deployment/charge-service; do
    kubectl -n charge rollout status "$workload" --timeout=300s
done
kubectl -n charge get pods
