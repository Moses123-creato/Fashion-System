# Traceability — Stockflow

Which invariant is proved by which test id.

> The manifest is the source of truth. If a test and `testkit.manifest.ts`
> disagree, the manifest wins and the test is wrong.
>
> **Status legend**
> - `covered` — a test id exists and proves the invariant.
> - `pending` — a test id is planned; the layer is not written yet.
> - `blocked` — the invariant cannot be tested until a question is answered.

## Coverage summary

| Layer | Invariants | Covered | Pending | Blocked |
|---|---|---|---|---|
| unit | 3 | 0 | 3 | 0 |
| integration | 45 | 0 | 45 | 0 |
| e2e | 0 | 0 | 0 | 0 |
| db | 22 | 0 | 22 | 0 |
| **Total** | **70** | **0** | **70** | **0** |

⚠️ **Nothing is covered yet.** The suite has not been written. This matrix is
the plan and the checklist, not a report of work done.

## Blocking questions

**All five manifest questions are ANSWERED** (2026-07-17). The gate is closed —
`manifest-lint --strict` reports 0 open questions.

| Question | Answer | Where it landed |
|---|---|---|
| `Q-MONEY-01` money as REAL vs kobo | **integer kobo** | migration `0005`, `server/database/units.ts` |
| `Q-QTY-01` fractional stock | **milli-units (×1000)** | migration `0005` |
| `Q-CONC-01` stock concurrency | **atomic conditional UPDATE** | `movements/index.post.ts` |
| `Q-SKU-01` SKU unique + immutable | **unique, but editable** | `products_sku_unique` already existed |
| `Q-STOCKSRC-01` balance column vs ledger | **the ledger is truth** | migration `0006` backfilled the openings |

| Still blocking | Blocks | Affected invariants |
|---|---|---|
| *(none)* | — | — |

⚠️ **B4 closed the last blocker on 2026-10-25.** `INV-X-009` now has real tables
and was verified manually with a member session.

## Entity invariants

| Invariant | Layer | Severity | Test id | Status |
|---|---|---|---|---|
| `INV-CAT-001` category tree has no cycles | db | critical | `DB-CATEGORY-001` | pending |
| `INV-CAT-002` category always has a name | integration | high | `INT-CATEGORY-002` | pending |
| `INV-CAT-003` category with children cannot be deleted | integration | high | `INT-CATEGORY-003` | pending |
| `INV-PROD-001` product always has a name | integration | critical | `INT-PRODUCT-001` | pending |
| `INV-PROD-002` money fields are never negative | integration | critical | `INT-PRODUCT-002` | pending |
| `INV-PROD-003` numeric fields never store non-numeric | db | critical | `DB-PRODUCT-003` | pending |
| `INV-PROD-004` cost price never in the public feed | integration | critical | `INT-PUBLIC-004` | pending |
| `INV-PROD-005` raw materials never in the public feed | integration | critical | `INT-PUBLIC-005` | pending |
| `INV-PROD-006` stock status boundaries | integration | high | `INT-INVENTORY-006` | pending |
| `INV-PROD-007` product delete cascades | db | critical | `DB-PRODUCT-007` | pending |
| `INV-VAR-001` variant belongs to a product, removed with it | db | critical | `DB-VARIANT-001` | pending |
| `INV-VAR-002` variant always has a name | integration | high | `INT-VARIANT-002` | pending |
| `INV-VAR-003` variant money never negative | integration | high | `INT-VARIANT-003` | pending |
| `INV-MEDIA-001` private media is never served | integration | critical | `INT-MEDIA-001` | pending |
| `INV-MEDIA-002` private media is never promoted | integration | critical | `INT-MEDIA-002` | pending |
| `INV-MEDIA-003` media delete is soft and reversible | integration | critical | `INT-MEDIA-003` | pending |
| `INV-MEDIA-004` upload mime type is allowlisted | integration | critical | `INT-MEDIA-004` | pending |
| `INV-MEDIA-005` upload over the limit is rejected | integration | high | `INT-MEDIA-005` | pending |
| `INV-MEDIA-006` storage key is unique | db | high | `DB-MEDIA-006` | pending |
| `INV-MEDIA-007` trashed media is not served | integration | high | `INT-MEDIA-007` | pending |
| `INV-BLOB-001` bytes served back identical | integration | critical | `INT-BLOB-001` | pending |
| `INV-BLOB-002` blob removed with its media row | db | high | `DB-BLOB-002` | pending |
| `INV-SUP-001` supplier always has a name | integration | high | `INT-SUPPLIER-001` | pending |
| `INV-SUP-002` supplier email is valid | integration | medium | `INT-SUPPLIER-002` | pending |
| `INV-SUP-003` supplier row always stores a name | db | high | `DB-SUPPLIER-003` | pending |
| `INV-SUPPRICE-001` supplier price never negative | integration | high | `INT-SUPPLIERPRICE-001` | pending |
| `INV-SUPPRICE-002` supplier price cannot outlive its parent | db | high | `DB-SUPPLIERPRICE-002` | pending |
| `INV-USER-001` user always has exactly one valid role | db | critical | `DB-USER-001` | pending |
| `INV-USER-002` user email is unique | db | critical | `DB-USER-002` | pending |
| `INV-USER-003` password hash never returned | integration | critical | `INT-USER-003` | pending |
| `INV-USER-004` deactivated user cannot authenticate | integration | high | `INT-AUTH-004` | pending |
| `INV-MOVE-001` movement quantity is never zero | integration | critical | `INT-MOVEMENT-001` | pending |
| `INV-MOVE-002` movement quantity is always a number | integration | critical | `INT-MOVEMENT-002` | pending |
| `INV-MOVE-003` stock after equals before plus quantity | integration | critical | `INT-MOVEMENT-003` | pending |
| `INV-MOVE-004` stock never goes negative | integration | critical | `INT-MOVEMENT-004` | pending |
| `INV-MOVE-005` sign matches the movement type | integration | high | `INT-MOVEMENT-005` | pending |
| `INV-MOVE-006` a movement is immutable once written | integration | high | `INT-MOVEMENT-006` | pending |
| `INV-MOVE-007` movement needs an existing product | integration | high | `INT-MOVEMENT-007` | pending |
| `INV-MOVE-008` concurrent issues cannot go negative | integration | critical | `INT-MOVEMENT-008` | **verified manually** — 2 parallel issues → one 200, one 409, final balance 0. Repeated 5×. |
| `INV-MOVE-009` movement always references a product | db | critical | `DB-MOVEMENT-009` | pending |
| `INV-CUST-001` customer aggregates never go negative | db | high | `DB-CUSTOMER-001` | pending |
| `INV-CUST-002` customer email is unique | db | critical | `DB-CUSTOMER-002` | pending |
| `INV-CUST-003` member never sees customer contact fields | integration | critical | `INT-CUSTOMER-003` | **verified manually** — member list/order-detail responses omit email, phone and address; member email search returns 0, admin returns the match; member `PUT /api/customers/:id` → 403. |
| `INV-ADDR-001` one default address per customer | integration | high | `INT-ADDRESS-001` | **verified manually** — creating a default address cleared the previous default; deleting the default promoted the newest remaining address. |
| `INV-ADDR-002` deleting a customer removes addresses | db | high | `DB-ADDRESS-002` | pending |
| `INV-ORD-001` total = subtotal − discount + delivery | unit | critical | `UNT-ORDER-001` | pending |
| `INV-ORD-002` stock posts exactly once | integration | critical | `INT-ORDER-002` | **verified manually** — externalId retry and repeated PUT paid did not deduct twice; 2 parallel PUT paid → one 200, one 409, one out movement; cancel wrote one return movement. |
| `INV-ORD-003` only documented transitions | integration | high | `INT-ORDER-003` | **verified manually** — paid → fulfilled → closed passed; invalid transitions rejected. |
| `INV-ORD-004` order number and external id unique | db | critical | `DB-ORDER-004` | pending |
| `INV-OITEM-001` line total = quantity × unit price | unit | critical | `UNT-ORDERITEM-001` | pending |
| `INV-OITEM-002` product delete keeps the sale snapshot | db | high | `DB-ORDERITEM-002` | pending |
| `INV-OITEM-003` line snapshots never read live prices | integration | critical | `INT-ORDERITEM-003` | pending |
| `INV-PAY-001` payment reference settles one order | db | critical | `DB-PAYMENT-001` | pending |
| `INV-PAY-002` succeeded amount matches order total | integration | high | `INT-PAYMENT-002` | **verified manually** — mismatched amount → 409 with expected/received and no order; failed payment status → 400 and no order. |
| `INV-RET-001` refund never exceeds order total | integration | high | `INT-RETURN-001` | pending |
| `INV-RET-002` return belongs to an existing order | db | critical | `DB-RETURN-002` | pending |
| `INV-RITEM-001` returned qty never exceeds ordered qty | integration | critical | `INT-RETURNITEM-001` | pending |
| `INV-RITEM-002` return item references real parents | db | critical | `DB-RETURNITEM-002` | pending |
| `INV-DISC-001` percent/fixed values stay in range | db | high | `DB-DISCOUNT-001` | pending |
| `INV-DISC-002` usage limit is enforced | integration | high | `INT-DISCOUNT-002` | pending |

## Cross-entity invariants

| Invariant | Layer | Severity | Test id | Status |
|---|---|---|---|---|
| `INV-X-001` a role without write permission cannot mutate | integration | critical | `INT-AUTH-001` | pending |
| `INV-X-002` unauthenticated requests return 401 and leak nothing | integration | critical | `INT-AUTH-002` | pending |
| `INV-X-003` only an admin may reach the user endpoints | integration | critical | `INT-AUTH-003` | pending |
| `INV-X-004` the public feed never leaks internal fields | integration | critical | `INT-PUBLIC-004` | pending |
| `INV-X-005` decimal totals never drift | unit | high | `UNT-MONEY-005` | **verified manually** — kobo storage is exact. |
| `INV-X-006` no numeric column holds text | db | critical | `DB-TYPE-006` | pending |
| `INV-X-007` every nav screen has a real data source | integration | high | `INT-DATA-007` | pending |
| `INV-X-008` seed and clear are unreachable in production | integration | critical | `INT-AUTH-008` | pending |
| `INV-X-009` staff sees customer name + order history, not phone/email/address | integration | critical | `INT-CUSTOMER-009` | **verified manually** — member `/api/customers` returned only id/name/aggregates/segment; email, phone and address keys absent; searching a hidden email returned 0, admin returned the match. |
| `INV-X-010` every product balance equals the sum of its movements | db | critical | `DB-LEDGER-010` | **verified manually** — 12/12 after migration `0006` |

## Planned test files

Derived from `contracts/layers.md` and the manifest.

### `tests/unit/` — no I/O, property-based

| File | Covers |
|---|---|
| `money.spec.ts` | `INV-X-005` — exact decimal arithmetic |
| `numeric-format.spec.ts` | `app/utils/format.ts` — the shared formatter, property-tested against the manifest field constraints |
| `validation.spec.ts` | `app/utils/validation.ts` — the product form validator |

### `tests/integration/` — against the running app

| File | Covers |
|---|---|
| `auth.api.spec.ts` | `INT-AUTH-001` … `INT-AUTH-004`, `INT-AUTH-008` |
| `product.api.spec.ts` | `INT-PRODUCT-001`, `INT-PRODUCT-002` |
| `variant.api.spec.ts` | `INT-VARIANT-002`, `INT-VARIANT-003` |
| `category.api.spec.ts` | `INT-CATEGORY-002`, `INT-CATEGORY-003` |
| `media.api.spec.ts` | `INT-MEDIA-001` … `INT-MEDIA-007`, `INT-BLOB-001` |
| `movement.api.spec.ts` | `INT-MOVEMENT-001` … `INT-MOVEMENT-008` |
| `supplier.api.spec.ts` | `INT-SUPPLIER-001`, `INT-SUPPLIER-002`, `INT-SUPPLIERPRICE-001` |
| `user.api.spec.ts` | `INT-USER-003` |
| `public.api.spec.ts` | `INT-PUBLIC-004`, `INT-PUBLIC-005` |
| `inventory.api.spec.ts` | `INT-INVENTORY-006` |
| `data-source.api.spec.ts` | `INT-DATA-007` |
| `order.api.spec.ts` | `INT-ORDER-002`, `INT-ORDER-003`, `INT-ORDERITEM-003`, `INT-PAYMENT-002` |
| `customer.api.spec.ts` | `INT-CUSTOMER-003`, `INT-CUSTOMER-009`, `INT-ADDRESS-001` |
| `return.api.spec.ts` | `INT-RETURN-001`, `INT-RETURNITEM-001`, `INT-DISCOUNT-002` |

### `tests/db/` — the database rejects the bad write

| File | Covers |
|---|---|
| `product.spec.ts` | `DB-PRODUCT-003`, `DB-PRODUCT-007` |
| `variant.spec.ts` | `DB-VARIANT-001` |
| `media.spec.ts` | `DB-MEDIA-006` |
| `blob.spec.ts` | `DB-BLOB-002` |
| `category.spec.ts` | `DB-CATEGORY-001` |
| `supplier.spec.ts` | `DB-SUPPLIER-003` |
| `supplier-price.spec.ts` | `DB-SUPPLIERPRICE-002` |
| `user.spec.ts` | `DB-USER-001`, `DB-USER-002` |
| `movement.spec.ts` | `DB-MOVEMENT-009` |
| `sales.spec.ts` | `DB-CUSTOMER-001/002`, `DB-ADDRESS-002`, `DB-ORDER-004`, `DB-ORDERITEM-002`, `DB-PAYMENT-001`, `DB-RETURN-002`, `DB-RETURNITEM-002`, `DB-DISCOUNT-001` |
| `types.spec.ts` | `DB-TYPE-006` |
| `migrations.spec.ts` | migrations apply from empty and roll back |

### `tests/e2e/` — one file per journey, axe on every screen

| File | Journey |
|---|---|
| `auth.spec.ts` | sign in, sign out, wrong password |
| `product-crud.spec.ts` | create → list → detail → edit → delete |
| `stock-in-out.spec.ts` | stock in → inventory reflects it → stock out → balance falls |
| `media-upload.spec.ts` | drag a photo → it appears → move to internal → it disappears from storefront |
| `trash-restore.spec.ts` | delete → trash → restore → live again |
| `viewer-readonly.spec.ts` | viewer sees no write controls and no cost |
| `a11y-sweep.spec.ts` | axe against every screen in the manifest |
