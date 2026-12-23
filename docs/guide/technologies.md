---
last_verified_commit: 09f5702
---

# Technologies

What each one is, and what it does here. Versions live in `pom.xml`, `compose.yaml` and `deploy/`.

## Language and framework

**Java 21.** Records carry data (`Charge`, `Money`). The fake provider serves each request on a
virtual thread, cheap enough to keep one per request while it waits.

**Spring Boot.** Builds the objects and hands each one what it needs, serves HTTP, reads
`application.yaml` and the profile files, and runs the routines on a schedule. The `local` profile
points at the containers of `compose.yaml` and creates one client.

**Maven.** Two modules, `provider` and `service`. `./mvnw` is the Maven of the project, at a fixed
version.

## Data

**PostgreSQL.** Four features carry the guarantees: transactions; a unique constraint on client and
key; advisory locks (a lock on a name, released at the end of the transaction); and
`for update skip locked` (lock the rows read, and let others pass over them).

**JdbcClient, no JPA.** The SQL is written by hand, so every lock and condition is visible.

**Flyway.** Numbered scripts in `db/migration`, applied once each at start. An applied script is
never edited.

## Kafka

A log of messages that is only appended to; reading does not remove.

| Term | Meaning |
|---|---|
| topic | a named log |
| partition | a slice of a topic; order holds inside one |
| key | picks the partition: the same key, the same partition |
| offset | the position of a message in its partition |
| consumer group | consumers that split the partitions; each partition has one reader in the group |
| commit | the group saving how far it has processed |
| rebalance | partitions moving to the remaining consumers when one leaves |
| lag | messages not yet processed |

Here: `charge.created` has 3 partitions and is keyed by charge id. Six retry topics and one dead
letter topic follow it. The group is `charge-service`. The producer waits for the confirmation of all
in-sync replicas and is idempotent (Kafka drops its own resends). Delivery is at least once. The
broker runs in KRaft mode, without ZooKeeper. The message: [`asyncapi.yaml`](../api/asyncapi.yaml).

Two routines guard against a broker that lost its data: the topics are checked every 30 seconds, and
a producer whose identity is refused is replaced.

## Reliability

**Resilience4j circuit breaker** around the provider. *Closed*: calls go through. *Open*, after half
of the last 10 calls failed: no call for 30 s. *Half open*: 3 calls are tried, and 2 have to answer.

**Spring Kafka retry topics.** A failed message is copied to the next topic, whose consumer waits
before handling it.

## HTTP

**Spring MVC and Jackson** serve JSON; errors are `application/problem+json` (RFC 9457). Money travels
as a string, never as a number.

**springdoc and Swagger UI** generate the route contract from the code and give a screen to try the
routes: <http://localhost:8080/swagger-ui.html>, under the `local` profile only.

**AsyncAPI** describes messages the way OpenAPI describes routes; that file is written by hand.

## Observability

[Diagram](../diagrams/08-observability.svg).

- **Logs**: one JSON object per line.
- **Micrometer** counts and times inside the code; **Prometheus** reads the numbers every 15 s
  and lights an alert when one of seven conditions holds.
- **OpenTelemetry** follows one request across its steps (a *trace* made of *spans*). The trace id is
  saved in the outbox row, so the later send joins the same trace. **Tempo** stores traces.
- **Grafana** draws one dashboard. **Actuator** answers the health questions.

## Running it

**Docker** packs a program with what it needs; **Docker Compose** starts several together.

**Kubernetes** keeps containers in the state the files describe: a *pod* is a running container, a
*Deployment* keeps N copies, a *StatefulSet* keeps copies with a stable name, a *Service* is a stable
address, a *probe* asks whether a copy is alive or ready, a *Secret* holds passwords. **kustomize**
groups the files. **k3d** runs a small cluster inside Docker. **KEDA** sets 2 to 3 copies from the
Kafka lag. [Diagram](../diagrams/07-cluster.svg), [how to run it](../../deploy/README.md).

**Terraform** describes cloud resources in files and creates what they say. `deploy/aws` describes one
AWS machine that runs the containers ([how](../../deploy/aws/README.md)). It was never applied: its
tests simulate AWS.

## Proving it

**JUnit** runs the tests; **Testcontainers** starts a real PostgreSQL and a real Kafka for them;
**ArchUnit** checks the direction of the dependencies; **k6** sends load
([results](../load/results.md)); **GitHub Actions** runs the suite on pull requests and on pushes to
the main branches.
