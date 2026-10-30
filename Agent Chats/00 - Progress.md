---
tags: [agent-chats, progress]
updated: 2026-10-25
repo: openstock
branch: new-client-design
---

# Progress — Agent Chats

> Session memory, not a duplicate of [[progress]] or [[BACKEND-ROADMAP]].
> Read these five files first. Open the canonical doc only for detail.

## Where we are now

**B4 is complete.** The sales half exists end to end: 8 tables, 11 API operations,
live `/orders` and `/customers` pages, and all three `/analytics` tabs. Tax removal
remains done and applied.

| Item | State |
|---|---|
| Build | `npm run build` exit 0 |
| Manifest | `npm run test:manifest` → **70 invariants, 17 entities, 59 API ops, 0 open questions** |
| OpenAPI | `npm run test:openapi-sync` → **59 operations in sync** |
| Local DB | 12 products · 2 variants · 21 movements · 7 media · 3 orders · 3 customers |
| Git | Tax removal + B4 + docs are **uncommitted** on `new-client-design` |
| Tests | 0 of 70 invariants written; 5 verified manually |

## What B4 added

| Layer | Outcome |
|---|---|
| Migration | `0008_sales_structure.sql` — customers, addresses, orders, order_items, payments, returns, return_items, discounts |
| Logic | `server/utils/sales.ts` — totals, stock posting, ledger restore, aggregates, idempotency |
| APIs | Orders list/create/detail/update; customers list/detail/update; address CRUD |
| PII | `member` never receives customer email, phone or address keys |
| Pages | `/orders`, `/customers`, `/analytics` read real data; nav unhidden |
| Verification | Paid order moved stock; retry did not double-deduct; cancel restored via `return`; 409 on insufficient stock |

## Next three actions

1. **Commit** tax removal + B4 + docs — needs explicit approval.
2. **B7 deploy** to Cloudflare Pages, then verify login/order/create in production.
3. **B3 R2** for media, then **B5 Paystack**, then the test suite.

## Canonical links

- [[progress]] — project progress log (Run 17)
- [[BACKEND-ROADMAP]] — B4 now marked done
- [[question]] — decisions and open questions
- [[Debug/backend]] — 018 D1 Date bug, 019 OpenAPI drift
- [[DATA-FLOW]] — sales flow is live
- [[testkit.manifest]] — 70 invariants

## Related notes

- [[01 - Frontend Build]]
- [[02 - Backend Build]]
- [[03 - Questions and Answers]]
- [[04 - Decisions Taken]]
