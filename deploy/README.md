# deploy

Everything that puts the system on a local Kubernetes cluster. Nothing here ships in an image: the
two jars are built from `service/` and `provider/`, and this folder only says how they run.

The cluster is for one machine, the owner's. It uses k3d (k3s, the small Kubernetes, in Docker) and
runs **inside the Ubuntu of WSL**, where the Docker engine is; nothing is installed on Windows.

## What is installed, and from where

| What | Version | Size | Source | Where |
|---|---|---|---|---|
| k3d | v5.9.0 | 24,887,458 bytes | `github.com/k3d-io/k3d/releases` | `/usr/local/bin/k3d` |
| kubectl | v1.36.8 | 59,662,498 bytes | `dl.k8s.io/release/v1.36.8` | `/usr/local/bin/kubectl` |
| KEDA | 2.21.2 | 782,690 bytes (the manifest) | `github.com/kedacore/keda/releases` | in the cluster |

Both programs were checked against the SHA-256 their publishers give (`checksums.txt` of k3d,
`kubectl.sha256` of kubernetes) before being installed; the two values matched.

Images pulled into the Docker engine by k3d (`docker images`): `rancher/k3s:v1.36.8-k3s1` 357 MB and
`ghcr.io/k3d-io/k3d-tools:5.9.0` 35 MB. Pulled by the cluster for KEDA: the admission webhooks
(32,385,637 bytes) and the metrics apiserver (74,858,198 bytes); the operator's size was not printed.

**Why kubectl 1.36 and not the newest (1.38):** kubectl is supported one minor version either side of
the cluster's server (<https://kubernetes.io/releases/version-skew-policy/>), and the cluster is 1.36
because that is inside the range the KEDA 2.21 documentation says it was tested with, 1.34 to 1.36
(<https://keda.sh/docs/2.21/deploy/>).

## The images

`deploy/docker/` has one Dockerfile for the service and one for the fake provider. Both start from
`eclipse-temurin:21-jre` (Docker Hub; 115,552,798 bytes as stored, 462 MB as `docker images` shows
it), the same Temurin 21 that CI builds with, copy one jar and run it as the fixed user `10001`, never
root. The service image has no profile and no key: everything comes in as environment variables.

```bash
./mvnw -DskipTests package
sh deploy/build-images.sh      # in the Ubuntu, where the Docker engine is
```

It produces `charge-service:dev` (570 MB) and `fake-provider:dev` (462 MB). Proof, 2026-12-20: both
containers started against PostgreSQL and Kafka from compose on the host network, with
`SPRING_PROFILES_ACTIVE=local` and `-Xmx384m` for the service; `/actuator/health` answered `UP`;
`docker exec ... id` showed `uid=10001(app)` in both; a charge posted with the local key went
`PENDING` and then `SUCCEEDED`. After that one charge the service container held 318.5 MiB and the
provider 50.9 MiB (`docker stats --no-stream`); this is idle memory, and the pod limits are set from
the load run, not from it.

## Create it, and stop it

```bash
k3d cluster create charge --servers 1 --agents 0 --no-lb \
  --image rancher/k3s:v1.36.8-k3s1 \
  --k3s-arg "--disable=traefik@server:0" --k3s-arg "--disable=servicelb@server:0" \
  --wait --timeout 300s
kubectl apply --server-side -f https://github.com/kedacore/keda/releases/download/v2.21.2/keda-2.21.2.yaml
```

Traefik (an ingress) and servicelb (a load balancer) are switched off: nothing here uses them, and
every pod counts against the engine's 3917 MB. Metrics-server stays, so `kubectl top` shows memory.

The first start took about 3 minutes to pull the k3s image and about 3 more for KEDA's images. After
that:

```bash
k3d cluster stop charge     # frees the memory, keeps the images and the state
k3d cluster start charge
```

## What an empty cluster costs (measured 2026-12-20)

`free -m` in the Ubuntu, the column "used", and the Docker engine's total of 3917 MB:

| | used (MB) | difference to before |
|---|---|---|
| before anything | 473 | — |
| one-node cluster, 60 s after it was ready | 878 | +405 |
| cluster with KEDA, 90 s after its three pods were ready | 1093 | +620 |

The container of the node alone: `docker stats --no-stream` showed 585.8 MiB. By pod
(`kubectl top pods -A`): the three KEDA pods 10, 28 and 24 MiB, coredns 11, local-path 7,
metrics-server 19. The plan's limit for this step was 1200 MB; 620 MB is within it, and 2823 MB
remain available for PostgreSQL, Kafka, the provider and up to three service pods.

## Remove it

```bash
k3d cluster delete charge
rm /usr/local/bin/k3d /usr/local/bin/kubectl
docker rmi rancher/k3s:v1.36.8-k3s1 ghcr.io/k3d-io/k3d-tools:5.9.0
```
