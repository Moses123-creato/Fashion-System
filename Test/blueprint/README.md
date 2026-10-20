# The blueprint — how an agent configures the toolkit to a project

This is the operating manual for the agent that will build out the test suite
for your inventory system. It is a **procedure**, not a set of tests. No test
scripts ship with this — the agent writes them, driven by the manifest.

## The one idea

```
        ONE manifest  ──generates──▶  FIVE test layers
     (the domain described)          unit / integration / e2e / db / perf
```

The manifest describes the domain: entities, fields, API, screens, roles,
lifecycles, and the business rules that must always hold. Every test layer is
derived from it. Nothing is hardcoded to "inventory" — the domain lives in the
manifest, so the same toolkit configures any project.

This is what turns breadth into depth. A generic suite tests that the app
returns 200. A manifest-driven suite tests that **a SKU cannot change after
creation**, that **a posted movement is immutable**, and that **two concurrent
issues cannot drive a balance negative** — and it can enumerate those rules
because they were written down.

## Files

```
blueprint/
├── README.md                    this file - the procedure
├── manifest.schema.ts           the contract every manifest satisfies
├── manifests/
│   └── inventory.manifest.ts    TEMPLATE for your project
├── contracts/
│   ├── layers.md                what each layer must contain
│   └── traceability.md          test ids, coverage matrix, depth measurement
└── bin/
    └── manifest-lint            validates a manifest (also on PATH)
```

---

## The procedure

Phases are gated. Do not start a phase until the previous gate passes.

### Phase 0 — Preconditions

```bash
manifest-lint --help
playwright --version && k6 version && schemathesis --version
```

All present and working. If `manifest-lint` is missing:

```bash
ln -sfn ~/testkit/blueprint/bin/manifest-lint ~/.local/bin/manifest-lint
```

**Gate:** every tool answers a `--version`.

---

### Phase 1 — Discover (read-only)

The agent reads the project and produces a **draft manifest**. It must not
write a single test in this phase, and it must not edit application code.

Read, in this order:

1. Migrations and schema files → the real entity list and field types.
2. Route handlers and controllers → the real API surface.
3. Pages and components → the real screen list.
4. Auth middleware → the real roles and permissions.
5. Validation schemas (zod, class-validator, etc.) → the real field rules.
6. Existing service/domain code → the real business rules.

Then produce `testkit.manifest.ts` at the project root, starting from
`manifests/inventory.manifest.ts` and reconciling it against what was read.

**The agent's output at this point is a manifest and a list of questions.**
Not tests.

**Gate:** `manifest-lint testkit.manifest.ts` runs and reports no structural
errors. The linter catches dangling references, duplicate ids, a decimal
without a scale, an enum with no values, a role that does not exist, and an
entity with no invariants.

---

### Phase 2 — Reconcile (the human gate)

**This is the most important phase. The agent must stop and ask.**

Some things cannot be read from code. The manifest's `openQuestions` list is
the agent's script for this conversation:

- Is delete a soft delete or a hard delete?
- Is the system multi-tenant?
- How is stock concurrency guaranteed?
- Which mime types are allowed?

For every question the agent must:

1. Present the question, the evidence it found in the code, and the two or
   three plausible answers with their consequences.
2. Recommend one.
3. **Wait for the answer.** Then update the manifest and re-lint.

The agent must not guess on these. Guessing wrong produces a green suite that
proves nothing — worse than no suite, because it looks like coverage.

The same applies to any `todo:` comment in the manifest. Each one is a
question that must be answered before the affected tests are written.

**Gate:** `manifest-lint testkit.manifest.ts --strict` passes. Zero errors,
zero warnings, zero unresolved questions.

---

### Phase 3 — Scaffold (structure only)

Now the agent writes files, but only **skeletons**.

```bash
cd <project>
testkit-init
```

`testkit-init` installs the dev dependencies and creates
`tests/unit`, `tests/integration`, `tests/e2e`, `tests/db` plus a
`vitest.config.ts`.

The agent then creates, for each layer, one file per the naming table in
`contracts/layers.md`, containing:

- The correct imports.
- A header comment naming the invariant ids the file covers.
- One `it()` per invariant, with the title format
  `INT-PRODUCT-001: <statement>`, and an empty body marked
  `// TODO: implement` or a `it.todo(...)`.

No assertions yet. The point is to get the **shape** reviewed before the
**behaviour** is written.

**Also in this phase:** the fixtures. One factory per entity
(`makeProduct`, `makeMovement`, …) in `tests/fixtures/`, each producing a
valid instance with required fields and satisfiable references, plus a
deterministic seed so runs are reproducible.

**Gate:** the whole suite runs and reports `todo` — no failures, and the
skeleton count matches the manifest's invariant count.

---

### Phase 4 — DB layer

Do this first among the implemented layers. It is the fastest to run and
catches schema problems that make every other layer fail confusingly.

For each `db`-layer invariant, the agent writes a test that proves the
**database** rejects the bad write — a unique violation, a not-null
violation, a check violation, an FK violation, a cascade. Plus: migrations
apply from empty and roll back, and a failed transaction leaves nothing behind.

**Gate:** `npx vitest run tests/db` is green.

---

### Phase 5 — Unit layer

Property-based tests, generated from the field list. The generator comes from
the `EDGE_CASES` table, and the negative inputs come from
`~/testkit/data/bad-inputs.json` and `~/testkit/data/naughty-strings.json`.

The agent must not hand-write string edge cases that the data files already
cover. It should import them.

**Gate:** `npx vitest run tests/unit` is green, and each unit test has a
`fast-check` property rather than three hardcoded examples.

---

### Phase 6 — Integration layer

For every endpoint in the manifest, the full case matrix from
`contracts/layers.md`: happy path, unauthenticated, wrong role, bad input,
missing required field, unknown id, idempotency.

The rule that carries the most value: **the wrong-role case asserts the
database is unchanged**, not just that a 403 came back.

**Gate:** `npx vitest run tests/integration` is green.

---

### Phase 7 — E2E layer

One file per journey, not per page. Axe against every screen. Storage-state
fixtures so the suite does not re-login on every test.

**Gate:** `npx playwright test` is green, and the axe run reports zero
serious or critical violations.

---

### Phase 8 — Perf layer

- k6 targets generated from `api[]`, with the thresholds read from
  `nonFunctional` rather than hardcoded.
- A schemathesis run against the project's real OpenAPI spec. If the spec is
  generated, point schemathesis at it. If it is hand-written, first assert it
  matches the routes the app actually serves.

**Gate:** `BASE_URL=... k6 run k6/smoke.js` passes its thresholds.

---

### Phase 9 — Traceability

Fill in `contracts/traceability.md`. One row per invariant, mapped to the
test ids that prove it.

**Gate:** every invariant id appears in the matrix with status `covered`,
`partial` (with a note), or `blocked` (with the blocking question).

---

### Phase 10 — Measure the depth

This is the phase most people skip, and it is the one that tells you whether
any of the above was worth doing.

```bash
npx stryker run
```

Mutation testing rewrites the source with deliberate bugs and checks whether
your tests catch them. For the inventory domain the mutations that must fail
a test are:

| Mutation | Test that must fail |
|---|---|
| `CHECK (quantity > 0)` → `>= 0` | `DB-MOVEMENT-001` |
| drop the unique index on `sku` | `DB-PRODUCT-001` |
| allow a transition out of `posted` | `INT-MOVEMENT-003` |
| `decimal` → `float` on price | `UNT-PRODUCT-001` |

If mutating a rule leaves the suite green, that rule is not really covered —
you have a test that runs, not a test that proves.

**Gate:** mutation score at or above 80% on the manifest's files, with every
`critical` invariant's mutations explicitly covered. If it is below, add tests.
Do not lower the threshold.

---

## The rules the agent must not break

1. **Never invent a business rule.** If a rule is not in the manifest, either
   it does not exist, or it needs to be added and confirmed in Phase 2.
2. **Never write a test that cannot fail.** If the agent cannot describe the
   wrong outcome it is checking for, the test is decorative.
3. **One invariant, at least one test id.** No orphan tests.
4. **Do not weaken a threshold to make a suite pass.** A red test is
   information. Fix the code or fix the rule — with a human.
5. **Do not assert on implementation details** — internal error strings, log
   output, private function names.
6. **Do not delete an invariant because a test is hard.** That is the test
   telling you the rule is real.
7. **Do not edit application code to make a test pass.** If the app violates
   a confirmed invariant, that is a bug report, not a test to adjust.

## Definition of done

The project is fully configured when:

- [ ] `manifest-lint testkit.manifest.ts --strict` passes
- [ ] Every manifest invariant has a test id in the traceability matrix
- [ ] All four vitest layers and the Playwright suite are green
- [ ] k6 smoke passes its `nonFunctional` thresholds
- [ ] Mutation score ≥ 80% with all `critical` invariants explicitly covered
- [ ] The suite runs from one command, in CI, on a clean checkout

## What the agent may and may not touch

| May | May not |
|---|---|
| Create and edit files under `tests/` | Edit application source to satisfy a test |
| Create `testkit.manifest.ts` at the project root | Modify the blueprint in `~/testkit` |
| Create `k6/` targets in the project | Modify `~/testkit/data/*.json` |
| Create `tests/fixtures/` | Change `nonFunctional` thresholds unilaterally |
| Edit `vitest.config.ts` and `playwright.config.ts` | Bypass the Phase 2 human gate |
| Update `contracts/traceability.md` in the project | Add a dependency that is not in the toolkit |

## The runtime

Once configured, the project owns its own copy of the artifacts. The blueprint
stays in `~/testkit` as the template; the project gets a manifest, a test
suite, a traceability matrix, and a k6 target set.
