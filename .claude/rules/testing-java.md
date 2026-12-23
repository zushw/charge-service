---
paths:
  - "**/src/test/**"
  - "**/*{Test,Tests,IT}.{java,kt}"
---

# Tests on the JVM

The core testing rule (`.claude/rules/testing.md`) holds for these files too. What the build tool
adds:

- **The gate that compares failing cases by name** is `node tools/test-baseline.mjs`. Its command
  tells the build to go on past a red test, so that no module is skipped — which is why that run
  does **not** count as "the tests ran" for the stop gate.
- **To run the tests**, use a phase or task that exits non-zero on a red case (`./mvnw test`,
  `./mvnw verify`, `./gradlew test`), without skip flags.
- **A dependency** is added by editing the manifest, and a new name there goes to the human.
