# Stage 1.9 — the system can be understood and tried from the repository     ·  Tier: M

## Why

The behaviour is built and tested, but a reader has no picture of it: there is no diagram, no
machine-readable contract of the routes or of the Kafka message, and no walkthrough of the failures
the service exists to survive. When this Stage merges, a stranger reads how the system works, sees it
drawn, tries the routes from a browser and reproduces each failure with written commands.

## State

| # | Task | Status | Commit |
|---|---|---|---|
| 1 | this plan, and the roadmap and state board brought up to date | done | see the log |
| 2 | the route contract generated and browsable, off unless asked | done | see the log |
| 3 | descriptions, examples and errors on each route | done | see the log |
| 4 | the contract of the Kafka message (AsyncAPI) | done | see the log |
| 5 | diagrams: context and components | done | see the log |
| 6 | diagrams: a charge, its failures and its states | done | see the log |
| 7 | diagrams: tables, cluster and observability | done | see the log |
| 8 | guides: architecture and technologies | done | see the log |
| 9 | getting started, the failure walkthroughs and the README | done | see the log |

**Decisions closed after approval:** —
**`[deviation]` / `[finding]` accumulated:** none yet.
**Waiting on the human:** the approval to push.

## Problem

`git ls-files | grep -ciE 'excalidraw|openapi|asyncapi|\.svg|\.png'` gives 0. The five routes
(`grep -rhE '@(Get|Post)Mapping' service/src/main/java | wc -l`) are described only in prose.

## Locked decisions

From the owner, 2026-12-21:

- Diagrams in the Excalidraw format, versioned in the repository.
- The route contract is **generated from the code** with springdoc, on only in the local profile.
- The message contract is written by hand (AsyncAPI).

Proposed with these and locked by the approval of this plan:

- `org.springdoc:springdoc-openapi-starter-webmvc-ui` **3.2.0**, built on Spring Boot 4.1.2; 3.3.0 is
  for 4.2 (<https://github.com/springdoc/springdoc-openapi/releases>). This project is on 4.1.3, so
  task 2 proves it by running it.
- `springdoc.api-docs.enabled` and `springdoc.swagger-ui.enabled` are `false` in `application.yaml`
  and `true` in `application-local.yaml`.
- `ApiKeyFilter` opens the documentation paths only when enabled, **each path matched exactly**, as
  it does for health and metrics. A prefix match on the raw request path could be walked out of with
  `..`.
- The cluster runs the local profile, so the screen is on there too.

## Out of scope (explicit)

- Any change of behaviour of a route, of the message or of the schema.
- A published documentation site, and a hosted Swagger screen.
- The AWS deploy (Stage 1.10).

## Acceptance criteria

| # | Criterion | Task | Proof |
|---|---|---|---|
| A | with the default settings, the documentation paths answer 401 | 2 | integration test |
| B | with them on, the screen loads without a key and the document lists the five routes | 2 | integration test, and a browser |
| C | every other route still demands its key | 2 | `ApiKeyFilterIT`, `OperatorApiIT` |
| D | each route shows its key, its parameters and each error status it can answer | 3 | integration test on the document |
| E | the message contract accepts `contracts/charge-created.v1.json` | 4 | a validation run, output in the audit |
| F | each box and arrow of a diagram names something that exists | 5-7 | the file and line beside each, in the audit |
| G | each command in the walkthroughs was run and gave what the text says | 9 | output in the audit |

## Audit pre-flight

| item | answer |
|---|---|
| isolation boundary | no query changes |
| authorization | **changes**: paths without a key, only when the documentation is switched on |
| contract | the routes and the message are described, not changed |
| persistence | none |
| throttle | the documentation paths are unthrottled, like the rest of the service; off by default |

## Tasks

| # | what it does | files | how to verify |
|---|---|---|---|
| 1 | plan, roadmap, state board | `docs/` | `node tools/docs-check.mjs` |
| 2 | dependency, settings, open paths, ADR | `service/pom.xml`, `ApiKeyFilter`, both YAML files, `docs/adr/` | A, B, C |
| 3 | annotations and the key scheme | the two controllers, one new configuration class | D |
| 4 | `docs/api/asyncapi.yaml` | that file | E |
| 5 | context and components | `docs/diagrams/` | F |
| 6 | sequence of a charge, retries and dead letters, states | `docs/diagrams/` | F |
| 7 | data model, cluster, observability | `docs/diagrams/` | F |
| 8 | architecture and technology guides | `docs/guide/` | `node tools/docs-check.mjs` |
| 9 | getting started, failure walkthroughs, README | `docs/guide/`, `README.md` | G |

Each diagram is a `.excalidraw` source with an image beside it, because GitHub does not draw the
source. The images are made on this machine; sending a drawing to excalidraw.com needs the owner's
yes first.

## Docs to touch

`README.md`, `docs/roadmap/step-1.md`, `docs/dev/state.md`, `docs/adr/INDEX.md`,
`tools/docs-check.map.json` (the new folders), `vault/00-MAP.md`.

## Risks and points of attention

- springdoc 3.2.0 on Spring Boot 4.1.3 is not proven until task 2 runs.
- Making the images locally is not proven; if it fails, the owner decides how to make them.
- A diagram ages in silence: the documentation gate counts commits on text files, not on drawings.

## Post-execution

- `[decision]` the images are SVG files drawn by `tools/excalidraw-svg.mjs`, so that an edited source
  can be drawn again without a new dependency and without sending it anywhere.
- `[finding]` `tools/docs-check.mjs` (checks `doc-vs-code` and `document-declared`): an `else` binds to the
  inner `if`, so an area that names a single file is ignored, and one that names a folder with anything but
  markdown crashes with EISDIR. Not fixed here; the areas must name folders holding only markdown.
- `[deviation]` the diagram index is `docs/guide/diagrams.md`, not a file beside the drawings, for that reason.
- `[finding]` audit, 2026-12-21, clean-context review: three claims did not hold and were fixed in the
  commits after the last task: BR-CHG-5 (a `LIVE` rule contradicted by the opened paths, now rewritten
  and tested by `ApiDocsIT`), the eventId text of the Kafka contract, and scenario 5 of the walkthroughs.
  Lesson L1. Tests that checked less than the filter opens were widened (229 cases, 0 failures).
- `[finding]` not done: `docs/api/asyncapi.yaml` was not validated against the AsyncAPI specification, only
  its payload schema against the example; the `.excalidraw` files were not opened in Excalidraw itself;
  the cluster image was not rebuilt, so the screen on the cluster is unseen.
