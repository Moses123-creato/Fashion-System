---
tags: [agent-chats, decisions]
updated: 2026-10-25
---

# Decisions Taken — Agent Chats

| Date | Decision | Why |
|---|---|---|
| 2026-10-23 | Remove tax completely | Nigerian client does not charge or track tax |
| 2026-10-23 | No tax columns anywhere, including orders | Avoid dead schema and misleading UI |
| 2026-10-23 | `0007_remove_tax` uses snapshot/restore | D1 foreign keys + cascades would delete child rows |
| 2026-10-23 | B4 migration is `0008_sales_structure.sql` | `0007` is occupied by tax removal |
| 2026-10-25 | Stock posts at `paid`/`fulfilled`/`closed` only | Draft and confirmed are not sales yet |
| 2026-10-25 | Cancellation restores stock via a `return` movement | The ledger must explain every balance; no silent counter edits |
| 2026-10-25 | Idempotency uses unique `external_id` + unique payment `reference` | Paystack and retries must not double-deduct |
| 2026-10-25 | Customer/order PII is projected, not blanked | A blank phone is indistinguishable from a hidden one |
| 2026-10-25 | `returns`/`discounts` are tables only | No APIs or screens until the client asks |
| 2026-10-25 | `openapi.json` is part of a route change | `test:openapi-sync` caught the stale tax routes |
| 2026-10-25 | Do not commit without explicit approval | Project rule |
| Existing | Stockflow is the source of truth for the storefront | Storefront never owns data or computes money |
| Existing | Money in kobo, quantity in milli-units, ledger is truth | B2 exactness |
| Existing | Target: one D1 database per client | B1 isolation; not implemented yet |

## Consequences carried into B5/B7

- Paystack webhook must be idempotent on `reference`; a retry returns the order.
- Order items snapshot price, SKU, name and cost; never read live prices.
- Guest checkout stays allowed; `orders.customer_id` is nullable.
- `returns` and `discounts` can be exposed later without a migration.

## Links

- [[03 - Questions and Answers]]
- [[02 - Backend Build]]
- [[question]] — full decision record
