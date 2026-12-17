# charge-service

A charge service that never processes the same charge twice, under request retries, crashes halfway
and messages delivered twice.

**Status:** clients create and read charges, and a repeated request creates nothing. Events, the
provider and retries are not built yet. The plan is in [`docs/roadmap/step-1.md`](docs/roadmap/step-1.md).

## Run it

Needs JDK 21 and Docker.

```bash
docker compose up -d postgres
./mvnw -pl service spring-boot:run -Dspring-boot.run.profiles=local
curl http://localhost:8080/actuator/health
```

Without the `local` profile the service needs `DB_URL`, `DB_USERNAME` and `DB_PASSWORD`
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

## Test it

```bash
./mvnw test     # no Docker
./mvnw verify   # adds the integration tests, against a real PostgreSQL in Docker
```
