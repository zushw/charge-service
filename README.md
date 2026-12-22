# charge-service

An asynchronous charge processing service: idempotent REST API, transactional outbox, at-least-once
delivery on Kafka with an idempotent consumer, and at most one charge at the provider, with retries,
a dead letter topic and a circuit breaker. The same charge is never processed twice, under request
retries, crashes halfway and messages delivered twice.

[![CI](https://github.com/zushw/charge-service/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/zushw/charge-service/actions/workflows/ci.yml)

**Java 21 · Spring Boot 4 · PostgreSQL 17 · Apache Kafka · Resilience4j · Testcontainers ·
Prometheus, Tempo, Grafana · Kubernetes (k3d) with KEDA**

A client creates a charge over HTTP; the service takes it to a payment provider that fails on purpose.
The transactional outbox, idempotency keys, retry topics, a dead letter topic and a circuit breaker
are what keep that from losing or doubling money.

![The service, who calls it and what it calls](docs/diagrams/01-context.svg)

## What it promises, and where each promise is proven

| Promise | Proof |
|---|---|
| a repeated or concurrent request creates one charge | `ConcurrentRequestsIT`, against a real PostgreSQL |
| the money is taken at most once, through lost answers and crashes | `ChargeProcessingIT`, `ProcessingCrashIT` |
| no charge is lost when Kafka or the provider is away | `KafkaPublishingIT`, `OutboxDeliveryIT`, `OutageIT`, `RetriesIT` |
| all of it under load, with a copy of the service killed | 50 requests a second (about half of them creations) for 5 minutes on a local cluster: 7,480 charges, none lost, none paid twice as the provider counts it ([results](docs/load/results.md)) |

The provider is a fake, and the "at most once" rests on it taking money once per charge id, as real
providers do with an idempotency key. It is a study project: nothing is deployed. An AWS
deploy is written in Terraform, never applied, with its monthly cost, in [`deploy/aws`](deploy/aws/README.md). How it was built is
in [`docs/roadmap/step-1.md`](docs/roadmap/step-1.md).

## Understand it and try it

| You want | Read |
|---|---|
| the whole picture, and why nothing is charged twice | [`docs/guide/architecture.md`](docs/guide/architecture.md) |
| what each technology is and does here | [`docs/guide/technologies.md`](docs/guide/technologies.md) |
| the drawings | [`docs/guide/diagrams.md`](docs/guide/diagrams.md) |
| to run it and reproduce each failure | [`docs/guide/getting-started.md`](docs/guide/getting-started.md) |
| the routes | <http://localhost:8080/swagger-ui.html>, with the service running under the `local` profile |
| the Kafka message | [`docs/api/asyncapi.yaml`](docs/api/asyncapi.yaml) |

## Run it

Needs JDK 21 and Docker. Two programs: the service and the fake provider.

```bash
docker compose up -d
./mvnw -q -DskipTests package
```

Then one terminal for each program, and a third to call them:

```bash
java -jar provider/target/fake-provider-exec.jar
```

```bash
java -jar service/target/charge-service.jar --spring.profiles.active=local
```

```bash
curl http://localhost:8080/actuator/health
```

Without the `local` profile the service needs `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`,
`KAFKA_BOOTSTRAP_SERVERS`, `PROVIDER_URL` and
`OPERATOR_API_KEY` (at least 32 characters)
(see [`.env.example`](.env.example)); a missing one stops the start and is named.

## Use it

The `local` profile creates one client whose key is `local-dev-key`.

```bash
curl -i http://localhost:8080/v1/charges \
  -H 'Authorization: Bearer local-dev-key' \
  -H 'Idempotency-Key: order-1' \
  -H 'Content-Type: application/json' \
  -d '{"amount": "10.50", "currency": "BRL", "description": "monthly fee"}'
```

The answer is `201` with a `Location` to read the charge from. Send it again and the answer is the
same, with nothing created.

| Answer | When |
|---|---|
| `400` | no `Idempotency-Key`, or an invalid body; the amount is a decimal written as a string |
| `401` | no valid API key |
| `404` | no such charge for this client |
| `409` | a request with the same key is still being processed; try again |
| `422` | the key was already used with a different request |
| `503` | the database cannot be reached; wait `Retry-After` and send the same request again |

## Events

A charge and its event are saved together, and a routine publishes pending events to the
`charge.created` topic twice a second, keyed by charge id. The message is shaped like
[this example](service/src/test/resources/contracts/charge-created.v1.json). Delivery is at least
once: consumers must expect the same `eventId` again. A replay, or the sweep of stuck charges, announces
the same charge under a new one.

With Kafka down, charges are still created; their events wait and are sent when it returns. To see it:

```bash
docker compose stop kafka
# create a charge, then look at what is waiting
docker compose exec postgres psql -U charges -d charges -c "select event_id, published_at, attempts, last_error from outbox"
docker compose start kafka
```

## Processing

A consumer takes each announced charge to the provider: `PENDING`, `PROCESSING`, then `SUCCEEDED`
or `FAILED` (declined). It saves `PROCESSING` first, asks the provider whether it already knows the
charge, and only then asks it to charge. A final status never changes.

The fake provider fails on purpose. The shares, from 0 to 1, come from `PROVIDER_ERROR_SHARE`,
`PROVIDER_LOST_ANSWER_SHARE`, `PROVIDER_SLOW_SHARE` and `PROVIDER_DECLINE_SHARE`; it keeps its
payments in memory, so restarting it forgets them. It answers only calls from its own machine, since
it has no authentication; `PROVIDER_BIND_ADDRESS` (for example `0.0.0.0`) is how a container lets
another container call it.

## When something fails

**One charge.** It moves to a retry topic and waits 5 s, 30 s, 2 min, 10 min, 20 min and 25 min,
about an hour, without holding the others. After the last attempt it goes to the dead letter topic,
is recorded as parked and stays `PROCESSING`: whether money was taken is unknown.

**The provider.** When at least 5 of the last 10 calls fail it is taken as down for 30 s; 3 calls
are then tried and 2 have to answer. Meanwhile messages stay where they are and spend no attempt.
Only silence, errors of its own and "too many requests" count against it: a refusal of one request
(the 4xx family) is an answer, and the charge is what failed. A message held up like this for more
than an hour (`charge.processing.give-up-after`) is given up on and its charge is parked, to be
replayed once the provider is back. If the database cannot record a parked charge, that is retried
every second; and the topics are checked every 30 s, for as long as the service runs, and made with 3
partitions if they are not.

**A charge nothing is moving.** Without a final status and untouched for 30 minutes, not parked and
not waiting to be sent, it is announced again. The search runs every 5 minutes.

## Replay what was given up on

With the operator key, which clients do not have (the value below is the local profile's):

```bash
AUTH='Authorization: Bearer local-operator-key-for-development-only'
curl -H "$AUTH" http://localhost:8080/v1/operator/parked
curl -X POST -H "$AUTH" http://localhost:8080/v1/operator/parked/<charge id>/replay
curl -X POST -H "$AUTH" http://localhost:8080/v1/operator/parked/replay   # all of them
```

To see it without waiting an hour, start the service with
`--charge.retry.waits=1s,1s,1s,1s,1s,1s`, start the provider with `PROVIDER_ERROR_SHARE=1`, create
one charge, then restart the provider and replay.

## See what is happening

Three more programs, off unless asked (about 250 MB): Prometheus reads the numbers of the service,
Tempo keeps its traces, and Grafana shows both.

```bash
docker compose --profile observability up -d
java -jar service/target/charge-service.jar --spring.profiles.active=local \
  --management.tracing.export.otlp.enabled=true    # without the last line, no trace is sent
```

Open <http://localhost:3000> (no sign-in): the dashboard **Charge service** shows whether the
provider is up, the parked charges, the events waiting to be sent, the charges per minute by how they
ended, the provider's call time and its calls by outcome. For one charge, open Explore, choose Tempo
and search by `{ span.messaging.system = "kafka" }`: the request, the send, the receive, the calls to
the provider and every retry hop are one trace. The numbers are also at
<http://localhost:8080/actuator/prometheus>, with no key, and carry no charge, client or amount.

Seven alerts (service unreadable, provider down, charges parked, events piling up, database
unreadable, Kafka unreadable, a partition nobody reads) show at <http://localhost:9090/alerts>; none sends a message. Their tests:

```bash
docker run --rm -v "$PWD/observability:/rules:ro" -w /rules --entrypoint promtool prom/prometheus:v3.5.0 test rules alerts.test.yml
```

Prometheus reaches the service as `host.docker.internal:8080`. Where that name does not lead to the
host (a Docker engine inside WSL), start with `HOST_GATEWAY=<the host's address>`.

Without the `local` profile only one trace in ten is kept (`management.tracing.sampling.probability`).

## Run it on a local cluster

The whole system also runs on a one-machine Kubernetes cluster (k3d), with PostgreSQL and Kafka as pods
and the number of service copies set by the work waiting in Kafka (2 to 3, KEDA; never fewer than 2, so that losing one leaves the API answering). It runs inside the
Ubuntu of WSL, where the Docker engine is; what is installed, from where, how much memory it takes and
the traps found are in [`deploy/README.md`](deploy/README.md).

```bash
./mvnw -DskipTests package        # the two jars
sh deploy/build-images.sh         # the images charge-service:dev and fake-provider:dev
sh deploy/cluster-up.sh           # cluster, KEDA, the system; waits until every pod is ready
sh deploy/run-load.sh             # 50 a second for 5 minutes, one copy killed at the 150th second
sh deploy/check-run.sh            # once drained: the database against what the provider recorded
k3d cluster stop charge           # when done: frees the memory, keeps the state
```

The scripts need the two images of `compose.yaml` in the engine (`docker pull postgres:17-alpine` and
`docker pull apache/kafka-native:4.1.0`) and k3d and kubectl installed, as `deploy/README.md` shows.
PostgreSQL's data is gone when its pod is recreated (Kafka's is kept on a volume of the cluster); this is a place to try the system,
not to keep anything. The result of the load run, with a copy killed in the middle, is in
[`docs/load/results.md`](docs/load/results.md).

## On AWS (written, never applied)

[`deploy/aws`](deploy/aws/README.md) holds the Terraform for one machine with no port open to the
internet, how it would be applied and removed, and what it would cost each month.

## Load test

A k6 script in [`load/`](load/README.md) sends 50 requests a second for 5 minutes (half creations, repeated keys
and reads mixed in) and a set of queries asks the database afterwards whether anything was lost or
duplicated. The numbers, before and after the change they led to, are in
[`docs/load/results.md`](docs/load/results.md). The consumer of the charge topics reads with
`PROCESSING_THREADS` threads (3 by default, one for each partition).

## Test it

```bash
./mvnw test     # no Docker
./mvnw verify   # adds the integration tests, against real PostgreSQL and Kafka in Docker
```

## License

[MIT](LICENSE).
