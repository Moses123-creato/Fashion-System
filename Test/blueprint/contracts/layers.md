# Layer contracts

What each test layer must contain, and what it is derived from.

The rule across all layers: **a test exists to prove a manifest invariant**.
If a test does not map to an invariant id, it is either redundant or scope
creep. Every test file names the invariant ids it covers in its header comment.

```
// covers: INV-STOCK-001, INV-STOCK-002
```

---

## Naming

| Layer | Path | One file per |
|---|---|---|
| Unit | `tests/unit/<entity>.spec.ts` | entity |
| Unit (cross) | `tests/unit/<topic>.spec.ts` | cross-entity rule |
| Integration | `tests/integration/<resource>.api.spec.ts` | API resource group |
| E2E | `tests/e2e/<journey>.spec.ts` | user journey |
| DB | `tests/db/<concern>.spec.ts` | schema concern |
| Perf | `k6/<target>.js` | load profile |

Test ids: `<LAYER>-<ENTITY>-<NNN>`, e.g. `INT-PRODUCT-004`, `DB-STOCK-001`,
`E2E-MOVEMENT-002`. The id appears in the `it()` title so a failure names the
rule it broke.

---

## Unit — `tests/unit/`

**Derived from:** `entities[].fields` + `entities[].invariants` (layer `unit`).

**Must contain:**

- One property-based test per entity invariant marked `layer: 'unit'`.
- Generators derived from the field list, not hand-written per test.
- No I/O. No database. No HTTP. No filesystem.

**The generator rule.** Every field maps to a generator through the
`EDGE_CASES` table in `manifest.schema.ts`. For a `decimal` field with
`scale: 2`, the generator produces values with at most 2 fractional digits and
the property asserts exact decimal arithmetic. For a `string` field the
property asserts non-empty-after-trim, no control characters, and no markup.

**The edge-case rule.** For every field, the negative cases come from
`~/testkit/data/bad-inputs.json` filtered by the field type, plus the full
`~/testkit/data/naughty-strings.json` for free-text fields. The agent does not
type these by hand.

**Must not:** call the app. If a unit test needs the database, it is an
integration test.

---

## Integration — `tests/integration/`

**Derived from:** `api[]` + invariants with `layer: 'integration'`.

**Must contain:**

- One file per resource group (`product.api.spec.ts`, `movement.api.spec.ts`).
- For every endpoint in the manifest: a happy path, and a role check.
- A shared auth helper that signs in as each role from `roles[]`.
- A shared HTTP helper pointed at the running app under test.
- MSW intercepting **third-party** calls only. The app's own API is real.

**The per-endpoint matrix.** Every endpoint gets these cases:

| Case | Assertion |
|---|---|
| happy path | status is in `statuses[]` and the body matches `response[]` |
| unauthenticated | 401 and an empty body |
| wrong role | 403 and **no row changed** |
| bad input | each `EDGE_CASES` entry for the request fields is rejected |
| missing required field | 400 naming the field |
| unknown id | 404 |
| idempotency | a repeated call does not double-apply, where `idempotent` |

**The auth rule.** For every mutating endpoint, the "wrong role" case asserts
the **database is unchanged**, not just that a 403 came back. A 403 with a
partial write is a real bug and this is where you catch it.

**The sensitive-field rule.** Any field marked `sensitive` is asserted absent
(not zero, not null) for every role without `seesSensitive`.

**Must not:** assert on log output, internal error messages, or HTTP headers
that are not part of the contract.

---

## E2E — `tests/e2e/`

**Derived from:** `web[]` + `lifecycles[]` + invariants with `layer: 'e2e'`.

**Must contain:**

- One file per **journey**, not per page. A journey crosses several screens.
- Axe run against every screen in `web[]` that has `a11y !== false`.
- Role-gated journeys: one per role that has a different view of the data.
- A storage-state fixture so the suite does not log in on every test.

**The journey set for a manifest like the inventory one:**

| Journey | Crosses | Proves |
|---|---|---|
| create product | `/products` → `/products/new` → `/products/:id` | form validation, save, list refresh |
| post a receipt | `/movements/new` → `/movements` → `/inventory` | draft does not move stock, posting does |
| issue stock | `/movements/new` → `/inventory` | insufficient stock is refused in the UI |
| upload media | `/media` → `/products/new` | upload, attach, preview |
| viewer read-only | `/products` → `/inventory` | viewer sees no cost, no write buttons |
| a11y sweep | every screen | axe has no violations |

**The axe rule.** Zero violations of `serious` or `critical` impact. Everything
else is a separate backlog issue, not a test failure — otherwise the suite
becomes noise and gets ignored.

**The selector rule.** Prefer `getByRole`, then `getByLabel`, then a
`data-testid`. Never a CSS class or a DOM position. If no accessible selector
exists, that is an accessibility bug and the test should fail.

**Must not:** `waitForTimeout`. Use web-first assertions.

---

## DB — `tests/db/`

**Derived from:** invariants with `layer: 'db'` + the migration files.

**Must contain:**

- Migrations apply from empty, and roll back cleanly.
- Each `db`-layer invariant is proven **by the database rejecting the bad
  write**, not by the service layer refusing it.
- Constraints are asserted by name.
- Transactions roll back completely.

**The case list:**

| Concern | Assertion |
|---|---|
| unique | a duplicate insert raises a unique violation |
| not-null | a null insert raises a not-null violation |
| check | a value outside the range raises a check violation |
| foreign key | a dangling reference raises an FK violation |
| cascade | deleting the parent removes or detaches the children as declared in `onDelete` |
| rollback | a failed transaction leaves zero rows behind |
| migration | migrating from N-1 to N produces the expected schema |

**The reason this layer exists.** A service-layer check that a quantity is
positive can be bypassed by a migration script, a cron job, or a second
service. A `CHECK` constraint cannot. Prove the constraint is real.

**Must not:** import the application's business logic. The DB tests speak SQL.

---

## Perf — `k6/` + schemathesis

**Derived from:** `api[]` + `nonFunctional`.

**Must contain:**

- A k6 target per critical path, thresholds taken from `nonFunctional`
  (`latencyP95Ms`, `errorRateMax`) — not hardcoded.
- A schemathesis run against the project's real OpenAPI spec.

**The rule.** `nonFunctional.latencyP95Ms` becomes the k6 threshold and
`errorRateMax` becomes `http_req_failed`. If the manifest says 800ms and the
k6 script says 800ms, they cannot drift.

**The rule for schemathesis.** If `project.stack.openApiPath` points at a
generated spec, the spec is the source of truth and schemathesis needs no
hand-written corpus. If the spec is hand-written, the agent must assert it
matches the routes the app actually serves — a stale spec is worse than none.

---

## Cross-cutting: the traceability matrix

`contracts/traceability.md` holds the matrix. Every invariant id must appear
in it, mapped to the test ids that prove it. An invariant with no test id is
uncovered. The matrix is the answer to "is this suite actually testing the
business, or just exercising the code?"
