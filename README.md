# charge-service

A charge service that never processes the same charge twice, under request retries, crashes halfway
and messages delivered twice.

**Status:** foundation only. The service starts, migrates its database and logs JSON; there are no
charge endpoints yet. The plan is in [`docs/roadmap/step-1.md`](docs/roadmap/step-1.md).

## Run it

Needs JDK 21 and Docker.

```bash
docker compose up -d postgres
./mvnw -pl service spring-boot:run -Dspring-boot.run.profiles=local
curl http://localhost:8080/actuator/health
```

Without the `local` profile the service needs `DB_URL`, `DB_USERNAME` and `DB_PASSWORD`
(see [`.env.example`](.env.example)). If `DB_URL` is missing, the start fails with
`'url' must start with "jdbc"`.

## Test it

```bash
./mvnw test     # no Docker
./mvnw verify   # adds the integration tests, against a real PostgreSQL in Docker
```
