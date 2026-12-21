# Diagrams

Each diagram is an `.excalidraw` file (open it at <https://excalidraw.com> or with the Excalidraw
extension of an editor) with the `.svg` beside it, drawn from it by `node tools/excalidraw-svg.mjs`.
Edit the source, run the command, commit both. The images use straight strokes.

## Context
![Who talks to the service and what it talks to](01-context.svg)

## Components
![The packages and which way they depend](02-components.svg)

## One charge
![From the request to the final status](03-charge-sequence.svg)

## Failures
![Retry topics, dead letters, parking and replay](04-failures.svg)

## States of a charge
![PENDING, PROCESSING, SUCCEEDED, FAILED](05-charge-states.svg)

## Tables
![The four tables](06-data-model.svg)

## Local cluster
![What runs on k3d and what sets the number of copies](07-cluster.svg)

## Observability
![Where logs, numbers and traces go](08-observability.svg)
