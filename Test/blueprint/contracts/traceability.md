# Traceability

The matrix that proves the suite tests the *business*, not just the code.

## Test ids

```
<LAYER>-<ENTITY>-<NNN>
```

| Layer prefix | Layer |
|---|---|
| `UNT` | unit |
| `INT` | integration |
| `E2E` | end-to-end |
| `DB` | database |
| `PRF` | performance |

The entity segment is the manifest entity id, uppercased. Cross-entity
invariants use `X` (`INT-X-001`).

The id goes in the `it()` title, so a CI failure names the rule it broke:

```ts
it('INT-PRODUCT-001: a SKU is unique across all products', ...)
```

## The matrix

One row per invariant. Generated from the manifest, kept in version control.

| Invariant id | Layer | Statement | Test ids | Status |
|---|---|---|---|---|
| INV-PROD-001 | db | A SKU is unique across all products. | DB-PRODUCT-001, INT-PRODUCT-001 | covered |
| INV-PROD-002 | integration | A SKU cannot change after creation. | INT-PRODUCT-002 | covered |
| INV-PROD-003 | unit | Price is never negative and never loses precision. | UNT-PRODUCT-001 | covered |
| INV-PROD-006 | integration | Cost is never returned to roles without the permission. | INT-PRODUCT-003, E2E-PRODUCT-001 | covered |
| INV-STOCK-001 | db | A stock balance is never negative. | DB-STOCK-001 | covered |
| INV-STOCK-003 | integration | Two concurrent issues cannot drive the balance negative. | INT-STOCK-002 | covered |

**Status values:**

| Status | Meaning |
|---|---|
| `covered` | at least one test proves it |
| `partial` | a test exists but does not cover every branch of the rule |
| `uncovered` | no test |
| `blocked` | waiting on an open question |

## The coverage rule

**Every invariant in the manifest must have at least one test id.** The linter
can check this once the matrix exists:

```bash
manifest-lint testkit.manifest.ts --matrix contracts/traceability.md
```

An invariant with status `uncovered` is a hole. The suite is green and the
business is still broken.

## The depth rule

Coverage proves you wrote a test. It does not prove the test is good.

**Use Stryker to measure depth.** Mutation testing mutates your source code
with deliberate bugs and checks whether your tests catch them.

```bash
npx stryker run
```

For a manifest invariant, the mutations that matter are the ones that break
that specific rule:

| Invariant | Mutation that must fail a test |
|---|---|
| INV-STOCK-001 (balance never negative) | `>= 0` → `> 0`; remove the check entirely |
| INV-PROD-001 (SKU unique) | drop the unique index |
| INV-MOVE-003 (posted is immutable) | allow the transition from `posted` |
| INV-PROD-003 (price exact) | `decimal` → `float` |

If mutating `if (quantity > 0)` to `if (quantity >= 0)` leaves the suite
green, the invariant is not really covered — you have a test that runs, not a
test that proves.

Suggested threshold: **80% mutation score on the files the manifest covers**,
with every `critical` invariant's mutations explicitly covered. Below that,
add tests rather than lowering the threshold.

## Per-layer commands

```bash
npx vitest run tests/unit                  # unit
npx vitest run tests/integration           # integration
npx vitest run tests/db                    # database
npx playwright test                        # e2e
BASE_URL=http://localhost:3001 k6 run k6/smoke.js
npx stryker run                            # depth
```

All of them from the project root, after `testkit-init` has run.
