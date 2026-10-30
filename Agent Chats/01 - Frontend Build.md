---
tags: [agent-chats, frontend]
updated: 2026-10-25
---

# Frontend Build — Agent Chats

## B4 UI wired

| Page | Change |
|---|---|
| `app/pages/orders/index.vue` | Real `/api/orders` list + stats, status filter, search |
| `app/pages/customers/index.vue` | Real `/api/customers` list + stats, segments, admin-only contact column |
| `app/pages/analytics/index.vue` | Sales / Orders / Inventory tabs, range control, charts, top products, status split |
| `app/components/AppSidebar.vue` | Orders and Customers no longer `hiddenUntilData` |

## Verification

- Authenticated SSR requests: `/orders` 200 and rendered `SF-261025-53775F`,
  `Test Buyer`, `Guest One`; `/customers` 200; `/analytics` 200.
- Member session: customer API returned no email/phone/address keys.
- `npm run build` exit 0.

⚠️ Browser click-through of the three pages was not repeated after tax removal;
`/products` create/edit with no tax selector is still the one manual UI check
outstanding.

## Current frontend state

- `/inventory`, `/orders`, `/customers`, `/analytics` are all live.
- `/media` works; storage is still D1-backed until B3.
- `/returns` and `/purchases` were removed by client decision — do not rebuild.

## Links

- [[Test/front-end/test]] — Run 13 tax removal
- [[progress]] — Run 17 B4
- [[02 - Backend Build]]
