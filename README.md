# charge-service

A charge service that never processes the same charge twice, under request retries, crashes halfway
and messages delivered twice.

**Status:** clients create and read charges, a repeated request creates nothing, every committed
charge is announced on Kafka and taken to a fake, unreliable provider at most once. Growing waits,
dead letters and metrics are not built yet. The plan is in
[`docs/roadmap/step-1.md`](docs/roadmap/step-1.md).

## Run it

Needs JDK 21 and Docker. Two programs: the service and the fake provider.

```bash
docker compose up -d
./mvnw -q -DskipTests package
java -jar provider/target/fake-provider-exec.jar
java -jar service/target/charge-service.jar --spring.profiles.active=local   # in another terminal
curl http://localhost:8080/actuator/health
```

Without the `local` profile the service needs `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`,
`KAFKA_BOOTSTRAP_SERVERS` and `PROVIDER_URL`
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

## Events

A charge and its event are saved together, and a routine publishes pending events to the
`charge.created` topic twice a second, keyed by charge id. The message is shaped like
[this example](service/src/test/resources/contracts/charge-created.v1.json). Delivery is at least
once: consumers must expect the same `eventId` again.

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
payments in memory, so restarting it forgets them.

A message that keeps failing is retried every second and holds the ones behind it in its partition.

## Test it

```bash
./mvnw test     # no Docker
./mvnw verify   # adds the integration tests, against real PostgreSQL and Kafka in Docker
```
