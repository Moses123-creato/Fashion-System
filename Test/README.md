# Test suite — Stockflow

Manifest-driven. One manifest generates every layer.

```
testkit.manifest.ts   ← the domain. The source of truth.
        │
        ├─▶ tests/unit/         property-based, no I/O
        ├─▶ tests/integration/  against the running app
        ├─▶ tests/e2e/           Playwright + axe
        ├─▶ tests/db/           the database rejects the bad write
        ├─▶ k6/                 perf, thresholds read from the manifest
        └─▶ openapi.json        verified against the real route table
```

## Commands

| Command | What it does |
|---|---|
| `npm run test` | unit → integration → db → e2e, in order |
| `npm run test:unit` | property-based only |
| `npm run test:integration` | against the running app |
| `npm run test:db` | direct D1 access |
| `npm run test:e2e` | Playwright |
| `npm run test:manifest` | lint the manifest (strict) |
| `npm run test:openapi-sync` | prove openapi.json matches the real routes |
| `npm run test:mutation` | Stryker mutation testing |
| `npm run test:perf` | k6 smoke |
| `npm run test:schemathesis` | fuzz the OpenAPI spec |

## The gate

`npm run test:manifest` currently reports **5 open questions**. They are real
decisions that change how tests must be written — most importantly whether money
moves off SQLite `REAL` before the money tests are written.

See `Test/contracts/traceability.md` for the full matrix, and
`testkit.manifest.ts` → `openQuestions` for the questions themselves.

## The blueprint

`Test/blueprint/` is the toolkit's template and is **read-only**. The project
owns `testkit.manifest.ts` and `Test/contracts/traceability.md`.
