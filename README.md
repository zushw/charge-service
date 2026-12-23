# charge-service

A client creates a charge over HTTP; the service takes it to a payment provider that fails on purpose,
without losing the charge and without taking the money twice. Requests may be repeated, processes may
die halfway and messages may arrive twice.

It does that with an idempotent REST API, a transactional outbox, at-least-once delivery on Kafka, an
idempotent consumer, retry topics, a dead letter topic and a circuit breaker.

[![CI](https://github.com/zushw/charge-service/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/zushw/charge-service/actions/workflows/ci.yml)

**Java 21 · Spring Boot 4 · PostgreSQL 17 · Apache Kafka · Resilience4j · Testcontainers ·
Prometheus, Tempo, Grafana · Kubernetes (k3d) with KEDA**

![The service, who calls it and what it calls](docs/diagrams/01-context.svg)

## What it promises, and where each promise is proven

| Promise | Proof |
|---|---|
| a repeated or concurrent request creates one charge | `ConcurrentRequestsIT`, against a real PostgreSQL |
| the money is taken at most once, through lost answers and crashes | `ChargeProcessingIT`, `ProcessingCrashIT` |
| no charge is lost when Kafka or the provider is away | `KafkaPublishingIT`, `OutboxDeliveryIT`, `OutageIT`, `RetriesIT` |
| all of it under load, with a copy of the service killed | 100 requests a second (about half of them creations) for 5 minutes on a local cluster, 5% of the provider's answers lost: 14,990 charges, none lost, none paid twice, each one compared with the provider's record ([results](docs/load/results.md)) |

The provider is a fake, and "at most once" rests on it taking money once per charge id, as real
providers do with an idempotency key. This is a study project: nothing is deployed. What it leaves out
is in [Limits, stated](docs/guide/architecture.md#limits-stated).

## How it was built

I built this with an AI coding agent (Claude Code), which wrote most of the code, tests and documents.
I decided the scope and the main trade-offs: ports and adapters, how a repeated request is answered,
and where retries live. Each stage has a [plan](docs/stages) with what was decided, what went wrong and
what was left open. The claims above can be checked by running the tests.

The rules the agent works under are here too, copied from a harness I keep in a repository of its own:
`.claude/` holds rules and procedures, and `tools/` holds hooks (they stop a merge into the release branch
and ask before a test is weakened or a dependency is added) and the check of the documents that CI runs.
`vault/`, `templates/` and `docs/dev/` are its notes, templates and state. None of it ships with the
service.

## Understand it and try it

| You want | Read |
|---|---|
| the whole picture, why nothing is charged twice, and what happens on each failure | [`docs/guide/architecture.md`](docs/guide/architecture.md) |
| to reproduce each failure and replay a charge that was given up on | [`docs/guide/getting-started.md`](docs/guide/getting-started.md) |
| the metrics, traces, dashboard and alerts | [`docs/guide/observability.md`](docs/guide/observability.md) |
| what each technology is and does here | [`docs/guide/technologies.md`](docs/guide/technologies.md) |
| the drawings | [`docs/guide/diagrams.md`](docs/guide/diagrams.md) |
| the routes | <http://localhost:8080/swagger-ui.html>, with the service running under the `local` profile |
| the Kafka message | [`docs/api/asyncapi.yaml`](docs/api/asyncapi.yaml) |
| the load test, and its results | [`load/README.md`](load/README.md), [`docs/load/results.md`](docs/load/results.md) |
| to run it on a local Kubernetes cluster | [`deploy/README.md`](deploy/README.md) |
| the AWS deploy, written in Terraform and never applied, with its monthly cost | [`deploy/aws/README.md`](deploy/aws/README.md) |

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

The answer is `201`, with the charge `PENDING` and a `Location` to read it from. Send it again and the
answer is the same, with nothing created. Read it, with the `id` of the answer, to see it end `SUCCEEDED`
or `FAILED` (declined):

```bash
curl http://localhost:8080/v1/charges/<id> -H 'Authorization: Bearer local-dev-key'
```

By default the fake provider fails a quarter of the calls to charge and declines a tenth, on purpose, so
a charge can take a few retries.

| Answer | When |
|---|---|
| `400` | no `Idempotency-Key`, or an invalid body; the amount is a decimal written as a string |
| `401` | no valid API key |
| `404` | no such charge for this client |
| `409` | a request with the same key is still being processed; try again |
| `422` | the key was already used with a different request |
| `503` | the database cannot be reached; wait `Retry-After` and send the same request again |

## Test it

```bash
./mvnw test     # no Docker
./mvnw verify   # adds the integration tests, against real PostgreSQL and Kafka in Docker
```

## License

[MIT](LICENSE).
