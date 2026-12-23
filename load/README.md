# Load test

A k6 script against the real service. It lives here, outside `service/`, so it never ships.

Each iteration, at a fixed arrival rate, does one of: create a charge with a new key (50%), repeat a
key already used and expect the same charge back (20%), or read a charge back (30%).

## Run it

Needs the service, the fake provider, PostgreSQL and Kafka up as in the main README
(`docker compose up -d`, the two jars). k6 comes from its Docker image, so nothing is installed.

A short run, to see that it works (10 seconds, 5 a second):

```bash
docker run --rm -v "$PWD/load:/load" -e RATE=5 -e DURATION=10s -e SUMMARY=/load/last-summary.json \
  --add-host host.docker.internal:host-gateway grafana/k6:1.1.0 run /load/charges.js
```

The full run of the Stage (50 a second for 5 minutes) is the same command with `RATE=50` and
`DURATION=5m`. Where `host.docker.internal` does not lead to the host (an engine inside WSL), pass
`-e BASE_URL=http://<the host's address>:8080` instead.

With a Windows Docker client talking to an engine inside WSL (this project's development machine),
the volume path is the engine's: `-v /mnt/c/<path to the repository>/load:/load`.

**Do not trust a `max` from k6 inside WSL.** k6 measures with the wall clock, and two programs may be setting
that clock against each other; the request in flight when it steps gains the size of the step (1 to 3 seconds
here, [measured](../docs/load/results.md)). Before a run, bring the Windows clock up to date and keep one
program in charge of the Linux one (`systemctl disable --now systemd-timesyncd`, as
[Ubuntu advises](https://ubuntu.com/wsl/docs/stable/explanation/time-sync/)). For the slowest answers use the
service's own timer, which a step does not touch: `SERVER_TOMCAT_ACCESSLOG_ENABLED=true` with `%D` in
`SERVER_TOMCAT_ACCESSLOG_PATTERN`.

**Run it on an idle machine.** With other programs on the same cores the p99 went from 26 ms to more than a second
([measured](../docs/load/results.md)); "dropped iterations" above 0 is the sign.

After a run, give the database a minute to drain, then ask it three questions (each answer is zero):

```bash
docker compose exec -T postgres psql -U charges -d charges -f - < load/check.sql
```

The database cannot say how often money was taken. Ask the provider: `curl http://localhost:8081/payments`
answers how many payments it approved and declined, which should equal the charges `SUCCEEDED` and
`FAILED`, and `askedAgain`, the requests to charge one it had already recorded, which should be 0.

The summary is printed and also written to `load/last-summary.txt` (and the full data to
`last-summary.json`), because some Docker clients drop a container's output; both are ignored by git; the numbers that matter are copied by hand into
[`../docs/load/results.md`](../docs/load/results.md) with the settings that produced them.
