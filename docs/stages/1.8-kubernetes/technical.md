# Stage 1.8 — the system on a local cluster     ·  Tier: M

## Why

Everything so far runs as two jars on the owner's Windows machine, with PostgreSQL and Kafka in
compose. Nothing shows that the service works as several copies at once, that a copy can die in the
middle of a load without losing or duplicating a charge, or that the number of copies can follow the
queue. When this Stage merges, the whole system (service, fake provider, PostgreSQL, Kafka) runs on
a local Kubernetes cluster built from files in the repository; the number of service copies follows
how many messages wait in Kafka, between 1 and 3; and the load test of Stage 1.7 is run against it,
once with a copy killed in the middle.

## State

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | the cluster tool, installed in Ubuntu only, and a go/no-go measurement of memory | done | see the log |
| 2 | container images of the service and of the fake provider | done | see the log |
| 3 | PostgreSQL, Kafka, provider and service on the cluster, with one copy | done | see the log |
| 4 | KEDA and the rule that sets the number of copies from the Kafka queue | done | see the log |
| 5 | the load run on the cluster, with a copy killed in the middle | done | see the log |
| 6 | README, results and the rule "several copies, one processing" | done | see the log |
| 7 | closes the documents | done | see the log (recount: `git log --oneline develop..HEAD`) |
| 8 | Kafka keeps its data on a disk of the cluster and no longer makes topics by itself | done | see the log |
| 9 | the service keeps checking its topics, not only until they were once in place | done | see the log |
| 10 | the service takes a new producer identity when Kafka refuses the one it holds, and counts it | done | see the log |
| 11 | the consumers refresh what they know of the cluster every 10 seconds | done | see the log |
| 12 | proof on the cluster (Kafka and its disk wiped), README, results, documents closed again | done | see the log |

**Decisions closed after approval:** —
**`[deviation]` / `[finding]` accumulated:** see Post-execution.
**Waiting on the human:** nothing.

## Problem

The code was written for several copies: the outbox and the stuck-charge sweep take rows with
`for update skip locked` (`JdbcOutbox.java:66`, `JdbcCharges.java:116`), and the service answers the
liveness and readiness questions (`application.yaml:89-91`, `probes.enabled: true`). None of it has
ever run as more than one copy, and there is no image, no manifest and no cluster tool on the
machine (`git ls-files | grep -i 'docker\|k8s\|kube'` finds only the two CI workflows).

## Locked decisions

From the owner, 2026-12-20:

- The number of service copies follows the Kafka queue automatically (KEDA), not a fixed number.
- PostgreSQL and Kafka run inside the cluster.
- The topic keeps its 3 partitions (`MessagingConfiguration.java:28`), so the most useful copies are
  3, one thread each (`PROCESSING_THREADS=1`); a fourth would sit idle, because one thread reads a
  partition. The KEDA Kafka scaler caps the replicas at the partition count by its own rule
  (<https://keda.sh/docs/2.21/scalers/apache-kafka/>).

Proposed here, locked by the approval of this plan:

- **The tool is k3d** (a wrapper that runs k3s, the small Kubernetes, in Docker), with kubectl, both
  installed **inside the Ubuntu of WSL only**, in `/usr/local/bin`; nothing is installed on Windows.
  Reason: memory. The engine has 3917 MB (`wsl -d Ubuntu -u root -- free -m`) and kind's own
  quick start recommends 8 GB for Docker Desktop, 6 GB at least
  (<https://kind.sigs.k8s.io/docs/user/quick-start/>). No source compares kind and k3d head to head;
  that k3d is lighter is an **inference** from k3s being the small distribution, and task 1 measures it.
- **The go/no-go of task 1:** an empty one-node cluster with KEDA installed may use at most 1200 MB
  (`free -m`, difference of "used" before and after). Above that, the work stops and the owner
  chooses (fewer copies, a smaller heap, or a different machine). The number is mine: PostgreSQL
  (63 MiB) and Kafka (264 MiB) were measured under load, the service pods are not measured yet and
  three of them with a 512 MB heap need about 1.5 GB or more, so 1200 MB of cluster leaves little.
  The Docker limit in `~/.wslconfig` is **not** raised without asking.
- **Versions:** KEDA 2.21.2, installed with `kubectl apply --server-side -f` of the release file
  (<https://keda.sh/docs/2.21/deploy/>), so Helm is not needed; the k3s image is pinned to the
  newest Kubernetes inside the range the KEDA 2.21 documentation says it was tested with (1.34 to
  1.36, from the same site), not the latest.
- **Where the files go:** `deploy/docker/` (two Dockerfiles) and `deploy/k8s/` (kustomize files,
  applied with `kubectl apply -k`, built into kubectl). The `deploy/` folder ships in no image.
- **Secrets:** the manifests carry only the throwaway values already public in `compose.yaml` and in
  the `local` profile (database `charges`/`charges`, the local client key, the local operator key).
  No real credential enters; the cluster is for the owner's machine only.
- **Test order:** images, manifests and the scaling rule are infrastructure, and a test written
  first would test the tool. Each task is proven by a run (the container answers; the pod is ready;
  the replicas rise) and says so; the one Java-visible behaviour, "a copy killed in the middle loses
  nothing", is proven by the existing `load/check.sql`, which has already been seen to go red.

## Out of scope (explicit)

- AWS and Terraform (Stage 1.10), Helm, an ingress, TLS, a second node, persistent volumes that
  outlive the cluster.
- More partitions (a decision of the owner, answered "keep 3").
- Running the cluster in CI: CI keeps `./mvnw verify` and the documentation gate.
- Changing the service's code, its API or its migrations.

## Acceptance criteria

- [x] k3d and kubectl are in Ubuntu only, with their sizes and sources written down; removing them is
      one documented command — task 1
- [x] an empty cluster with KEDA stays within 1200 MB, measured — task 1
- [x] the two images build from the repository and a charge is created and reaches `SUCCEEDED`
      through a container — task 2
- [x] one command applies the whole system; the service pod becomes ready through its readiness
      probe and a charge reaches `SUCCEEDED` — task 3
- [x] with the queue empty there is 1 copy; under load it rises to 3 and, after the queue drains,
      returns to 1 — task 4, 5
- [x] after a 5-minute run at 50 a second with one service pod deleted in the middle, every count
      in `load/check.sql` is 0 — task 5
- [x] the owner can run it from the README, and the results sit next to those of Stage 1.7 — task 6

## Audit pre-flight

| Item | Answer |
|---|---|
| Isolation boundary — what is scoped by the tenant or owner | N/A: no query changes |
| Authorization — who can call, and how it is declared | no route changes; the cluster's Secret carries the public local keys, declared above |
| Contract — what the consuming apps see change | nothing: same routes, same topic, same 3 partitions |
| Persistence — migration, `down`, and order relative to the deploy | no migration; the service's own Flyway runs at start on the empty cluster database |
| Throttle — does the route answer before a session exists? | N/A: no route changes |

## Tasks

| # | What it does | Files | How to verify |
|---|---|---|---|
| 1 | Installs k3d and kubectl in Ubuntu (sizes: 24,887,458 and 60,825,760 bytes, from the releases of `k3d-io/k3d` and `dl.k8s.io`), creates a one-node cluster pinned to a tested Kubernetes, installs KEDA, measures memory, deletes the cluster | `deploy/README.md` (commands, sizes, removal) | `free -m` before and after; `kubectl get nodes`; the go/no-go above |
| 2 | Two Dockerfiles, one for the service jar and one for the provider jar, JDK 21 runtime, running as a non-root user | `deploy/docker/service.Dockerfile`, `deploy/docker/provider.Dockerfile` | build in the Ubuntu engine; run against compose; create a charge, see `SUCCEEDED`; image sizes and the pod's resident memory written down |
| 3 | kustomize files for a namespace, PostgreSQL and Kafka (one pod each), the provider and the service (1 copy, probes, memory limits, `PROCESSING_THREADS=1`) | `deploy/k8s/*.yaml` (about 5 files) | `kubectl apply -k deploy/k8s`; pods ready; create a charge through a port-forward, see `SUCCEEDED` |
| 4 | KEDA `ScaledObject` on the topic's consumer-group lag, 1 to 3 copies, the lag threshold chosen from the run | `deploy/k8s/scaling.yaml` | with no load: 1 pod; with a burst: 3 pods; after it drains: back to 1 (`kubectl get deploy -w`, the times written down) |
| 5 | The Stage 1.7 load (50 a second, 5 minutes) against the cluster, with one service pod deleted by hand in the middle | `docs/load/results.md` (a new section) | k6 numbers; `load/check.sql` all 0; the replica count over time |
| 6 | The README section "Run it on a local cluster", the rule that several copies still process a charge once, the decision record for k3d and KEDA | `README.md`, `docs/business-rules/10-charges.md`, `docs/adr/1_8_0001-kubernetes.md`, `docs/adr/INDEX.md` | `node tools/docs-check.mjs` |
| 7 | Closes the documents: overview, roadmap (1.6 and 1.7 merged, 1.8 done), state board, vault note, the code-to-document map for `deploy/` | `docs/overview.md`, `docs/roadmap/step-1.md`, `docs/dev/state.md`, `vault/`, `tools/docs-check.map.json` | `node tools/docs-check.mjs` green on a clean tree |
| 8 | Added after approval, 2026-12-21 (investigation of the two unexplained findings): a `volumeClaimTemplates` disk for Kafka's log directory and `KAFKA_AUTO_CREATE_TOPICS_ENABLE=false`. Infrastructure: proven by a run, not a test | `deploy/k8s/kafka.yaml` | `kubectl apply -k deploy/k8s`; delete `kafka-0`; the topics keep 3 partitions and the messages |
| 9 | `TopicsSchedule` keeps checking forever (every 30 s) instead of stopping after the first success; test first: it is asked again after it said done | `TopicsSchedule.java`, `TopicsScheduleTest.java` | the new case red, then green; `./mvnw -pl service test -Dtest=TopicsScheduleTest` |
| 10 | A `ProducerListener` that resets the producer factory on `OutOfOrderSequenceException`, `InvalidProducerEpochException` and `UnknownProducerIdException`, and counts it (`charge.producer.reset`); test first | `ProducerIdentityGuard.java`, `MessagingConfiguration.java`, `ProducerIdentityGuardTest.java` | the new cases red, then green |
| 11 | Added during execution, 2026-12-21: the consumers' `metadata.max.age.ms` set to 10 s, after the 333 charges were traced to a partition nobody read; test first | `application.yaml`, `ConsumerMetadataTest.java` | the new case red, then green |
| 12 | Rebuilds the images, wipes Kafka together with its disk, repeats the burst with an old copy and new copies, and writes what happened; README, results, business rule note, state board | `deploy/README.md`, `docs/load/results.md`, `docs/dev/state.md`, this plan | no `charge.created` partition left at 1; no refused send left unrecovered; `node tools/docs-check.mjs` green |

## Docs to touch

- README (run on a cluster), the business rules of charges (one new rule, with its test being the run
  of task 5), a decision record (k3d over kind, KEDA over a fixed number), the overview, the roadmap,
  the state board, a vault note for `deploy/`, the code-to-document map.

## Risks and points of attention

- **Memory is the real risk.** 3917 MB for the cluster, KEDA, Kafka, PostgreSQL, the provider and up
  to three service pods. → The go/no-go of task 1 stops early; heap and pod limits are set from
  measured use in task 3, not guessed; if three copies do not fit, the owner decides between two
  copies and a smaller heap.
- **Kafka inside a cluster needs its advertised address to be the cluster's own.** A wrong one makes
  clients connect and then hang. → Task 3 proves it with a real charge, not with a started pod.
- **The load generator and the cluster share the same 4 cores**, so the numbers describe this
  machine, as in Stage 1.7. → Said in the results, and the comparison with 1.7 is read as order of
  magnitude, not as a benchmark.
- **A killed copy.** The service sets no acknowledgement mode (`grep -rn -i 'ack-mode\|AckMode'
  service/src/main` finds nothing), so the Spring Kafka default applies and a message not yet
  acknowledged goes to another copy when the group rebalances; that is **inference** from how Kafka
  consumer groups work, and task 5 observes it instead of trusting it. The backstop is the
  stuck-charge sweep, which announces again a charge untouched for `charge.stuck.after`, 30 minutes
  (`application.yaml`). → Task 5 does not wait 30 minutes for the sweep: it counts the charges not
  final when the run ends, drains, and reports how long each took; any charge that waits for the
  sweep is a finding.
- **Documentation of KEDA changes between versions** (the trigger type is spelled differently in the
  2.20 and 2.21 pages of the scaler). → The manifest is written from the page of the pinned version
  and proven by the run.

## Post-execution     <!-- filled DURING, not after -->

- `[decision]` (task 1) The go/no-go passed: an empty cluster with KEDA used 620 MB more than before
  (473 to 1093 MB, `free -m`), under the 1200 MB limit; 2823 MB remained available. The method and
  the table are in `deploy/README.md`.
- `[deviation]` (task 1) kubectl v1.36.8 (59,662,498 bytes), not the v1.38.0 the plan named: kubectl is
  supported one minor version either side of the server and the cluster is 1.36
  (<https://kubernetes.io/releases/version-skew-policy/>). Same source, same kind of file.
- `[deviation]` (task 1) The cluster was stopped (`k3d cluster stop charge`), not deleted as the task
  said: pulling the k3s image and KEDA's images took about 6 minutes in all, and task 3 needs them
  again. A stopped cluster holds no memory (`free -m`: 558 MB used afterwards).
- `[decision]` (task 1) Traefik and servicelb are switched off in k3s; nothing here uses an ingress
  or a load balancer, and each pod counts against 3917 MB. Metrics-server stays, to read pod memory.
- `[finding]` (task 1) KEDA's operator restarted once while the cluster was starting. It waits for
  KEDA's own metrics apiserver, which took about 3 minutes to pull its image; that is an
  **inference** from the event log, not read in KEDA's source. Task 4 waits for all three pods to be
  ready before creating the scaling rule.
- `[decision]` (task 2) The base image is `eclipse-temurin:21-jre`, chosen by the owner over the
  Alpine one (115,552,798 against about 76.7 MB compressed, Docker Hub). A Dockerfile cannot be
  written test-first, so the proof is a run: both containers up, `/actuator/health` `UP`, user
  `10001`, a charge `PENDING` then `SUCCEEDED` (details in `deploy/README.md`).
- `[decision]` (task 2) The images take the jar from a temporary folder holding only that jar
  (`deploy/build-images.sh`), so the engine is not sent the whole `target/` folder; the jars are
  built by `./mvnw -DskipTests package`, which finished in under a minute here.
- `[finding]` (task 2) The `local` profile sets `spring.datasource.url` itself
  (`application-local.yaml`), and a profile file beats `application.yaml`, so in the cluster the
  variables `DB_URL`, `KAFKA_BOOTSTRAP_SERVERS` and `PROVIDER_URL` would be ignored under that
  profile. Task 3 uses `SPRING_DATASOURCE_URL`, `SPRING_KAFKA_BOOTSTRAP_SERVERS` and
  `CHARGE_PROVIDER_URL`, which come from the environment and win over both files (Spring Boot's
  order of property sources, <https://docs.spring.io/spring-boot/reference/features/external-config.html>);
  task 3 proves it with a charge, not with the document.
- `[finding]` (task 3, confirmed) The finding above held: with those variables a charge went
  `PENDING` and then `SUCCEEDED` in the cluster within 4 seconds.
- `[deviation]` (task 3) The provider's code changed, which the plan had not foreseen: it listened
  only on the loopback (`FakeProvider.java`), so another pod could not call it. A variable
  `PROVIDER_BIND_ADDRESS`, default `127.0.0.1`, was added, by the owner's choice on 2026-12-20 among
  three options; test first, commit `eb08f37`. The service's code is untouched.
- `[deviation]` (task 3) `k3d image import` was replaced by `docker save --platform linux/amd64`,
  `docker cp` and `ctr images import` in `deploy/cluster-up.sh`: the k3d command fails here with a
  missing content digest and still reports success. Before it was replaced, the cluster pulled
  PostgreSQL (120,156,161 bytes, 6 min 57 s) and Kafka (51,737,873 bytes, 5 min) from the internet;
  they are the images `compose.yaml` already uses and the owner had approved, but they were not in
  the list of downloads of this plan, and the owner is told here.
- `[finding]` (task 3) Three traps on the way, each documented in `deploy/README.md`: Kafka needs
  every setting as a variable once one is set; Service variables injected into pods broke the
  provider (`PROVIDER_PORT=tcp://...`), fixed with `enableServiceLinks: false`; a crashing
  StatefulSet pod keeps its old template until deleted.
- `[decision]` (task 3) Memory on the cluster, one service copy: 1794 MB used in the Ubuntu, 2122 MB
  available (`free -m`); the pods hold 308, 275, 72 and 44 MiB. Two more service copies need about 620
  MiB more, so three copies fit; the margin for the load generator is what task 5 will test.
- `[decision]` (task 4) The lag threshold stays 100: with 1,500 charges sent at once three copies
  were wanted after 8 seconds and ready after 32, the lag was 0 after 118 seconds and the copies went
  back to 1 after 147. One copy alone does 6 to 7 charges a second, so 100 is about 15 seconds of work.
- `[deviation]` (task 4) The field `pollingInterval` was removed from the `ScaledObject`: with a minimum of
  1 copy KEDA says it is not used (the autoscaler asks, every 15 seconds). The Deployment lost its
  `replicas` line, so a later `kubectl apply` does not put the count back to 1 while KEDA wants 3.
- `[deviation]` (task 4) Kafka's advertised address became the full name `kafka.charge.svc.cluster.local`:
  the KEDA operator lives in another namespace and cannot resolve `kafka`.
- `[finding]` (task 4) First burst (3,000 charges): 7.5 minutes at 1 copy while the work piled up. The
  KEDA operator log shows `error creating kafka client ... connection refused` at the moment Kafka was
  being recreated; restarting the operator fixed it. The wait for KEDA in `cluster-up.sh` does not cover
  this order. Not fixed here; documented in `deploy/README.md`.
- `[finding]` (task 4) Second burst, right after 1 to 3 copies on a Kafka recreated 12 minutes before:
  982 charges stuck `PENDING`, all pods silent, Kafka log `OutOfOrderSequenceException` on
  `charge.created-retry-0-0` (producer 0, incoming sequence 0, broker expected 295 / 13). Cleared by
  recreating every pod; a repeat on a clean start (1,500 charges, 1 to 3 to 1) did not show it.
  Cause not proven; the guess is in `deploy/README.md`. Task 5 runs on a clean start and must watch
  for it when a service pod is deleted.
- `[deviation]` (task 5) The generator runs as a Job inside the cluster (`deploy/load/k6-job.yaml`,
  `deploy/run-load.sh`), not from the Ubuntu engine: through `kubectl port-forward` every request would
  go to one pod, and deleting that pod would cut the generator's own connection. k6's image
  (`grafana/k6:1.1.0`, 110 MB) was already in the engine from Stage 1.7 and goes into the cluster with
  the same save and import used for the others; nothing was downloaded.
- `[finding]` (task 5) `kubectl delete pod --force --grace-period=0` is not a crash: the process still
  gets SIGTERM and its consumers leave the group in order (Kafka log). Run A (that command) and run B
  (SIGKILL to the container, `KILL=crash`) are both in `docs/load/results.md`; only B is a crash. Both
  ended with every count of problems in `load/check.sql` at 0; B had 1 refused request of 15,000.
- `[decision]` (task 5) The memory limit of 768 MiB for a service pod stays: highest use measured was
  409 MiB. The request stays 384 MiB.
- `[decision]` (task 6) The new rule is BR-CHG-7 in `10-charges.md`, as the plan said, though
  `30-processing.md` holds the other rules about redelivery; it is about charges as a whole under
  several copies. Its test is the run, as BR-CHG-6's is: by hand, with the numbers in the results file.
- `[finding]` (tasks 8 to 12, 2026-12-21) The two findings of task 4 were reproduced by recreating Kafka
  with 1,500 charges to send. The three causes, their fixes and the proof run are in `deploy/README.md`,
  "A Kafka recreated without its data". The 333 charges first looked lost ("Kafka took them as
  duplicates"); that guess was wrong: restarting the copy that owned partition 1 finished them.
- `[finding]` (task 12) The 7.5 minutes at one copy was not reproduced apart from the one-partition
  cause. The `connection refused` the operator logged that day was unexplained here; Kafka was being
  recreated at that moment, and on 2026-12-23 the operator was tried four times with Kafka away: it does not
  hold on to the failure (`deploy/README.md`, "What this does not cover").
- `[deviation]` (task 9) The fix was written before the case was seen red; the old body was put back
  for one run, which failed (1 call, 3 expected), and then the fix was restored.
- `[finding]` (task 12) One proof run was thrown away: the cluster had stopped with the Ubuntu of WSL,
  and every request was refused. The run that counts was repeated with the cluster checked first.
- `[deviation]` (audit, 2026-12-21) The clean-context review showed that task 10's listener reset the
  producer on every refused record and on errors Spring Kafka already handles; it now resets only on an
  old epoch, at most once in 10 s, and the counter is `charge.producer.refused`, not
  `charge.producer.reset`. The scripts now name the cluster's context.
- `[finding]` (audit) Nothing notices a partition that has an owner and is not read; a metric or alert
  for it would close that. Left for a later Stage.
- `[finding]` (audit) Also left: the sender learns of new partitions only after its 5-minute default
  refresh (**inference** from the setting, not run); the service and provider manifests do not set
  `runAsNonRoot`; the base image is a moving tag; the KEDA manifest is downloaded on each run without a
  checksum; the topic check makes a new Kafka admin client every 30 s.
- `[finding]` (audit) Criterion 6 was run again on the fixed code, three times: every count of
  `load/check.sql` at 0 in all. Two goals of the load script were missed: p99 in the run on just
  restarted processes, and failed requests in the two warmed-up runs, where the only copy was the one
  killed. Whether to keep a minimum of 1 copy is the owner's decision; numbers in `docs/load/results.md`.
- `[decision]` (audit, 2026-12-21, the owner's) The minimum is 2 copies, so the acceptance criterion
  "with the queue empty there is 1 copy" now reads 2 copies. Run with the crash: 0.03% of the requests
  failed, p99 101 ms, every count at 0 (`docs/load/results.md`).
