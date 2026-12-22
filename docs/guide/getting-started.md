---
last_verified_commit: f990852
---

# Getting started, and breaking it on purpose

From a clone to each failure the service exists to survive. The blocks of scenarios 1 to 6 were run on 2026-12-21.

Needs JDK 21 (`java -version`), Docker and `curl`, in a POSIX shell (Git Bash on Windows), at the
root of the repository. Use three terminals.

## Start

```bash
docker compose up -d
./mvnw -q -DskipTests package
```

Terminal 1, a provider that does not fail (by default it fails on purpose some of the time):

```bash
PROVIDER_ERROR_SHARE=0 PROVIDER_LOST_ANSWER_SHARE=0 PROVIDER_SLOW_SHARE=0 PROVIDER_DECLINE_SHARE=0 java -jar provider/target/fake-provider-exec.jar
```

Each of those is a share of the calls to charge, from 0 to 1. The provider keeps its payments in memory,
so restarting it forgets them. It has no authentication and answers only its own machine;
`PROVIDER_BIND_ADDRESS` (for example `0.0.0.0`) lets another container call it.

Terminal 2, the service:

```bash
java -jar service/target/charge-service.jar --spring.profiles.active=local
```

Terminal 3, two shortcuts used below:

```bash
create() { curl -s -w ' [%{http_code}]\n' http://localhost:8080/v1/charges -H 'Authorization: Bearer local-dev-key' -H "Idempotency-Key: $1" -H 'Content-Type: application/json' -d "{\"amount\": \"${2:-10.50}\", \"currency\": \"BRL\"}"; }
show() { curl -s http://localhost:8080/v1/charges/$1 -H 'Authorization: Bearer local-dev-key'; echo; }
```

The routes can also be tried in the browser at <http://localhost:8080/swagger-ui.html> (button
**Authorize**, key `local-dev-key`).

The keys below stay in the database: to repeat a scenario, use new ones. After the service is
restarted or killed, Kafka can take up to about 45 seconds to hand it the work again.

## 1. The client sends the same request again

```bash
create demo-repeat
create demo-repeat
create demo-repeat 11.00
```

Twice `201` with the **same** `id`, then `422`: the key was already used with another body.

## 2. The provider takes the money and its answer is lost

In terminal 1, stop the provider (Ctrl+C) and start it so that every answer to a charge is lost:

```bash
PROVIDER_ERROR_SHARE=0 PROVIDER_LOST_ANSWER_SHARE=1 PROVIDER_SLOW_SHARE=0 PROVIDER_DECLINE_SHARE=0 java -jar provider/target/fake-provider-exec.jar
```

```bash
ID=$(create demo-lost | sed -E 's/.*"id":"([^"]+)".*/\1/'); sleep 20; show $ID
```

`SUCCEEDED`. The log of the service shows `was not processed; it will be tried again or parked`, then
`is SUCCEEDED`: the second attempt asked the provider first, and did not charge again. Then put the
quiet provider back.

## 3. Kafka is away

```bash
docker compose stop kafka
ID=$(create demo-kafka | sed -E 's/.*"id":"([^"]+)".*/\1/'); sleep 8
docker compose exec -T postgres psql -U charges -d charges -c "select published_at, attempts, left(last_error, 60) from outbox where charge_id = '$ID'"
docker compose start kafka
sleep 20; show $ID
```

The charge was accepted with Kafka down. Its row in `outbox` had no `published_at` and a failed
attempt. With Kafka back, the charge ends `SUCCEEDED`.

## 4. The service dies in the middle of the call

In terminal 1, a provider that takes 5 seconds to answer, longer than the service waits:

```bash
PROVIDER_ERROR_SHARE=0 PROVIDER_LOST_ANSWER_SHARE=0 PROVIDER_SLOW_SHARE=1 PROVIDER_DECLINE_SHARE=0 java -jar provider/target/fake-provider-exec.jar
```

Create a charge and kill the service at once, without a shutdown (on Linux or macOS use
`kill -9 <pid>` in place of `taskkill`):

```bash
ID=$(create demo-crash | sed -E 's/.*"id":"([^"]+)".*/\1/'); sleep 1; taskkill //F //PID $(jps -l | grep charge-service.jar | cut -d' ' -f1)
docker compose exec -T postgres psql -U charges -d charges -c "select status from charge where id = '$ID'"
```

`PROCESSING`: nobody knows yet whether money was taken. Leave the provider running, since it keeps its
payments in memory, and start the service again in terminal 2. A minute later:

```bash
show $ID
```

`SUCCEEDED`, charged once. Then put the quiet provider back.

## 5. The provider is down

Stop the provider (Ctrl+C in terminal 1), then:

```bash
for i in 1 2 3 4 5 6; do create demo-down-$i; done
sleep 40
curl -s http://localhost:8080/actuator/prometheus | grep '^charge_provider_down'
```

`charge_provider_down 1.0`: the circuit is open and the charges wait in `PROCESSING`. The first calls
failed as any failure does, each spending one attempt of its charge (the log says it will be tried
again); after ten of them the circuit opened, and from then on no attempt is spent. Start the quiet provider again; within about a minute `show` answers `SUCCEEDED` for
each.

## 6. A charge is given up on, and replayed

Waiting out the real retries takes about an hour. In terminal 2, restart the service with waits of one
second:

```bash
java -jar service/target/charge-service.jar --spring.profiles.active=local --charge.retry.waits=1s,1s,1s,1s,1s,1s
```

Stop the provider, then:

```bash
ID=$(create demo-parked | sed -E 's/.*"id":"([^"]+)".*/\1/'); sleep 60
curl -s -H 'Authorization: Bearer local-operator-key-for-development-only' http://localhost:8080/v1/operator/parked; echo
```

The charge is listed with the reason. Start the quiet provider and replay it:

```bash
curl -s -w '[%{http_code}]\n' -X POST -H 'Authorization: Bearer local-operator-key-for-development-only' http://localhost:8080/v1/operator/parked/$ID/replay
sleep 10; show $ID
```

`202`, then `SUCCEEDED`. The same route without the id, `/v1/operator/parked/replay`, replays every
parked charge, up to 1000 in one call. The operator key is not one of a client: clients do not have it.

This needs a provider that is silent for one charge: with many charges failing
together the circuit opens first, and they wait as in scenario 5.

## 7. The alerts

With `docker compose --profile observability up -d`, <http://localhost:9090/alerts> lists the seven
alerts and which are firing: `ProviderDown` asks for the provider to have been taken as down for 2
minutes. Nothing is sent anywhere. Their tests, without waiting (in Git Bash, put `MSYS_NO_PATHCONV=1` before the command):

```bash
docker run --rm -v "$PWD/observability:/rules:ro" -w /rules --entrypoint promtool prom/prometheus:v3.5.0 test rules alerts.test.yml
```

## To finish

```bash
docker compose stop
```
