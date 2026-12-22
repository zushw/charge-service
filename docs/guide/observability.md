---
last_verified_commit: 19134f2
---

# Seeing what is happening

[Diagram](../diagrams/08-observability.svg). Three more programs, off unless asked (about 250 MB):
Prometheus reads the numbers of the service, Tempo keeps its traces, and Grafana shows both.

```bash
docker compose --profile observability up -d
java -jar service/target/charge-service.jar --spring.profiles.active=local \
  --management.tracing.export.otlp.enabled=true    # without the last line, no trace is sent
```

## The dashboard

Open <http://localhost:3000> (no sign-in). **Charge service** shows whether the provider is up, the
parked charges, the events waiting to be sent, the charges per minute by how they ended, the provider's
call time and its calls by outcome.

## One charge, from end to end

In Grafana, open Explore, choose Tempo and search by `{ span.messaging.system = "kafka" }`: the request,
the send, the receive, the calls to the provider and every retry hop are one trace.

Without the `local` profile only one trace in ten is kept (`management.tracing.sampling.probability`).

## The numbers

They are also at <http://localhost:8080/actuator/prometheus>, with no key, and carry no charge, client or
amount. Prometheus reaches the service as `host.docker.internal:8080`. Where that name does not lead to
the host (a Docker engine inside WSL), start with `HOST_GATEWAY=<the host's address>`.

## The alerts

Seven, at <http://localhost:9090/alerts>: service unreadable, provider down, charges parked, events
piling up, database unreadable, Kafka unreadable, a partition nobody reads. None sends a message. How to
run their tests is in [getting started](getting-started.md#7-the-alerts).
