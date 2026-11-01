# Web to Inventory Sync — Stockflow

**Status:** Phase 1 built; Phase 2 APIs and list pages built (B4, 2026-10-25).
Phase 3 built (B8 + B9, 2026-10-31): catalogue reads, live stock and website
order intake are live. The public API is now key-gated; payments (Phase 4) and
the Next.js site (Phase 5) are still pending.
**Date:** 2026-10-07 · **Updated:** 2026-10-25
**Branch:** `new-client-design`
**Supersedes:** all WooCommerce integration work (struck out)

---

## 0. Decision Summary

| Item | Decision |
|---|---|
| **Previous site** | WooCommerce / WordPress — **struck out**. Plugin issues; client changed direction. |
| **New website** | **Next.js** (separate codebase, separate repo) |
| **Payments** | **Paystack** — launched first. Flutterwave added later only if foreign-currency settlement proves necessary. Both accept international cards; Paystack settles in NGN at 3.9% + ₦100 international, 1.5% + ₦100 local |
| **Order capture — website** | Automatic. Website writes orders straight into Stockflow. |
| **Order capture — WhatsApp** | **Manual entry by staff.** No automation. |
| **Staff access** | Staff log into the Stockflow dashboard and enter orders by hand |
| **Accounts** | Staff create their own accounts via invite/setup flow |
| **Existing V1** | Unchanged and frozen on branch `stockflow-v1` |

### Why manual for WhatsApp

A WhatsApp thread is unstructured. The customer does not state one clean line like
"Ankara Wrap Maxi Dress, size L, qty 2". The order is scattered across messages, with
images, negotiation, address corrections and payment chatter mixed in. Any
paste-and-parse approach would fail on real conversations and produce silent errors —
worse than manual entry, because a wrong order looks like a right one.

Manual entry is predictable and reviewable. Automate later, with real message samples
to test against. This is a deliberate choice, not a limitation.

---

## 1. Gap Analysis — What Exists Today

Verified against the live database and the API routes.

### 1.1 Exists and works

| Area | Evidence |
|---|---|
| Products | `products` table + full CRUD API. Variants, SKUs, barcode, cost/selling price, stock min/max |
| Variants | `product_variants` — name, SKU, price, own stock |
| Categories | `categories` + CRUD |
| Suppliers | `suppliers`, `supplier_prices`, `supplier_price_history` + CRUD |
| Stock ledger | `stock_movements` — type, quantity, stock_before, stock_after, unit_cost, reference |
| Users & roles | `users` — admin / member / viewer, enforced in `server/middleware/auth.ts` |
| Settings | `settings` — business name, currency, margins, alert toggles |
| Dashboard | `/api/dashboard/stats`, `/api/dashboard/charts` |

**59 API operations** in `openapi.json` (2026-10-25; excludes the three `__`
dev utilities).

### 1.2 Built in B4 vs still missing

| Item | State (updated 2026-10-31) |
|---|---|
| `orders`, `order_items`, `customers`, `payments` tables | ✅ Built and migrated in B4 |
| `/orders` page | ✅ List, status filter and sales tiles; **detail, create and status-action UI not built** |
| `/customers` page | ✅ List and search; **detail, create and edit UI not built** |
| Returns / refunds | 🟡 Tables only; **no API or UI**. `/returns` was removed by client decision |
| Manual order form | ⬜ **Not built.** Order creation currently exists only as `POST /api/orders` |
| Public write API for the website | ✅ **Built (B9, 2026-10-31)** — `POST /api/public/orders`, key-gated, idempotent, unknown SKU → `unmatched` |
| Webhook receiver | ⬜ Pending Phase 4 |

**Answers to the two questions asked, updated after B4:**

- **Can staff add products?** Yes. Full working CRUD, no change needed.
- **Can staff add customers?** **Not standalone.** The `customers` table and read/
  edit APIs exist, and an order creates or matches a customer automatically. There
  is no create-customer form or `POST /api/customers`; staff cannot add a customer
  by hand until the manual order form exists.

### 1.3 Roles

`server/middleware/auth.ts` currently allows:

| Role | Capability |
|---|---|
| `admin` | Everything |
| `member` | Create/edit products, stock, suppliers — the staff role |
| `viewer` | Read only |

Staff who enter orders need `member` or above. Orders and customers routes must sit
outside the `viewer` block.

---

## 2. What Communicates From Website to Inventory

### 2.1 Authentication

The website must prove it is Stockflow and not a stranger.

| Item | Value |
|---|---|
| Method | API key in `X-Stockflow-Key` header |
| Storage | Server env var only. **Never** in Next.js `NEXT_PUBLIC_*` |
| Scope | Write-only: orders + stock read. No customer PII browsing |
| Rotation | Support two active keys so rotation needs no downtime |
| Rate limit | Per-key, to stop a runaway script flooding the ledger |

**Never** put the key in client-side JavaScript. The browser talks to Next.js; only
the Next.js server talks to Stockflow.

### 2.2 Endpoints to build

| # | Method | Path | Purpose | Priority |
|---|--------|------|---------|----------|
| 1 | `GET` | `/api/public/products` | Product feed for the website | P0 |
| 2 | `GET` | `/api/public/products/:id` | Single product detail | P0 |
| 3 | `GET` | `/api/public/inventory` | Live stock levels | P0 |
| 4 | `POST` | `/api/public/orders` | Order placed on the website | P0 |
| 5 | `POST` | `/api/webhooks/paystack` | Payment confirmed | P0 |
| 6 | `POST` | `/api/webhooks/flutterwave` | Payment confirmed | P0 |
| 7 | `GET` | `/api/public/orders/:ref` | Order status for the thank-you page | P1 |

### 2.3 Website → Inventory: order payload

Sent by the Next.js server on checkout:

```json
{
  "external_id": "ps_1736250000_ab12",
  "channel": "website",
  "payment_provider": "paystack",
  "payment_reference": "PSK_9dk2mf1",
  "payment_status": "pending",
  "currency": "NGN",
  "subtotal": 145000,
  "shipping_total": 0,
  "total": 145000,
  "customer": {
    "external_id": "cust_5512",
    "name": "Amaka Obi",
    "email": "amaka@example.com",
    "phone": "+2348012345678"
  },
  "delivery_address": {
    "line1": "12 Awolowo Road",
    "city": "Ikoyi",
    "state": "Lagos",
    "country": "NG",
    "postal_code": "101233"
  },
  "items": [
    {
      "external_id": "ps_live_99321",
      "sku": "AD-2201-L",
      "name": "Ankara Wrap Maxi Dress",
      "variant": "L",
      "quantity": 2,
      "unit_price": 50000,
      "line_total": 100000
    }
  ],
  "notes": "Please call before delivery"
}
```

**Rules**

- `external_id` is the website's own order id. **Unique.** This is the idempotency key
  — if Paystack calls the webhook twice, the second is ignored, so a customer is never
  charged twice and stock never decrements twice.
- `sku` must exist in Stockflow. Unknown SKU → order is saved as
  `status = 'unmatched'` and **stock is not touched**. Staff resolve it by hand. A
  website typo must never silently decrement the wrong product.
- `currency` comes from `settings.currency`, not from the website.

### 2.4 Inventory → Website: what the site reads

| Field | Purpose |
|---|---|
| `sku`, `name`, `description` | Product pages |
| `variant`, `variant_sku` | Size and colour options |
| `selling_price`, `cost_price` *(read-only)* | Pricing; the site never sets cost |
| `stock_quantity`, `stock_min` | Stock display and availability |
| `is_active` | Hide discontinued items from the site |
| `category`, `images` | Catalogue browsing |
| `low_stock` *(derived)* | `stock_quantity <= stock_min` |

### 2.5 Payment provider → Inventory: webhook

**Provider decision (2026-10-07): Paystack first, Flutterwave deferred.**

Both providers accept international cards, so UK and US customers can pay either way.
The difference is settlement currency:

| | Paystack | Flutterwave |
|---|---|---|
| International card accepted | ✅ Yes | ✅ Yes |
| You receive | **NGN** | NGN by default |
| GBP / EUR settlement | ❌ Not available | ✅ Available |
| USD settlement | Zenith Bank domiciliary account only | ✅ Available |
| International fee | **3.9% + ₦100** | 4.8% |
| Local (NGN) fee | **1.5% + ₦100** | 2.9% |

Paystack is cheaper for Nigerian customers and sufficient for international cards,
since the customer's bank handles conversion. Flutterwave is added only if she needs
to **hold** pounds or euros rather than naira.

**Still true:** international payments are charged and settled in local currency by
default on both providers. Ask the client whether she wants to hold foreign currency
or naira settlement is acceptable — that answer decides if Flutterwave is needed at all.

The handler is built provider-agnostic so adding Flutterwave later means one new
adapter, not a rewrite.

**One flow, two adapters behind a single handler:**

```
Customer pays on website
        ↓
Paystack / Flutterwave confirms
        ↓  signed webhook
POST /api/webhooks/{provider}
        ↓ verify signature  ← reject if invalid
   external_id already seen? → 200, stop. Idempotent.
        ↓
mark order paid
        ↓
write stock_movements rows (type 'out')
        ↓
update stock_quantity
        ↓
return 200 fast
```

**Critical:** the webhook must verify the provider's signature. Without it, anyone
can POST a fake "payment confirmed" and get free stock. Compare the HMAC of the raw
request body using the provider's secret.

Return `200` immediately after validating. Do **not** wait for stock work to finish,
or the provider will retry and the order may be processed twice.

---

## 3. Critical Backend Rule

**`stock_movements` is the single source of truth for stock.** No parallel counters.

Every change — website sale, staff sale, WhatsApp manual sale, return, stock take —
writes a `stock_movements` row. `stock_quantity` is only ever derived by replaying
those rows. One ledger, one path, one place to audit.

This is why idempotency matters so much: the ledger is append-only, so a duplicated
webhook would permanently corrupt stock history.

---

## 4. Delivery Phases

### Phase 1 — Database foundation (P0) ✅ **DONE**

New tables. No behaviour change yet.

| Table | Key columns |
|---|---|
| `customers` | id, external_id, name, email, phone, default_address, notes, marketing_opt_in, created_at |
| `orders` | id, order_number, external_id **unique**, channel, payment_provider, payment_reference, payment_status, status, currency, subtotal, shipping_total, total, customer_id, delivery_address, notes, created_at, updated_at |
| `order_items` | id, order_id, product_id, variant_id, sku, name, variant, quantity, unit_price, line_total, cost_price |
| `returns` | id, order_id, reason, status, refund_amount, created_by, created_at |
| `return_items` | id, return_id, order_item_id, quantity, restock |

- `order_number` is human-facing (`SF-000123`). `external_id` is the website's key.
- Index `orders.external_id`, `orders.customer_id`, `order_items.order_id`.
- **Migrations are additive only.** Never edit `0000_*` files — the local D1 has them
  applied and `schema.ts` is the live Drizzle source.

### Phase 2 — Staff pages (P0) 🟡 **PARTIALLY DONE** (2026-10-25)

| Page | Who | State |
|---|---|---|
| `/orders` | member+ | ✅ List, filter, sales tiles. ⬜ Detail, create, mark-paid/cancel controls |
| `/customers` | member+ | ✅ List, search. ⬜ Detail, create/edit controls |
| Order form | member+ | ⬜ **Not built.** `POST /api/orders` exists and is verified |
| `/movements` | member+ | ✅ **Existing** — the audit trail for all channels |

Manual order entry must produce **the same** `stock_movements` rows as a website order.
One code path, two doors in. The API already guarantees that; only the staff-facing
form is missing.

### Phase 3 — Public API (P0) ✅ **BUILT** (B8 + B9, 2026-10-31)

`/api/public/*` behind the API key. Reads are open; writes need `X-Stockflow-Key`.

- `GET /api/public/products`, `/products/:id`, `/inventory` — B8
- `POST /api/public/orders` — B9. Idempotent on `external_id` **and**
  `payment_reference`, so a replayed checkout returns the original order.
- Unknown / inactive / raw-material SKU → `status = 'unmatched'`, **no stock
  movement**. Staff resolve by hand in `/orders`.
- Deliberate: **no `payments` row and no stock deduction at creation.** The order
  arrives `pending`; Phase 4 writes the payment row and posts the stock.

Still missing from this phase: rate limiting (B10).

### Phase 4 — Payments (P0)

Pick **one** provider first. Paystack recommended for Nigeria-first: simpler docs,
NGN default, better transfer/USSD support.

- Webhook handler with signature verification
- Idempotency on `external_id`
- `payment_status` transitions: `pending → paid | failed | refunded`

### Phase 5 — Website integration (P0, Next.js side)

- Server-side fetch of the catalogue
- Checkout posts to Stockflow, then to the payment provider
- Webhook URL configured in the Paystack/Flutterwave dashboard
- Reconciliation screen: website orders unmatched to Stockflow orders

### Phase 6 — Returns and analytics (P1)

- Returns: restock, restock to supplier, write-off
- `/analytics/sales`, `/analytics/inventory`, `/analytics/products`
- Revenue, best sellers, stock cover, dead stock

### Phase 7 — WhatsApp (deferred, P3)

**Explicitly out of scope.** Revisit only with real message samples and a clear
saving that beats manual entry. Manual entry is the accepted answer for now.

---

## 5. Risks

| Risk | Severity | Mitigation |
|---|---|---|
| Duplicate webhook decrements stock twice | **Critical** | Idempotency on `external_id`; one ledger only |
| Forged webhook claims a fake payment | **Critical** | Verify provider HMAC signature; reject invalid |
| API key leaks in client-side JS | **Critical** | Server-only calls. No `NEXT_PUBLIC_*` key. Never log it |
| Website SKU does not match Stockflow | High | Save `unmatched`, never guess. Staff resolve |
| Money stored as float | High | Integer minor units (kobo), as Paystack/Flutterwave send |
| Order saved, stock write fails | High | Single transaction — both commit or neither |
| Webhook retried, order double-sent | Medium | Idempotency, plus provider-side dedupe |
| Cart shows stock, then sells out | Medium | Re-check stock at payment confirm; reject oversell |
| Staff and website disagree on price | Medium | Stockflow is the pricing authority; the site reads it |

---

## 6. Open Questions

1. **Paystack or Flutterwave?** — ✅ **ANSWERED: Paystack first.** Flutterwave deferred
   unless foreign-currency settlement proves necessary. Both accept international cards.
2. **Does she charge shipping, or free above a threshold?** Affects the checkout payload.
3. **Are prices fixed or negotiated?** Clothing retail often negotiates by DM — if so,
   the site order must be overridable before payment.
4. **Delivery or pickup?** Both need to be representable on the order.
5. **Does the website need its own product images?** — ✅ **ANSWERED.** Files live in the
   storefront repo; Stockflow stores the URL. See `storefront-architecture.md` §9
6. **Who else sees customer PII?** Staff currently see everything. Confirm whether a
   `viewer` role may see customer contact details.
7. **Next.js repo — where does it live?** ✅ **ANSWERED: separate repository.**
   See `storefront-architecture.md` §1
8. **Local prices — one table or override table?** — ✅ **ANSWERED: one price per
   product.** No `product_prices` table. `products.selling_price` is the only price
9. **Customer accounts on the storefront?** If yes, auth belongs in Stockflow rather
    than `better-auth` in the site

### Companion documents

| Document | Covers |
|---|---|
| `storefront-architecture.md` | Repo separation, Next.js stack, connection flow, worldwide pricing |
| `web-to-inventory-sync.md` (this file) | The API contract, payload shapes, security controls |

---

## 6.1 Storefront Integration — Summary

The storefront is **stateless**. It holds no customers, no orders, no products, no cart.

| Concern | Owner |
|---|---|
| Product catalogue | Stockflow |
| Stock levels | Stockflow |
| Customers | Stockflow |
| Orders | Stockflow |
| Payment | Storefront → Paystack |
| Cart | Customer's browser |
| Marketing content (blog) | Storefront, if ever added |

An order reaches Stockflow by **direct POST** on checkout, not periodic sync. Full
rationale in `storefront-architecture.md` §5.

---

## 7. Definition of Done — Phase 1

- [ ] `customers`, `orders`, `order_items` tables created
- [ ] Unique index on `orders.external_id`
- [ ] Money stored in integer minor units
- [ ] Migrations additive; `0000_*` files untouched
- [ ] `schema.ts` updated; `npm run db:generate` run
- [ ] Test order created manually and via API
- [ ] Exactly one `stock_movements` row per unit sold
- [ ] `git status migrations/` shows no edits to existing files
