---
tags: [agent-chats, backend]
updated: 2026-10-25
---

# Backend Build — Agent Chats

## B4 sales backend — done

| Layer | Change |
|---|---|
| Schema | 8 tables + relations + indexes; migration `0008_sales_structure` applied |
| Shared logic | `server/utils/sales.ts` — normalisation, totals, stock posting, restore, aggregates |
| Orders | list/create/detail/update; stock posts only at paid/fulfilled/closed |
| Customers | list/detail/admin update; `member` PII projection |
| Addresses | CRUD under `/api/customers/:id/addresses`, one default |
| Dashboard | stats + charts read orders/items/payments; sales and order tabs live |
| Contract | `openapi.json` gained 11 operations and lost the 4 tax routes |

## Stock and idempotency

- `orders.external_id` and `payments.reference` are unique.
- Repeating a create with the same `externalId` returns the existing order.
- Repeating `PUT status=paid` does not post stock twice.
- Cancelling a paid order writes one `return` movement per line and decrements
  customer aggregates.
- Insufficient stock returns 409 with `unavailable[]`; no order is written.

## Verification

```
SF-261025-53775F  Royal Gown qty 2 → stock 10 → 8
retry             201 then 200 created:false, stock unchanged
cancel            4 → 5 via return movement
qty 999           409, no order
address create    isDefault cleared the prior default
member PII        only id/name/orderCount/totalSpent/dates/segment
```

⚠️ **Bug fixed — `Debug/backend.md` 018:** a raw `Date` inside a Drizzle `sql`
template reaches D1 unencoded and throws `D1_TYPE_ERROR`. Pass unix seconds.

⚠️ **`npx nuxi typecheck` is broken here** (TypeScript 7 + vue-tsc 3). Build is the
verification gate.

## Backend position

| Phase | Status |
|---|---|
| B1 — multi-tenancy | Not started; one D1 per client |
| B2 — exact money/quantity | Done |
| B3 — R2 storage | Partial — D1 demo storage |
| B4 — sales tables | **Done 2026-10-25** |
| B5 — Paystack | Not started; depends on B4 (now unblocked) |
| B6 — purchases | Not started; likely not needed |
| B7 — deploy | Not started; next |

## Links

- [[Debug/backend]] — 017 cascade trap, 018 D1 Date, 019 OpenAPI drift
- [[BACKEND-ROADMAP]] — full phase detail
- [[01 - Frontend Build]]
- [[04 - Decisions Taken]]
