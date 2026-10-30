# Manual Sales Entry — Walk-in Customer & Order

**Area:** Backend + Frontend / Orders
**Status:** IMPLEMENTED — build-verified; runtime acceptance tests pending.
**Date:** 2026-10-25
**Updated:** 2026-10-27

**Verification (2026-10-27):** `npm run build` exit `0`; `npm run test:manifest`
PASS (70 invariants); `npm run test:openapi-sync` PASS (60 operations). Runtime
orphan-customer check: invalid address → `400`, customers `3 → 3`, orders `3`.
`npx nuxi typecheck` remains broken in this environment (TypeScript 7 + vue-tsc 3,
missing `./lib/tsc` export). Acceptance criteria in §10 are still pending.
**Depends on:** B4 (`server/utils/sales.ts`, `/api/orders`, `/api/customers`)
**Branch:** `new-client-design`

---

## 0. Locked decisions

| # | Decision | Consequence |
|---|---|---|
| 1 | A customer cannot be created without an order | There is **no** `/customers/new`, no standalone customer form and no `POST /api/customers`. Customer details are entered inside the manual order form |
| 2 | Manual entry uses the same logic as a storefront order | The form calls `POST /api/orders`; it does not write customers, stock or payments directly |
| 3 | A new customer requires **name, phone and email** | Both phone and email are required for a new walk-in customer. Existing customers can be selected without re-entering them |
| 4 | A manual order can be saved as **draft** or **paid** | Draft writes no payment and moves no stock. Paid writes one manual payment and posts stock once |
| 5 | Staff may override a fixed product price | Override is allowed only on `channel: 'manual'`; the server stores the catalogue price and the override reason |
| 6 | Order detail is one screen, not a duplicate page | `/orders/:id` reads `GET /api/orders/:id`; the list and detail use the same API and database |

> **Confirmed:** decision 3 means **both** phone and email are required for a new
> customer.

---

## 1. One code path

The manual form is another door into the existing order pipeline, not a second
pipeline.

```
/orders/new
    │
    ▼
POST /api/orders  { channel: "manual", ... }
    │
    ▼
createOrder()  ← the same function used by every order source
    ├── resolveCustomer()       find or create the customer
    ├── resolveAddress()        default or supplied delivery address
    ├── loadOrderLines()        read products/variants and prices
    ├── calcOrderTotals()       money in integer minor units
    ├── db.batch(...)           order + items + payment
    └── postOrderStock()        only when created paid
```

The future storefront checkout calls the same `createOrder()` through its own
authenticated public endpoint. There must never be a “manual stock deduction” or
a “manual customer insert” beside this path.

**No new order-write endpoint.** The authenticated `POST /api/orders` already
exists and is verified.

---

## 2. Scope

### In scope

- `/orders/new` — manual order form with inline customer creation.
- `/orders/:id` — order detail, status actions and price-override display.
- “New order” button on `/orders`; order rows link to detail.
- Server support for:
  - manual-only unit-price override with audit fields;
  - optional delivery address independent of customer creation;
  - new-customer validation (name + phone + email).
- One additive migration for the price-override audit fields.

### Out of scope

- `/customers/new` or any standalone customer creation.
- Customer detail screen (`/customers/:id`) — the existing list/search stays.
- Paystack checkout, refunds, returns and discounts.
- Real-time WebSocket updates.
- Editing an existing customer’s contact details from the order form. The
  admin-only `PUT /api/customers/:id` remains the correction path.

---

## 3. Customer rules

### 3.1 The customer is part of the order

New customer fields live in the order form:

| Field | Required for new customer | Notes |
|---|---|---|
| Name | Yes | Trimmed; used in list/search |
| Phone | Yes | Normalized with the existing `normalizePhone()` |
| Email | Yes | Normalized with the existing `normalizeEmail()`; unique index |
| Address | No | Only needed for delivery; line1, city, state are required if entered |
| Notes | No | Free text |

There is no customer record without an order. If the order write fails, a newly
created customer must not remain behind. Build the customer insert into the same
D1 batch as the order, or delete the just-created customer when the batch fails;
acceptance is **zero orphan customers**.

### 3.2 Existing customer

- Staff search and select an existing customer by name.
- A `member` searches names only; an `admin` may also search email, phone and city.
- Selecting an existing customer attaches the order to that customer and does not
  overwrite their details.
- If the selected customer is missing a phone or email, the order can still be
  attached; completing old records is an admin edit, not a blocker for the order.

### 3.3 Matching a new customer

When the form submits new customer details:

1. Normalize email and phone.
2. Match by email first, then by phone.
3. If the email matches customer A and the phone matches customer B, return
   **409** — do not guess which person this is.
4. If one customer matches, attach the order to that customer and fill only
   missing contact fields. Never overwrite a non-empty field.
5. If nobody matches, create one customer with the order.

### 3.4 PII

The existing rule is unchanged:

- `member` responses omit `email`, `phone`, `city`, `address` and `notes`.
- `admin` sees them.
- A member may **enter** a new customer’s phone and email in the form, but the
  saved response will not show them back.

⚠️ **Review point:** under this rule a member’s order detail will not show the
delivery address. If staff need the address to fulfil a delivery, that is a PII
policy change and should be decided separately.

---

## 4. Order rules

### 4.1 Create status

The form offers two save actions:

| Action | Server status | Payment | Stock | Customer totals |
|---|---|---|---|---|
| Save draft | `draft` | None | Unchanged | Unchanged until paid |
| Save paid | `paid` | One manual payment | Posted once | Incremented once |

“Paid” means cash, transfer or another manual payment already received. The
server creates the payment row; the form does not write it directly.

- Payment provider: `manual`.
- Payment status: `succeeded`.
- If the reference is blank, the server generates `manual_${orderId}`.
- If a reference is supplied, it must be unique; a duplicate returns **409**.
- The payment amount is always the server-calculated order total. The UI does not
  accept a separate amount.

### 4.2 Draft → paid

A draft order is opened at `/orders/:id` and marked paid through the existing
`PUT /api/orders/:id`. That path keeps the atomic claim, stock posting and
customer aggregate update already built in B4.

### 4.3 Order fields

| Field | Rule |
|---|---|
| `channel` | Always `manual` from this form |
| `status` | `draft` or `paid` only at creation |
| `externalId` | Generated once when the form opens; retries return the same order |
| `orderNumber` | Server-generated `SF-…`; not editable |
| Items | At least one finished-good product; variants supported |
| Quantity | Decimal allowed, same milli-unit rules as B4 |
| Delivery | Pickup or delivery; delivery charge is **₦0** in this phase |
| Discount | Not exposed in this phase |
| Notes | Optional |

### 4.4 Stock

- Draft: no stock movement.
- Paid: `assertStockAvailable()` runs before the order is written; insufficient
  stock returns **409** and no order is created.
- A race after that check is handled by the existing `payment_review` path.
- Cancelling a paid order keeps the existing `return` movement behaviour.

---

## 5. Price override

### 5.1 Rule

The catalogue price is the default. If it is wrong, admin or member staff may
override the **unit price** while creating a manual order.

- Only accepted when `channel === 'manual'`.
- A storefront or any non-manual request that sends `unitPrice` returns **400**.
- `unitPrice` must be a non-negative money value.
- `lineTotal` is always recalculated on the server; never trust a client total.
- An override that differs from the catalogue price requires a short
  `priceOverrideReason` (1–200 characters).
- No override is allowed when the order is edited later; corrections after
  creation use the existing cancel/recreate path.

### 5.2 Audit fields

Add to `order_items`, via one additive migration:

| Column | Type | Purpose |
|---|---|---|
| `list_unit_price_minor` | integer (kobo), nullable | Catalogue price at the moment of sale |
| `price_override_reason` | text, nullable | Why the charged price differs |

For every new line, write `list_unit_price_minor` even when there is no override.
`unit_price` remains the charged price. Existing rows keep `NULL` for both.
The `_minor` suffix follows the existing money-column convention; the stored
value is still integer kobo.

This makes an override visible in order detail and auditable without changing
product prices or historical reports.

---

## 6. API contract

### 6.1 New order

`POST /api/orders`

```json
{
  "channel": "manual",
  "status": "paid",
  "externalId": "manual-8f14e45f-ea4b-4c3e-9a1d-2f6b7c8d9e0f",
  "customer": {
    "name": "Amaka Obi",
    "phone": "08031234567",
    "email": "amaka@example.com",
    "line1": "12 Allen Avenue",
    "city": "Ikeja",
    "state": "Lagos",
    "notes": "Walk-in customer"
  },
  "items": [
    {
      "productId": "prod_…",
      "variantId": "var_…",
      "quantity": 2,
      "unitPrice": 48000,
      "priceOverrideReason": "Tag price was wrong; confirmed with owner"
    }
  ],
  "delivery": 0,
  "notes": "Pickup on Saturday"
}
```

For an existing customer, send `customerId` and no `customer` object. To attach a
different delivery address to an existing customer, send an `address` object; the
server resolves it against that customer. This is a new optional input on
`CreateOrderInput` and does not create a second customer.

If `status` is `draft`, omitting `payment` is correct. If `status` is `paid`, the
server creates the manual payment and uses `manual_${orderId}` when no reference
is supplied.

### 6.2 Response

Use the existing response shape:

```json
{
  "ok": true,
  "created": true,
  "orderNumber": "SF-261025-AB12CD",
  "orderId": "ord_…",
  "status": "paid",
  "totals": {
    "subtotal": 96000,
    "discount": 0,
    "delivery": 0,
    "total": 96000
  }
}
```

The form redirects to `/orders/:orderId` after a successful save.

### 6.3 Read and update

- Detail: existing `GET /api/orders/:id`.
- Status actions: existing `PUT /api/orders/:id`.
- Customer picker: existing `GET /api/customers?search=…`.
- No new customer-write endpoint.

---

## 7. Screens

### 7.1 `/orders/new`

A full page, not a modal, because it contains customer, items, delivery and
payment sections.

```
┌ New manual order ─────────────────────────────────────────────┐
│ Customer                                                      │
│  ( ) Existing customer  [ search by name… ]                   │
│  ( ) New walk-in customer                                     │
│      Name* [............]  Phone* [............]              │
│      Email* [............]  Notes [............]              │
│                                                               │
│ Items                                                         │
│  [ product / variant ]  [ qty ]  [ catalogue price ]          │
│  [ override price ]  [ reason if different ]     [ remove ]   │
│  + Add line                                                   │
│                                                               │
│ Fulfilment                                                    │
│  ( ) Pickup   ( ) Delivery  [ line1, city, state ]            │
│                                                               │
│ Payment                                                       │
│  ( ) Save as draft   ( ) Paid — cash/manual                   │
│  Reference (optional) [............]                          │
│                                                               │
│ Notes [....................................................]  │
│                                                               │
│ [ Cancel ]                                  [ Save order ]   │
└───────────────────────────────────────────────────────────────┘
```

- Product picker excludes raw materials.
- Variant stock and product stock are shown; paid orders cannot exceed it.
- Override field is prefilled with the catalogue price; if changed, reason appears.
- The Save button is disabled while submitting; `externalId` stays the same for
  retries.
- Server errors are shown inline: 400 validation, 409 stock/duplicate/contact
  conflict.

### 7.2 `/orders/:id`

The detail screen, linked from every row on `/orders`:

- Header: order number, status badge, channel, created date.
- Customer: name; admin also sees phone, email and address.
- Items: product, variant, SKU, quantity, catalogue price, charged price,
  override reason, line total.
- Totals: subtotal, delivery, total.
- Payment: provider, reference, status, paid date.
- Fulfilment: pickup or delivery address (admin only under current PII rule).
- Notes and timestamps.
- Actions allowed by the existing state machine:
  - draft → Mark paid / Cancel
  - paid → Mark fulfilled / Cancel
  - fulfilled → Close
  - payment_review → show held state; allowed retry/cancel only
- Every action refetches the detail and the list.

### 7.3 `/orders`

- Add a “New order” button for admin/member.
- Make each row open `/orders/:id`.
- Keep the existing filters and sales tiles.

### 7.4 Customer form is not a page

The “customer form” is the customer section inside `/orders/new`. There is no
`/customers/new`, because a customer cannot exist without an order.

---

## 8. Data freshness

This is not a WebSocket live feed. The existing pages fetch on navigation and
after mutations. The order detail and list use the same API and database:

- Opening `/orders/:id` fetches the latest order.
- Saving an order redirects to detail, which fetches the saved row.
- A status action calls the API, then refetches detail and invalidates/refetches
  the orders list.
- If two staff work simultaneously, each sees the latest state on their next
  fetch. True push updates would be a separate polling/SSE phase.

---

## 9. Edge cases

| Case | Required behaviour |
|---|---|
| Double-click Save | Same `externalId` returns the same order; no duplicate stock/payment |
| New email and phone belong to different customers | **409**, no order |
| Existing customer selected | Attach order; do not overwrite contact fields |
| New customer missing phone or email | **400** |
| Paid order, insufficient stock | **409**, no order |
| Race after stock check | Order held in `payment_review`; UI shows it |
| Duplicate manual payment reference | **409** |
| Override with no reason | **400** |
| Override on non-manual channel | **400** |
| Draft order | No payment, no stock, no customer totals yet |
| Order batch fails | No orphan customer remains |
| Member opens detail | No phone/email/address in the response |
| Cancel paid order | Existing single `return` movement |

---

## 10. Acceptance criteria

- [ ] A walk-in order can be created as draft with a new customer, and no stock,
      payment or customer totals move.
- [ ] A walk-in order can be created as paid with a new customer; one payment,
      one stock deduction per line and one customer aggregate update occur.
- [ ] An existing customer can be selected; no duplicate customer is created.
- [ ] A new customer without phone or email is rejected with **400**.
- [ ] Conflicting email/phone matches are rejected with **409**.
- [ ] A failed order leaves no new customer row.
- [ ] A price override updates the line total and payment total, stores the
      catalogue price and reason, and is rejected outside manual orders.
- [ ] `/orders/:id` shows the order and exposes only legal status actions.
- [ ] A member sees no PII in list, create response or detail.
- [ ] Retrying Save with the same `externalId` does not duplicate anything.
- [ ] `/orders` links to detail and to the new-order form without dead routes.

---

## 11. Test plan

1. **API — draft/new customer:** create, assert customer + order + items, zero
   payments, zero movements, aggregate unchanged.
2. **API — paid/new customer:** create, assert one payment, one `out` movement
   per line, aggregate incremented.
3. **API — existing customer:** create with `customerId`, assert no second
   customer and order linked.
4. **API — contact conflict:** arrange email on A and phone on B, submit both,
   assert 409 and no order.
5. **API — missing contact:** omit phone, then omit email; both 400.
6. **API — price override:** paid order with lower price, assert charged total,
   catalogue snapshot, reason; retry without reason → 400; storefront channel →
   400.
7. **API — duplicate reference:** two orders with one manual reference → second
   409.
8. **API — insufficient stock:** paid order over available → 409, no order.
9. **API — idempotency:** same `externalId` twice → one order, one deduction.
10. **UI — form:** new/existing customer toggle; line add/remove; override reason;
    draft and paid saves.
11. **UI — detail:** item prices/override, payment, customer projection, actions.
12. **UI — PII:** member list/detail/search still hide contact and address.

---

## 12. Resolved decisions

1. **Both phone and email** are required for a new customer.
2. The price-override audit migration `0010_manual_price_override.sql` is
   retained; the catalogue price and override reason are stored.
3. A member sees the computed fulfilment mode but not the delivery address.
4. Discounts stay out of this phase.
5. Customer detail remains out of scope; only the inline customer block and
   order detail are built.
