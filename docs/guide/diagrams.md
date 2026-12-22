---
last_verified_commit: 7411340
---

# Diagrams

Each diagram is an `.excalidraw` file (open it at <https://excalidraw.com> or with the Excalidraw
extension of an editor) with the `.svg` beside it, drawn from it by `node tools/excalidraw-svg.mjs`.
Edit the source, run the command, commit both. The images use straight strokes.

## Context
![Who talks to the service and what it talks to](../diagrams/01-context.svg)

## Components
![The packages and which way they depend](../diagrams/02-components.svg)

## One charge
![From the request to the final status](../diagrams/03-charge-sequence.svg)

## Failures
![Retry topics, dead letters, parking and replay](../diagrams/04-failures.svg)

## States of a charge
![PENDING, PROCESSING, SUCCEEDED, FAILED](../diagrams/05-charge-states.svg)

## Tables
![The four tables](../diagrams/06-data-model.svg)

## Local cluster
![What runs on k3d and what sets the number of copies](../diagrams/07-cluster.svg)

## Observability
![Where logs, numbers and traces go](../diagrams/08-observability.svg)
