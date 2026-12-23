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

To install the two programs (as root in the Ubuntu; each is checked against its publisher's SHA-256
before being installed):

```bash
cd /tmp
curl -fsSL -o k3d-linux-amd64 https://github.com/k3d-io/k3d/releases/download/v5.9.0/k3d-linux-amd64
curl -fsSL https://github.com/k3d-io/k3d/releases/download/v5.9.0/checksums.txt | grep 'k3d-linux-amd64$' | sed 's#[^ ]*/##' | sha256sum -c -
curl -fsSL -o kubectl https://dl.k8s.io/release/v1.36.8/bin/linux/amd64/kubectl
echo "$(curl -fsSL https://dl.k8s.io/release/v1.36.8/bin/linux/amd64/kubectl.sha256)  kubectl" | sha256sum -c -
install -m 0755 k3d-linux-amd64 /usr/local/bin/k3d && install -m 0755 kubectl /usr/local/bin/kubectl
```

The scripts name the cluster's context themselves. For the `kubectl` commands written by hand in this
file, select it once: `kubectl config use-context k3d-charge`.

## The images

`deploy/docker/` has one Dockerfile for the service and one for the fake provider. Both start from
`eclipse-temurin:21-jre`, pinned by digest (Docker Hub; 115,552,798 bytes as stored, 462 MB as `docker images` shows
it), the same Temurin 21 that CI builds with, copy one jar and run it as the fixed user `10001`, never
root; on the cluster the manifests of the service and of the fake provider also refuse root and drop every
Linux capability (PostgreSQL, Kafka and k6 run as their images come). The service image has no profile and no key: everything comes in as environment variables.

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
curl -fsSLO https://github.com/kedacore/keda/releases/download/v2.21.2/keda-2.21.2.yaml
echo "92f869dfbc7f028cdde5f976dc6d3851d746783c47c2f8f68d8ff689f97c89e0  keda-2.21.2.yaml" | sha256sum -c - &&
  kubectl apply --server-side -f keda-2.21.2.yaml
```

Traefik (an ingress) and servicelb (a load balancer) are switched off: nothing here uses them, and
every pod counts against the engine's 3917 MB. Metrics-server stays, so `kubectl top` shows memory.

The first start took about 3 minutes to pull the k3s image and about 3 more for KEDA's images. After
that:

```bash
k3d cluster stop charge     # frees the memory, keeps the images and the state
k3d cluster start charge
```

## The system on the cluster

```bash
docker pull postgres:17-alpine && docker pull apache/kafka-native:4.1.0   # once
./mvnw -DskipTests package   # the two jars
sh deploy/build-images.sh    # the two images
sh deploy/cluster-up.sh      # creates or starts the cluster, loads the four images, applies deploy/k8s
```

`deploy/k8s/` holds PostgreSQL and Kafka (one pod each), the fake provider and the service, in the
namespace `charge`, applied with `kubectl apply -k`. PostgreSQL's data is in its pod and goes with it (Kafka's is on a volume of the cluster), like
`docker compose down -v`. The service runs with `PROCESSING_THREADS=1`, so three copies read the
three partitions. To reach it from the Ubuntu: `kubectl -n charge port-forward svc/charge-service 18080:8080`.

Proof, 2026-12-20: with the cluster running, a charge posted through the port-forward was `PENDING`
and then `SUCCEEDED` within 4 seconds, going through the service pod, PostgreSQL, Kafka and the
provider pod; the same key sent again answered `201` with the same charge. Memory afterwards
(`kubectl top pods -n charge`): service 308 MiB, Kafka 275 MiB, PostgreSQL 72 MiB, provider 44 MiB.
The Ubuntu used 1794 MB in all (`free -m`; 473 MB before the cluster existed) with the KEDA pods
installed and 2122 MB still available.

Four things this took to get right, because each looks like another problem:

- **The images are loaded with `docker save --platform` and `ctr images import`, not `k3d image
  import`.** With this engine (Docker 29, images kept by containerd) the latter fails with
  `ctr: content digest sha256:... not found` and still prints "Successfully imported", after which the
  cluster pulls from the internet: PostgreSQL (120,156,161 bytes) took 6 min 57 s and Kafka
  (51,737,873 bytes) 5 min, here.
- **Kafka needs every setting as a variable.** The image reads its default file only while no
  `KAFKA_*` variable is set; with one set, the start dies with `Missing required configuration
  "process.roles"`. `deploy/k8s/kafka.yaml` writes out the whole default, with the advertised address
  changed to the Service name `kafka`.
- **`enableServiceLinks: false` on every pod.** Kubernetes puts each Service of the namespace into a
  pod as variables (`PROVIDER_PORT=tcp://10.43.170.118:8081`), and the fake provider reads
  `PROVIDER_PORT` as its port (`Main.java`), so it died with a `NumberFormatException`.
- **A stuck StatefulSet pod is not replaced by a new template.** After fixing the Kafka settings, the
  crashing `kafka-0` kept the old ones until it was deleted by hand.

To check a load run, start the database and the provider empty, run it, wait for the queue to drain,
and compare the two. `check-run.sh` fails unless the four counts of `load/check.sql` are 0, the
payments the provider approved and declined equal the charges `SUCCEEDED` and `FAILED`, and it was
never asked to charge a recorded payment again:

```bash
kubectl -n charge delete pod postgres-0
kubectl -n charge rollout restart deployment/provider deployment/charge-service
sh deploy/run-load.sh
sh deploy/check-run.sh
```

A cluster created before Kafka got its volume refuses the new manifest (a StatefulSet's volumes cannot
be changed): delete it first, `kubectl -n charge delete statefulset kafka`.

## Several copies of the service, set by the queue

KEDA (installed by `cluster-up.sh`, version 2.21.2) reads the lag of the group `charge-service` on the
topic `charge.created` and sets the number of service copies between 2 and 3
(1 until 2026-12-21, which is what the measurement below was taken with)
(`deploy/k8s/scaling.yaml`). The 3 is the topic's 3 partitions: a fourth copy would have nothing to read.
Each copy runs 1 processing thread, so each partition has one reader.

Measured 2026-12-20, 1,500 charges sent in 17 seconds (16 at a time) to a cluster with 1 copy:

| Time after the last send | Copies | Lag KEDA read | Charges not finished |
|---|---|---|---|
| 0 s | 1 | 300 | 1,464 |
| 8 s | 1 (3 wanted) | 300 | 1,428 |
| 32 s | 3 | 300 | 1,261 |
| 76 s | 3 | 300 | 442 |
| 118 s | 3 | 0 | 2 |
| 147 s | 1 | 0 | 1 |

All 1,500 ended `SUCCEEDED` (1,424) or `FAILED` (76); none stayed unfinished. The copies were back to 1 at the
first reading about 30 s after the lag reached 0 (`scaling.yaml` sets a 60-second window over which the
autoscaler looks back before it takes copies away). With one copy only, 2,890
charges took about 7.5 minutes to drain (6 to 7 a second).

Three traps found on the way:

- **For 7.5 minutes the first burst saw `1/1` copies while the work piled up.** The operator's log had a refused
  connection from the moment Kafka was recreated, and restarting the operator was followed by the recovery, so
  it looked as if the operator remembered the failure. It does not: see the end of the next section, which
  also has the cause that was reproduced, a topic that came back with one partition.
- **The lag is read by the autoscaler under another name.** The object is `keda-hpa-charge-service`, and
  the number it uses can be read with
  `kubectl get --raw "/apis/external.metrics.k8s.io/v1beta1/namespaces/charge/s0-kafka-charge-created?labelSelector=scaledobject.keda.sh%2Fname%3Dcharge-service"`.
- **Kafka recreated without its data broke the work.** See the section below.

## A Kafka recreated without its data (investigated and fixed 2026-12-21)

The cluster's Kafka first kept its data in `/tmp`, so recreating its pod wiped topics, offsets and the
producer identities it had handed out. Three things followed, each reproduced on the cluster:

| What was seen | Cause | Fix |
|---|---|---|
| 1,500 charges drained by one copy; the autoscaler never added another | The topics came back with **1** partition, made by the broker on first use; the service declared 3 only until they had once been in place, and KEDA never asks for more copies than partitions | The service keeps checking its topics every 30 s (`TopicsSchedule`); the broker no longer makes topics by itself (`KAFKA_AUTO_CREATE_TOPICS_ENABLE=false`) |
| Sends refused: `OutOfOrderSequenceException`, then `InvalidProducerEpochException` (Kafka's log: producer 0 with epoch 16, 17, 18) | An old copy kept the identity 0 the old broker gave it; the new broker handed 0 out again | On an old epoch the service takes a new producer (`ProducerIdentityGuard`, at most one every 10 s); on a refused sequence Spring Kafka already does. Each refused record counts in `charge.producer.refused` |
| 333 of 1,500 charges stayed `PENDING`; the stuck-charge sweep announced them again and they stayed | A consumer started when the topic had 1 partition was given partition 1, did not know it, gave up after 60 s, dropped it on its own side and stayed in the group, so nobody read it. Restarting that copy finished the remaining 317 in 70 s | Consumers refresh what they know of the cluster every 10 s, not 5 minutes (`metadata.max.age.ms`) |

The cluster's Kafka also keeps its data on a disk now (`volumeClaimTemplates`), so recreating the pod
no longer wipes anything.

The run that shows it, with all four changes:

- Pod recreated, disk kept: 3 partitions before and after; 200 charges before and 200 after, all final;
  no refused send.
- Pod **and** disk deleted with one old copy running, then 3 copies and 1,500 charges: the topic was
  back with 3 partitions 24 s after the delete; one producer was refused and replaced; all 1,500 final in
  about 2 minutes; no consumer gave up on a partition.

What this does not cover:

- The setting above removes the cause seen here. Since Stage 1.11 the service also says how far each
  partition has been read (`charge.queue.read`, `charge.queue.waiting`), and compose's Prometheus has
  an alert for one that is not; the cluster runs no Prometheus, so nothing raises it there.

- Messages already in a Kafka that loses its data are lost. The charges stay `PENDING` and the sweep
  announces them again after `charge.stuck.after` (30 minutes), at most 100 every 5 minutes.
- **The autoscaler that stayed at one copy for 7.5 minutes** (first burst of task 4). Two explanations were tried:
  - A topic with one partition gives exactly that, and was reproduced (first row of the table).
  - The operator holding on to a refused connection does not happen. On 2026-12-23 Kafka was taken away four times
    (pod deleted twice, process killed once, and scaled to 0 with the operator itself started meanwhile). Each time
    KEDA stopped answering, and answered again by itself 1 to 16 s after Kafka was back.

  What the log of that day said is then what it means: nothing was listening at Kafka's address while it was being
  recreated. Restarting the operator that day was followed by the recovery; the partitions were not
  read at that moment, so that the topic got its three in those same minutes is an **inference**.

**Never fewer than 2 copies (decided 2026-12-21).** With a floor of 1, a warmed-up copy carried 50
requests a second alone, so the one that was killed was the only one and 3% of the requests failed
(`docs/load/results.md`, runs D and E). The second copy costs about 400 MB.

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
k3d cluster delete charge && sudo rm /usr/local/bin/k3d /usr/local/bin/kubectl && docker rmi rancher/k3s:v1.36.8-k3s1 ghcr.io/k3d-io/k3d-tools:5.9.0 charge-service:dev fake-provider:dev grafana/k6:1.1.0
```
