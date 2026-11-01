# Stockflow — Backend Roadmap

**Created:** 2026-10-12 · **Last updated:** 2026-10-31
**Branch:** `new-client-design` @ `03a53bf` (pushed) — B8 and B9 built, **not yet committed**
**Database:** Cloudflare D1 (SQLite) via NuxtHub — local dev only so far
**Deploy target:** Cloudflare Pages via `npm run deploy:cf`
**Status:** Admin backend is complete — inventory **and** sales halves both built
and verified. **The website-facing half is the gap:** 4 of 7 storefront endpoints
exist (see §1.6). Remaining work: **B10–B11** (website auth, webhooks), then
deploy, R2, shipping, and the test suite.

> This document is the single source of truth for backend work. It records what
> **exists**, what is **missing**, and the exact order to build the rest.

---

# PART 0 — Frontend status

✅ **The frontend is feature-complete.** Every screen the client asked for is
built, working and verified. The remaining items below are polish and
verification, not missing features.

| # | Item | State | Notes |
|---|---|---|---|
| F1 | 8 dead nav routes | ✅ **DONE** 2026-10-14 | `/inventory`, `/orders`, `/customers` built. `/purchases` + `/returns` **removed by client decision**. Analytics collapsed to one `/analytics` page. Nav is 11 real links, zero dead. |
| F2 | Drag-and-drop media upload | ✅ **DONE** 2026-07-17 | `MediaUploader.vue` — drop zone, file picker, per-file progress, client-side WebP compression. |
| F3 | Production build | ✅ **PASSES** 2026-07-17 | `npm run build` → 0 errors, `dist/` 3.4 MB. **The built artifact was also started and probed**, not just built. |
| F4 | Non-admin role untested | ⚠️ TODO | Only one admin account exists. `member` (staff) and `viewer` are untested. |
| F5 | Cross-browser untested | ⚠️ TODO | Chromium only. Firefox / Safari / iOS Safari unverified. |
| F6 | Toast / notification visuals | ⚠️ TODO | Never visually reviewed. |
| F7 | `Debug/front-end.md` 007 | ⚠️ OPEN | Header fix verified on screen; the log entry was never closed. |
| F8 | Stale test entries 6.1–6.8 | ✅ **CORRECTED** | Rewritten in `Test/front-end/test.md` runs 8–12. |

### Frontend gaps that are BACKEND work in disguise

| Gap | Why it is not a front-end task |
|---|---|
| `/orders` and `/customers` show live sales data | ✅ **DONE** — B4 landed 2026-10-25 |
| `/analytics` Sales + Orders tabs | ✅ **DONE** — all three tabs live |
| Media stored in the database | ⚠️ **D1 is demo-grade.** Phase **B3** — move bytes to R2. |

⚠️ **The front end is done. What is missing is the data underneath it.**

---

# PART 1 — What exists today

## 1.1 Database tables (21 defined, all in one database)

| Table | Purpose | Rows now |
|---|---|---|
| `users` | Auth + roles (`admin` / `member` / `viewer`) | 1 |
| `settings` | Single-row tenant config: `businessName`, `currency` | 1 |
| `categories` | Product categories | 3 |
| `products` | Both `finished_good` and `raw_material`. **Money in kobo, quantity in milli-units** | 12 |
| `product_variants` | Colour / size variants. Same unit types | 2 |
| `product_media` | Photos + video. `visibility` = `public`/`private`, soft delete | 0 |
| `media_blobs` | The image/video bytes. **Demo-grade — moves to R2 in B3** | 0 |
| `suppliers` | Supplier records | 0 |
| `supplier_prices` | Per-supplier pricing for a product. Price in kobo | 0 |
| `variant_supplier_exclusions` | Supplier skips a variant | 0 |
| `supplier_price_history` | Price change log | 0 |
| `selling_price_history` | Selling price change log | 0 |
| `stock_movements` | **The only stock ledger.** Quantity in milli-units | 21 |
| `customers` | Buyer record + aggregates (`order_count`, `total_spent`) | 3 |
| `addresses` | Delivery addresses, one default per customer | 1 |
| `orders` | Order header, totals, status, payment status | 3 |
| `order_items` | Line snapshots — name, SKU, unit price, cost | 3 |
| `payments` | Provider reference + amount, unique per reference | 3 |
| `returns` / `return_items` | Return header and restock flags (no API yet) | 0 |
| `discounts` | Coupon codes, limits, expiry (no API yet) | 0 |

### Migrations — 11 applied

| # | Migration | What it did |
|---|---|---|
| 0000 | `sudden_baron_strucker` | Original schema |
| 0001 | `brainy_jack_power` | `products.product_type` — raw material vs finished good |
| 0002 | `cheerful_tombstone` | `product_media` — photo metadata, visibility, soft delete |
| 0003 | `wise_justin_hammer` | `media_blobs` — the image bytes |
| 0004 | `repair_numeric_text` | Repaired text that had been stored in numeric columns |
| 0005 | `exact_units` | **Money → kobo, quantity → milli-units, percent → basis points** |
| 0006 | `backfill_opening_balances` | **Opening balances written into the ledger** |
| 0007 | `remove_tax` | **Tax feature removed** — `taxes` table and both `tax_id` columns dropped, all data preserved |
| 0008 | `sales_structure` | **Customers, addresses, orders, order_items, payments, returns, return_items, discounts** — additive, 8 tables + indexes |
| 0009 | `variant_stock_ownership` | **Moved parent opening stock to the first variant and zeroed the parent** — data-only migration |
| 0010 | `manual_price_override` | **Per-line manual price override** on an order item, with the reason captured |

⚠️ **Two migration folders, and they disagreed.** `server/database/migrations/` is the
one NuxtHub applies (`hub.database: true`, no override). `drizzle.config.ts` used to
point `out` at the **root** `migrations/`, which nothing applies — 0010 only reached
the database because it was copied by hand. ✅ **Fixed 2026-10-31:** `out` now targets
`server/database/migrations`. The stale root folder still exists; delete it once the
next migration has been generated and applied.

⚠️ **`orders.status` has no `unmatched` value** — the sync contract needs it for
unknown SKUs (B9). This is **not** a migration: the column is plain `text`, with no
`CHECK` constraint. The gates are the Drizzle enum and the `CREATABLE_STATUSES`
allowlist in `server/api/orders/index.post.ts`. Both are app-level.

### Exact units — how money and quantity are stored

| Concept | Stored as | Column | Example |
|---|---|---|---|
| Money | integer kobo | `cost_price_minor` | ₦4,500.50 → `450050` |
| Quantity | integer milli-units | `stock_quantity_milli` | 3.5 yards → `3500` |
| Percentage | integer basis points | `margin_percent_bp` | 33.45% → `3345` |

The conversion lives in the **column type** (`server/database/units.ts`), so the
app still passes and receives plain naira and whole units. The unit is in the
**column name** so raw SQL and future code paths are caught.

⚠️ **7 raw SQL sites bypass the column type** and divide the unit back out. Each
is marked with a comment. Missing one would have shown a valuation **100,000× too
large**.

### The ledger is the source of truth

`products.stock_quantity` is a **cache** written only by the movements endpoint.
The product form cannot edit it. Every balance is explainable as the sum of its
movements — **asserted by `INV-X-010`**.

⚠️ Migration `0006` fixed a gap that had been there from the start: opening stock
was never recorded as a movement, so **no** product's balance could be explained
by its ledger. 12 of 12 mismatched. Now 0.

### Stock concurrency

One atomic conditional UPDATE whose WHERE clause carries the guard. D1 has no
interactive transactions, so a row lock is unavailable.

**Proven:** two parallel issues against a balance of 2.25 → one 200, one 409,
final balance 0. Repeated 5 times, 5/5 passed.

⚠️ **Migration trap — there are THREE locations in play:**

```
migrations/                                  ← drizzle-kit writes here (root)
server/database/migrations/                 ← copy required + journal entry
.data/hub/database/migrations/               ← gitignored, NuxtHub actually READS this
```

Drizzle generates into the root folder. NuxtHub applies from
`.data/hub/database/migrations/`, which syncs from `server/database/migrations/`.
**A migration that is not copied into `server/database/migrations/` and added to
its `meta/_journal.json` will never run.** This has caused an outage before — see
`Debug/backend.md` 008.

## 1.2 Infrastructure

| Item | State |
|---|---|
| `wrangler.toml` | ✅ **EXISTS** (2026-07-17) — committed with **placeholder IDs**. Carries `compatibility_flags = ["nodejs_compat"]` and the `DB` binding name. |
| `wrangler.local.toml` | Ignored by git — put your **real** D1 id, bucket and KV id here. |
| D1 binding | ⚠️ Local `.data/hub` only. The **remote database does not exist yet.** |
| KV namespace | Declared in `wrangler.toml` with a placeholder id. Remote one not created. |
| R2 bucket | ⚠️ Declared in `wrangler.toml` with a placeholder name. Remote one not created. |
| Remote deploy | ❌ **Never executed.** |
| Production build | ✅ **Passes** — 0 errors, `dist/` 3.4 MB, and the built artifact was started and probed. |
| Git remote | `https://github.com/Moses123-creato/Fashion-System.git` |
| Branch | `new-client-design` @ `03a53bf` (pushed) |
| Frozen branch | `stockflow-v1` @ `eb18472` (recovery point) |

⚠️ **Why `wrangler.toml` MUST be committed.** Without
`compatibility_flags = ["nodejs_compat"]` the worker dies at boot with
`Uncaught Error: No such module "node:assert"`, and wrangler reports
`all goroutines are asleep - deadlock!`. That is **not** a build error — the build
succeeds and produces a `dist/` that cannot start. Without the `DB` binding every
database route returns 500 `Missing Cloudflare DB binding (D1)`.

The file was previously gitignored, so the bug would have returned on every fresh
clone. It is now tracked, with real IDs kept in the ignored `wrangler.local.toml`.

## 1.3 Environment variables (current)

| Variable | Declared | Set | Used by |
|---|---|---|---|
| `NUXT_SESSION_PASSWORD` | ✅ `.env.example` | ✅ | Session encryption |
| `NUXT_ADMIN_SECRET_KEY` | ⚠️ not in `.env.example` | ❌ | `__clear.post.ts`, `__seed.post.ts` only |
| `R2_ACCESS_KEY_ID` | ❌ | ❌ | **Phase B3** — R2 upload |
| `R2_SECRET_ACCESS_KEY` | ❌ | ❌ | **Phase B3** — R2 upload |
| `NUXT_PAYSTACK_SECRET_KEY` | ❌ | ❌ | **Phase B5 / B11** — payments + webhook signature |
| `NUXT_PAYSTACK_PUBLIC_KEY` | ❌ | ❌ | **Phase B5** — checkout |
| `NUXT_STOREFRONT_ORIGINS` | ✅ `.env.example` | optional | **Phase B8** — comma-separated CORS allow-list for the website (server-only; empty = no cross-origin access) |
| `NUXT_STOREFRONT_KEY_HASHES` | ✅ `.env.example` | ✅ local | **Phase B9** — comma-separated SHA-256 hex digests of the storefront's API key(s). Server-only. Empty ⇒ every storefront write is refused. The table-driven version lands in **B10**. |

⚠️ `NUXT_PUBLIC_DEMO` was **removed** 2026-07-17. It made the login page print
`demo@demo.com / 12345678` to every visitor — a live credential leak on a
production build.

⚠️ **`NUXT_ADMIN_SECRET_KEY` is still not in `.env.example`.** It guards the
destructive `__clear` and `__seed` endpoints. They fail closed today (the secret
is unset → 403), but the variable should be declared so nobody enables it by
accident.

## 1.4 Tables that do NOT exist

✅ **The sales tables now exist** (migration `0008_sales_structure`, applied
2026-10-25). There are no missing sales tables.

| Table | State | Needed by |
|---|---|---|
| `customers` | ✅ created | `/customers`, every order |
| `addresses` | ✅ created | Checkout, orders |
| `orders` | ✅ created | `/orders`, dashboard sales |
| `order_items` | ✅ created | `/orders`, revenue |
| `payments` | ✅ created | Order settlement |
| `returns` / `return_items` | ✅ created, **no API yet** | Future returns flow |
| `discounts` | ✅ created, **no API yet** | Future checkout discount |

⚠️ **`/returns` and `/purchases` were removed from the nav by client decision**
(2026-10-14). The tables exist for future use; no screens or APIs are required
for the current scope.

## 1.5 Known data-type blockers — ✅ RESOLVED

| Problem | Was | Now |
|---|---|---|
| Money was a float | `REAL` — `0.1 + 0.2 = 0.30000000000000004` | ✅ **Integer kobo.** Exact. |
| Quantity was whole units only | `INTEGER` — `3.5 yards` impossible, and `2.7` silently rounded to `3` | ✅ **Integer milli-units.** Exact. |
| Percentage was a float | `REAL` | ✅ **Integer basis points.** |
| The ledger could not explain balances | 12 of 12 products | ✅ **0.** Migration `0006`. |
| Concurrent writes corrupted stock | read-then-write | ✅ **Atomic conditional UPDATE.** Proven 5/5. |

⚠️ **Money is still `REAL` in one place that has not been rebuilt** — none. All
money columns are now integer. Verified by `typeof()` across every table.

## 1.6 Storefront contract — built vs missing

The website (Next.js) is a **separate application**. It never touches D1. It talks
to Stockflow over HTTP only. Of the seven endpoints the contract requires
(`Specs/backend/web-to-inventory-sync.md` §2.2), **four exist**.

| # | Endpoint | Purpose | State |
|---|---|---|---|
| 1 | `GET /api/public/products` | Catalogue feed | ✅ **LIVE** — active finished goods only, public media only, variants + stock, cost/margin stripped |
| 2 | `GET /api/public/products/:id` | Single product detail | ✅ **LIVE** — same rules as the list; hidden/raw-material → 404 |
| 3 | `GET /api/public/inventory` | Live stock levels | ✅ **LIVE** — identity + stock only, 30s cache |
| 4 | `POST /api/public/orders` | Website checkout | ✅ **LIVE (B9)** — keyed, idempotent, unknown SKU → `unmatched`, stock untouched until payment |
| 5 | `POST /api/webhooks/paystack` | Payment confirmed | ❌ missing (B11) |
| 6 | `POST /api/webhooks/flutterwave` | Payment confirmed | ⬜ deferred by decision |
| 7 | `GET /api/public/orders/:ref` | Thank-you page status | ❌ missing (B15) |

Supporting pieces the storefront needs that also do not exist:

| Piece | State | Notes |
|---|---|---|
| CORS for the storefront origin | ✅ done (B8) | `server/middleware/public-cors.ts` — exact-origin allow-list from `NUXT_STOREFRONT_ORIGINS`, `GET`/`HEAD`/`OPTIONS` only, no credentials, `Vary: Origin`. Writes are server-to-server, so no `POST` preflight is offered. |
| API-key auth for the website | 🟡 **env-backed (B9), table in B10** | `X-Stockflow-Key` → SHA-256 compared against `NUXT_STOREFRONT_KEY_HASHES` in `server/middleware/auth.ts`. No `api_keys` table yet: no scopes, `lastUsedAt` or per-key lineage. |
| Per-key rate limiting | ❌ none | The write path must not be floodable. **B10.** |
| Variants in the public feed | ✅ done (B8) | List and detail both return variants with per-variant `stockQuantity` / `inStock`; product stock = sum of variant stock. |
| `unmatched` order status | ✅ done (B9) | Added to the Drizzle enum, to `ORDER_STATUS_META`/`ORDER_STATUS_OPTIONS`, to `ALLOWED` transitions and to the order-detail actions. Deliberately **not** in `CREATABLE_STATUSES` — staff never create one by hand. **No DDL** was needed: `orders.status` is plain `text`. |
| `orders.payment_reference` | ✅ done (B9) | Migration `0011`. Unique index; B11's webhook matches the pending order on this before money is confirmed. |
| Webhook idempotency store | ❌ missing | No `webhook_events` table. Provider retries would double-credit. **B11.** |
| Shipping / delivery pricing | ❌ missing | No zones, rates or free-delivery threshold. **B12.** |
| Discount code validation | ❌ table exists, no API | `discounts` is created but unreachable. **B14.** |
| Returns / refunds | ❌ tables exist, no API | `returns` / `return_items` are unreachable. **B13.** |

⚠️ **The storefront blocks on backend work, not on frontend work.** The admin app
is feature-complete enough to run the shop operationally; **B10–B11** still stand
between a checkout landing in Stockflow and the money being confirmed.

---

# PART 2 — Target architecture

```
                    ┌──────────────────────────────┐
   Client (shop) ──▶│  Stockflow  (Nuxt on Pages)  │
                    └──────────────┬───────────────┘
                                   │
        ┌──────────────────────────┼──────────────────────────┐
        ▼                          ▼                          ▼
   ┌─────────┐              ┌─────────────┐            ┌───────────┐
   │ D1 (SQL)│              │ R2 (files)  │            │ KV (cache)│
   │ products│              │ photos      │            │ sessions  │
   │ stock   │              │ invoices    │            │           │
   │ orders  │              │ video       │            │           │
   └─────────┘              └─────────────┘            └───────────┘
```

## 2.1 Multi-tenancy — one database per client

✅ **Decision LOCKED 2026-10-12 (client confirmed): one D1 database per client.
NOT a shared `tenant_id`.**

Why:
- A bad query or a missing `WHERE` can never leak another shop's data.
- Each shop's backup, restore and size are independent.
- No shared-table performance ceiling.
- Cost is fine — a shop that uses <5M rows/day stays inside the free tier.

**What this means concretely:**

| Thing | Shape |
|---|---|
| Database name | `stockflow-{clientSlug}` e.g. `stockflow-moses-fashion` |
| Schema | **Identical for every client.** No tenant column anywhere. |
| Connection | Server resolves the DB from the request's host or subdomain |
| Provisioning | A new client = create DB + copy migrations + seed `settings` + create admin |
| Client routing | `moses.stockflow.app` → `stockflow-moses-fashion` |

⚠️ **This is the single biggest architectural decision in the whole build.** A
shared-`tenant_id` design would let one database serve 50 shops and make
provisioning trivial, at the cost of every query needing the tenant filter and a
real risk of cross-shop data leaks. I recommend staying with DB-per-client unless
you expect hundreds of shops on one deployment.

✅ **Confirmed — B1 is unblocked.** See `question.md` for the decision record.

---

# PART 3 — Build phases

Each phase ends with something verifiable. Do them in order.

## Where the backend actually stands

### Core platform

| Phase | What it delivers | Storefront? | Status | Time left |
|---|---|---|---|---|
| **B0** | Production build gate | precondition | ✅ **DONE** 2026-07-17 | — |
| **B1** | Multi-tenancy — one DB per client | precondition | ⬜ not started | ~4 hrs |
| **B2** | Exact money + quantity, ledger truth | — | ✅ **DONE** 2026-07-17 | — |
| **B3** | R2 storage (bytes out of the database) | yes — images | ⬜ not started | ~2 hrs |
| **B4** | **Sales tables** — orders, customers, payments | foundation | ✅ **DONE (backend)** 2026-10-25 | UI form/detail backlog |
| **B5** | Paystack payments (admin-side) | yes | ⬜ not started | ~3 hrs |
| **B6** | Purchases | no | ⬜ not started | ~3 hrs |
| **B7** | Deploy to Cloudflare | **precondition** | ⬜ not started | ~2 hrs |

### Storefront integration — the actual gap

| Phase | What it delivers | Storefront? | Status | Time left |
|---|---|---|---|---|
| **B8** | Public product API — detail, variants, stock, CORS | 🔴 **blocking** | ✅ **built** (3 of 3 endpoints), uncommitted | — |
| **B9** | Storefront order intake — `POST /api/public/orders` | 🔴 **blocking** | ✅ **built** (1 of 1 endpoint), uncommitted | — |
| **B10** | Website API keys + rate limiting | 🔴 **blocking** | 🟡 key gate built in B9; table + rate limit left | ~1.5 hrs |
| **B11** | Payment webhooks + reconciliation | 🔴 **blocking** | ⬜ not started | ~3 hrs |
| **B12** | Shipping zones, delivery fees, fulfilment | 🟠 needed for checkout | ⬜ not started | ~2 hrs |
| **B13** | Returns + refunds API | 🟢 P1 | ⬜ tables only, no API | ~2 hrs |
| **B14** | Discount / coupon API | 🟠 needed for promotions | ⬜ table only, no API | ~2 hrs |
| **B15** | Public order status (thank-you page) | 🟠 needed | ⬜ not started | ~1 hr |
| **B16** | Caching, security headers, observability | 🟠 before launch | ⬜ not started | ~3 hrs |
| | **The test suite** — 70 invariants described, **0 written** | — | ⬜ not started | ~6–8 hrs |

**Totals:** ~6.5 hrs to a storefront that can take a real order (B10–B11; B8 and B9
are built), ~14.5 hrs to launch-ready (add B12, B15, B16 and the deploy), ~25.5 hrs
including P1 and tests.

⚠️ **The inventory half of the backend is done.** Products, stock, the ledger,
suppliers, media, the dashboard aggregates, and the exactness of the numbers are
all built and verified.

⚠️ **The sales half is built.** Orders, customers, addresses and payments are
live; `/orders` and `/customers` read real data and `/analytics` has all tabs.

⚠️ **The public half has started.** The catalogue, product detail and live-stock
endpoints exist, with variants, CORS and cache headers, and a keyed checkout now
writes a real order into `/orders`. What is still missing is the payment
confirmation: an order lands `pending` and nothing yet moves stock or marks it
paid.

### Recommended order from here

```
B10 → B11                  ← this makes the website able to sell (B8, B9 done)
        ↓
B7 (deploy) → B12 → B15 → B16 → B3
        ↓
B14 → B13 → B5 → B1 → the test suite
```

Reasoning:

1. **B10–B11 are the actual product.** Orders now land, but nobody can be charged
   and no stock moves until the webhook exists.
2. **B10 before B9 goes live.** The key gate exists (fails closed), but the
   endpoint is still unthrottled — a flood of checkouts must not be able to fill
   D1.
3. **B7 (deploy) early** so each later step is proven against remote D1 + R2, not
   against a local `.data/hub` folder that behaves differently.
4. **B1 (multi-tenancy) last** among the build items — it is a provisioning
   concern, and a single shop can launch without it. The DB-per-client *schema*
   decision is already baked in, so nothing has to be rewritten later.

---

## B0 — Production build gate ✅ **DONE**

**Why first:** if `npm run build` fails, every later phase is untestable on Pages.

- [x] Run `npm run build` — ✅ completed, `dist/` 3.1 MB / 231 files
- [x] Fix every build error — ✅ none; 0 errors in the log
- [x] Confirm the artifact starts — ✅ verified (see below)
- [x] Log result in `Debug/backend.md` — ✅ entry 012

**Note:** the `cloudflare-pages` preset emits to `dist/`, **not `.output/`**.

### ✅ B0 result: PASS

```
npx wrangler pages dev dist --compatibility-date=2025-07-15 \
                            --compatibility-flags=nodejs_compat
→ Ready on http://localhost:8788

/                  -> 302  (redirect to login)
/media             -> 302  (redirect to login)
/api/auth/session  -> 401  (auth required)
```

### 🚨 B0 uncovered a real deploy blocker

⚠️ **Without `nodejs_compat` the worker cannot start at all:**

```
✘ Uncaught Error: No such module "node:assert"
✘ The Workers runtime failed to start.
```

`wrangler.toml.example` declares `compatibility_flags = ["nodejs_compat"]`, but
**no `wrangler.toml` exists** — so the flag is never applied.

⚠️ **`npm run deploy:cf` will fail the same way.** It supplies no flags:

```
nuxi build --preset=cloudflare-pages && wrangler pages deploy dist
```

This is fixed by committing a real `wrangler.toml` — which is Phase B7. It is
recorded here because it blocks deploying, not just previewing.

⚠️ `npm run dev` works fine, which is why this stayed hidden.

---

## B1 — Multi-tenancy foundation ⬜ **NOT STARTED**

**Goal:** one click provisions a fully-working, fully-isolated shop.

- [x] Decide and lock the tenancy model (§2.1) — ✅ confirmed 2026-10-12
- [ ] Create `server/utils/tenant.ts`
      - Resolve client from hostname / subdomain
      - Map host → `stockflow-{clientSlug}`
      - Cache the mapping in KV
- [ ] Update `server/utils/db.ts` to select the tenant's D1 binding
- [ ] Build the provisioning script `scripts/provision-client.ts`
      - create D1 database
      - apply all migrations
      - seed one `settings` row (`businessName`, `currency`)
      - create the first admin user
      - record the client in a master registry
- [ ] Master registry: one small table listing `clientSlug → databaseName → status`
- [ ] Add `NUXT_TENANT_REGISTRY_*` config
- [ ] Write `Docs/` provisioning runbook

**Migration needed:** none to `0000_*`. Provisioning copies existing migrations.
⚠️ The registry is a *separate* database from the tenant databases — a chicken-and-egg
problem, since the app needs to know which DB to talk to before it can read anything.

**Done when:** one script creates a second shop that is completely invisible to the first.

---

## B2 — Fix money and stock precision ✅ **DONE 2026-07-17**

✅ **Complete.** Money is integer kobo, quantity is integer milli-units, percentage
is basis points. Migrations `0005` (exact units) and `0006` (backfill opening
balances) are both applied. `3.5 yards` stores exactly. The ledger now explains
every balance. See `Debug/backend.md` 016.

**Why:** raw materials are sold in halves. `3.5 yards` could not be stored, and
`2.7` was silently rounded to `3` — a real stock loss with nobody told.

### What was done

- [x] **Quantity → milli-units.** `3.5 yards` → `3500`. Integer, exact.
- [x] **Money → kobo.** `₦4,500.50` → `450050`. Integer, exact.
- [x] **Percentage → basis points.** `33.45%` → `3345`.
- [x] **Migration `0005_exact_units`** — table rebuilds with the rescale applied.
      SQLite has no `ALTER COLUMN TYPE`, so each table is recreated, copied, and
      dropped. Child tables are rebuilt **first** because SQLite cannot drop a
      table a live foreign key points at.
- [x] **The conversion lives in the column type** (`server/database/units.ts`),
      so the app still passes and receives plain naira and whole units. No call
      site can forget to convert.
- [x] **The unit lives in the column name** (`cost_price_minor`), so raw SQL and
      future code paths are caught by the name rather than being silently 100×
      out.
- [x] **7 raw SQL sites fixed** — they bypass the column type and divide the
      unit back out. Each is marked with a comment.
- [x] **Forms accept decimals** — the movements input was `min="1"`, which
      blocked 0.5 yards. Now `min="0.001" step="0.001"`.
- [x] **The ledger became the source of truth** — `products.stock_quantity` is a
      cache written only by the movements endpoint. The product form cannot edit
      it: on create the field is the **opening balance** and becomes a movement;
      on edit it is read-only with a pointer to Movements.
- [x] **Migration `0006_backfill_opening_balances`** — opening stock had never
      been recorded as a movement, so **no** product's balance could be explained
      by its ledger (12 of 12). Now 0 of 12.
- [x] **Stock concurrency fixed** — one atomic conditional UPDATE whose WHERE
      clause carries the guard. D1 has no interactive transactions, so a row lock
      is unavailable.
- [x] **Regression tested** — `3.5 − 1.25 = 2.25` exactly. Two parallel issues
      against a balance of 2.25 → one 200, one 409, final balance 0. Repeated
      5 times, 5/5 passed.

⚠️ **Never edit an already-applied migration.** `0000` through `0008` are applied.
New work gets a new file.

**Verified:** `Debug/backend.md` 016 · `Test/front-end/test.md` run 12.

---

## B3 — R2 storage ⬜ **NOT STARTED** (drag-and-drop ✅ done, D1-backed)

**Goal:** the client drags a photo onto a product. No links, no Cloudflare.

✅ **Achieved for the demo without Cloudflare.** Bytes live in `media_blobs` (D1).
The steps below move those bytes to R2. Because `product_media` is metadata-only
and the storefront only ever requests `/api/media/file/<id>`, this is a contained
change — **no storefront edits, no client-visible difference.**

- [x] ~~Drag-and-drop upload UI + client-side WebP compression~~ ✅ 2026-10-15
      `MediaUploader.vue`, `useImageCompress.ts`. 29.53 MB → 1.263 MB.
- [ ] Create the R2 bucket `stockflow-files`  ← **remaining**
- [ ] Add to `wrangler.toml`:
      ```toml
      [[r2_buckets]]
      binding = "BLOB"
      bucket_name = "stockflow-files"
      ```
- [ ] Implement a **presigned upload** endpoint `server/api/media/upload-url.post.ts`
      - authenticated
      - validates content type + size
      - generates a unique key `{clientSlug}/{sku}/{mediaId}.{ext}`
      - returns a short-lived signed URL
- [ ] Browser uploads **directly to R2** (the bytes never pass through the Worker)
- [ ] After upload, `POST /api/media` with the `r2Key` to register the row
- [ ] Serve via a public R2 custom domain or a signed-read proxy
- [ ] Implement the **purge** path so `DELETE forever` actually removes the R2 object
      - currently returns `r2Purged: false`
- [ ] Add a delayed purge job for files trashed >30 days (Cloudflare Cron Trigger)
- [ ] Frontend F2: drag-and-drop zone, per-file progress, video support
      ⚠️ `/media` page + tabs + soft-delete already exist; only the upload UI is missing

⚠️ **Why the client never sees R2:** the app requests a signed URL on their behalf
and the browser uploads straight to storage. The client only drags a file.

**Done when:** a client drags a photo from a phone onto a product and it appears.

---

## B4 — Sales tables ✅ **DONE** 2026-10-25

⚠️ **Backend-complete.** The manual order form and sales detail/action screens
are still front-end backlog; every API they need is live.

**Goal:** orders, customers, payments. Unlocks the 6 dead routes.

Migration `0008_sales_structure.sql` — **additive**, 8 new tables (0007 is
`remove_tax`, applied):

- [x] `customers` — name, phone, email, address, `notes`, timestamps
      ⚠️ **PII VISIBILITY IS BUILT INTO THE SCHEMA, NOT ADDED LATER.**
      Decided 2026-10-17: staff (`member`) sees the customer's **name and order
      history** (order count, total spent, last order) but **NOT** phone, email or
      address. The owner (`admin`) sees everything.
      Implement as a **projected response** — for a `member` caller the endpoint
      returns the name and order fields and omits the contact fields **entirely**
      (absent, not null, not blank). A blank value is indistinguishable from
      "we have no phone number" and leaks that it was redacted.
      Manifest invariant: `INV-X-009`.
- [x] `addresses` — customer, line1, city, state, country, is_default
- [x] `orders` — `order_number`, customer, status, subtotal/discount/shipping/total
      **all money as integer minor units** (per B2); no tax
- [x] `order_items` — order, product, variant, `quantity` (per B2), unit price snapshot
      ⚠️ snapshot the price — never read live price for a historic order
- [x] `payments` — order, provider (`paystack` / `manual`), reference, amount, status, paid_at
- [x] `returns` — order, item, reason, qty, restocked flag
- [x] `discounts` / `coupons` — code, type (percent/fixed), value, limits, expiry

Plus:
- [x] API: order create/read/update, customer read/update, address CRUD.
      A standalone customer create endpoint is deliberately absent; orders create
      or match customers. The staff order form is still pending.
- [x] PII projection + role-aware search: members see no contact fields, and
      searching a hidden email/phone returns no match (`Debug/backend.md` 021)
- [x] Stock effect: placing an order writes to `stock_movements` (`Purpose: Sale`)
- [x] Order status transitions: draft/confirmed/pending → paid; paid →
      fulfilled → closed; cancellation allowed until closed. `payment_review` is
      a transient claim state
- [x] Dashboard revenue queries read from `orders`, not live prices
- [x] Frontend F1: `/inventory`, `/orders`, `/customers`, `/analytics` built (2026-10-14)
      ⚠️ `/returns` and `/purchases` were **removed by client decision** — do not build them.
      `/analytics` is one page with Sales / Orders / Inventory tabs, not three routes.

**Done when:** an order reduces stock and shows up in the dashboard.

✅ **Verified 2026-10-25:** paid order `SF-261025-53775F` reduced Royal Gown stock
10 → 8 and wrote an `out` movement; revenue appears in `/api/dashboard/stats` and
`/api/dashboard/charts`; cancelling restored stock via a `return` movement.
Idempotent `externalId` retry returned the same order and did **not** deduct twice.
Two parallel `PUT paid` requests now resolve to one 200 and one 409 with a single
`out` movement; an atomic status claim prevents the loser from restoring the
winner's stock. Failed/mismatched payments are rejected before an order is
written. A member searching a hidden email or phone gets **0 results**, while an
admin gets the match; see `Debug/backend.md` 021.

---

## B5 — Paystack payments ⬜ **NOT STARTED**

- [ ] Create Paystack account, get `secret key` + `public key`
- [ ] Store as server secrets — **never** in `public` runtime config
- [ ] `POST /api/payments/initialize` → returns authorization URL
- [ ] Verify webhook signature on `POST /api/payments/webhook`
      ⚠️ **webhook must be idempotent** — Paystack retries; double-crediting stock is a real risk
- [ ] Record `payments` row, flip order to `paid`, write the stock movement
- [ ] Frontend: pay button on the order screen

**Done when:** a payment flips an order to paid and reduces stock exactly once.

---

## B6 — Purchases ⬜ **NOT STARTED** — client removed the page, likely not needed

- [ ] `purchases` + `purchase_items` tables
- [ ] Receiving a purchase writes `stock_movements` (`Purpose: Stock In`)
- [ ] Updates `supplier_prices` and writes `supplier_price_history`
- [ ] Frontend `/purchases` route
- [ ] A purchase must **increase** stock; an order must **decrease** it

---

## B7 — Deploy to Cloudflare ⬜ **NOT STARTED**

- [ ] Create the Cloudflare account / project
- [ ] Copy `wrangler.toml.example` → `wrangler.toml`, fill in `database_id`
- [ ] Create remote D1: `npx wrangler d1 create stockflow-moses-fashion`
- [ ] Apply migrations to remote
- [ ] Set **Workers Secrets** (not `.env`):
      ```
      npx wrangler pages secret put NUXT_SESSION_PASSWORD
      npx wrangler pages secret put NUXT_ADMIN_SECRET_KEY
      ```
- [ ] Bind R2 + KV in `wrangler.toml`
- [ ] `npm run deploy:cf`
- [ ] Verify: login, create product, upload photo, place order
- [ ] Write a deploy runbook + rollback steps

⚠️ `.env` is gitignored and **does not deploy**. Secrets set via `wrangler pages secret put`
are the only ones that reach Cloudflare.

---

## B8 — Public product API ✅ **BUILT** (uncommitted)

**Goal:** the website can render a catalogue and a product page from live data.

**State:** all three endpoints exist and were verified against the local dev
server. The admin API is unaffected; `/api/public/*` is the only cross-origin
surface.

- [x] `GET /api/public/products/:id` — single product, 404 for inactive / raw material
- [x] Add **variants** to both endpoints: `id`, `sku`, `name` (e.g. `Large / Black`), `price`, `stockQuantity`, `inStock`, `lowStock`
- [x] Add **stock** to both: `stockQuantity`, `inStock` (derived), `lowStock` (derived from `stock_min`)
- [x] Product-level stock = **sum of variant stock**; never read a parent balance that a variant owns
- [x] Add `updatedAt` so the site can cache-bust
- [x] **CORS**: exact-origin allow-list from `NUXT_STOREFRONT_ORIGINS`, `GET`/`HEAD`/`OPTIONS` only, no credentials
- [x] Cache headers: `Cache-Control: public, max-age=60, stale-while-revalidate=300` + weak `ETag`, `304` on `If-None-Match`
- [x] Contract test asserting **no** `costPrice`, `margin`, `supplier` or `reorderPoint` key can ever appear

**Implementation map**

| File | Role |
|---|---|
| `server/utils/public-catalogue.ts` | Pure allow-list projection + the single stock rule. Unit-tested; no I/O. |
| `server/utils/public-catalogue-db.ts` | Shared loader — one set of visibility rules feeds all three endpoints. |
| `server/utils/http-cache.ts` | `sendPublicJson` — `Cache-Control`, weak ETag, `304`. |
| `server/middleware/public-cors.ts` | Origin allow-list, preflight `204`, `Vary: Origin`. |
| `server/api/public/products/index.get.ts` | Catalogue list (media included). |
| `server/api/public/products/[id].get.ts` | Detail. Missing / inactive / raw material → **404**, never 403. |
| `server/api/public/inventory.get.ts` | Stock-only poll endpoint, 30s cache. |
| `server/middleware/auth.ts` | `/api/public/*` is a **read-only prefix**: `GET`/`HEAD`/`OPTIONS` pass, anything else → `405`. |
| `tests/unit/public-catalogue.spec.ts` | 16 contract tests, all passing. |

**Verified on `:3000`** (with `NUXT_STOREFRONT_ORIGINS=http://localhost:5173`):
list `200` (8 products), detail `200`, inventory `200`, list/inventory stock
identical, raw-material detail `404`, unknown id `404`, matching `If-None-Match`
→ `304`, allowed origin gets `Access-Control-Allow-Origin`, disallowed origin
gets none, `OPTIONS` → `204`.
(When B8 was verified a `POST` returned `405`; since B9 that path answers `401`
instead — a write without a storefront key is refused at the key gate, which is
the stronger answer and the one that survives.)

⚠️ **This map is a security boundary.** The feed is unauthenticated. Every new field
is a potential leak of cost price or internal stock intelligence. Add fields
deliberately, never by spreading the DB row.

⚠️ **B9 must not reuse the read-only prefix rule.** `POST /api/public/orders`
has to prove a storefront API key *before* the auth middleware's public block
lets it through. An unauthenticated write path would let anyone move stock.
→ **Done in B9:** the prefix rule is now read-open / write-keyed.

**Done when:** the website renders a product page with real sizes, real prices and
real stock, from a different origin, with no admin session. — **backend side
satisfied**; the website itself is a separate task.

---

## B9 — Storefront order intake ✅ **BUILT** (uncommitted)

**Goal:** a customer checks out on the website and the order lands in Stockflow,
tagged, idempotent, and impossible to fake.

**State:** `POST /api/public/orders` is live and verified against the local dev
server. Four website orders were created through it (one `pending`, one
`unmatched`, plus two variant/mismatch cases), each visible in `/orders` with
`channel: website`; a replay returned the same order number with
`created: false`; stock did not move. 18 contract tests cover the payload
boundary.

**What was built**

- [x] `POST /api/public/orders` — accepts the §2.3 payload from the sync spec
- [x] **Schema enum:** `'unmatched'` added to `orders.status`. The badge and
      filter option were added to `app/utils/orders.ts`, and `unmatched` was
      added to `ALLOWED` in `server/api/orders/[id].put.ts` plus an action case
      in `app/pages/orders/[id].vue` — without those the order would render but
      could never leave that status.
      ⚠️ **No DDL for the enum.** `orders.status` is plain `text`, so the Drizzle
      union and the runtime allowlists are the only gates.
      ⚠️ **Deliberately NOT added to `CREATABLE_STATUSES`.** Staff must not be
      able to create an unmatched order by hand; that status only ever means
      "the website sent a SKU we could not resolve".
- [x] **SKU resolution** — variant SKUs win over product SKUs, resolved in one
      round trip per table. Unknown, inactive **and** raw-material SKUs all
      become an unmatched line: none of them is sellable today, and all three
      are staff work.
- [x] **Idempotency** — two keys, both enforced: `orders.external_id` (the
      website's id, already unique) and the new `orders.payment_reference` (the
      provider's, caught inside `createOrder` and again after the insert race).
      A replay returns the stored order **before** re-validating against
      today's catalogue, so a retry after a rename or a currency change still
      returns the original order.
- [x] **Line snapshots** — `sku`, `name`, `variantName` and `unitPrice` are
      stored per line by the existing writer, so a later rename or reprice never
      rewrites history.
- [x] **Customer and address** — `resolveCustomer` (dedupe by email, then phone)
      and `resolveAddress`, unchanged; the website path just supplies the input.
- [x] **Response** — `{ ok, created, orderNumber, status, total, currency,
      amountMismatch }`. No name, email, phone, address or customer id.
- [x] **Rejections** — inactive product, raw material, empty cart, quantity ≤ 0,
      negative price, currency mismatch, missing contact, partial address,
      non-object body, and a caller declaring its own payment settled. All `400`.

**Implementation map**

| File | Role |
|---|---|
| `server/api/public/orders/index.post.ts` | Thin handler: read body → normalise → write → return the non-PII shape. |
| `server/utils/public-orders.ts` | Pure payload validation and translation. The security boundary. |
| `server/utils/public-orders-db.ts` | SKU resolution + currency check + `createOrder` call + `amountMismatch`. |
| `server/utils/public-api-key.ts` | `requireStorefrontKey` — SHA-256 of the presented key vs. configured digests, constant-time compare. Fails closed. |
| `server/middleware/auth.ts` | `/api/public/*` is now **read-open, write-keyed**. The check runs before any route code, so a future write route cannot forget it. |
| `server/utils/sales.ts` | One writer for staff and website: `allowUnmatched`, `paymentReference`/`paymentProvider`, reference idempotency, and unresolved lines skipped by `postOrderStock`. |
| `server/database/migrations/0011_storefront_payment_reference.sql` | `orders.payment_reference` + unique index. |
| `tests/unit/public-orders.spec.ts` | 18 tests, all passing. |

**Deviations from the plan above — deliberate, and B11 owns the remainder**

1. **No stock movement at order creation.** The order arrives
   `payment_status: pending`; the sync spec's flow is "mark paid → write
   movements", and `payments.status` has no `pending` value to record an unpaid
   attempt against. Moving stock on an unpaid checkout would let an abandoned
   cart take inventory off the shelf. `postOrderStock` is idempotent on the order
   number, so B11's webhook retry is safe.
2. **No `payments` row.** Same reason: a payment row means money moved. The
   provider's reference is kept on `orders.payment_reference` instead, which is
   what B11 matches before marking the order paid.
3. **`payment_status` may only be `pending`.** A caller cannot self-declare a
   settled payment.
4. **`channel` is never read from the payload.** A website sending
   `"channel": "manual"` would unlock the manual price-override path and name
   its own price. The field is dropped in the normaliser.
5. **A matched line never carries the website's price.** Stockflow reprices from
   the catalogue and sets `amount_mismatch` if the website's total disagrees —
   it does not reject, because by then the customer has already paid.
6. **The key gate shipped now, not in B10.** An unauthenticated order endpoint
   that writes rows is not something to leave open even locally. `X-Stockflow-Key`
   is checked against `NUXT_STOREFRONT_KEY_HASHES` (digests, not keys).
   ⚠️ B10 still owns the `api_keys` table, per-key scopes, `lastUsedAt` and rate
   limiting.
7. **The migration is hand-written.** `drizzle-kit generate` is unusable in this
   repo — snapshots exist only for `0000`/`0001`, so it tries to re-create
   `addresses`. `0011` follows the same shape as `0002`–`0010` and was appended
   to `meta/_journal.json` by hand.

**Verified on `:3000`** with `NUXT_STOREFRONT_KEY_HASHES` set: no key `401`,
wrong key `401`, matched order `201` (`SF-261031-A841BC`, total 90000), replay
`200 created:false` with the same number, unknown SKU `201 status=unmatched` with
`productId: null` and **zero** payments rows, currency mismatch `400`,
`payment_status: "paid"` `400`, variant SKU `LACEg-0-#FFF` matched, claimed
1000 vs catalogue 45000 → `amountMismatch: true` and the catalogue price kept,
empty cart `400`, quantity 0 `400`, stock unchanged at 16 throughout. A staff
manual paid order still deducts stock (16 → 15), so the shared writer did not
regress.

**Done when:** a real checkout from the website appears in `/orders`, stock drops
by the right amount, and replaying the same request changes nothing.
→ **Met, except the stock drop, which is B11 by design.**

---

## B10 — Website authentication + rate limiting 🔴 **BLOCKING THE STOREFRONT**

**Goal:** only the shop's website can post orders, and a runaway script cannot
flood the ledger.

🟡 **Partially built in B9.** The key gate exists and fails closed —
`server/utils/public-api-key.ts` compares the SHA-256 of `X-Stockflow-Key` against
`NUXT_STOREFRONT_KEY_HASHES`, and `server/middleware/auth.ts` enforces it for every
non-`GET` request under `/api/public/*`. What remains is everything that needs a
table: scopes, `lastUsedAt`, rotation lineage and rate limiting.

- [ ] `api_keys` table: `id`, `label`, `keyHash` (SHA-256, never the raw key),
      `scopes`, `isActive`, `createdAt`, `lastUsedAt`, `rotatedFrom`
- [ ] Middleware for `/api/public/*` writes: `X-Stockflow-Key` → hash → lookup → 401
      (today: hash → compare against env digests — **swap the source, keep the call site**)
- [ ] **Two active keys at a time** so rotation needs no downtime — already possible
      with the comma-separated env list; keep it possible with the table
- [ ] `lastUsedAt` written per request (throttled to once a minute)
- [ ] Rate limit in **KV**: per-key sliding window (e.g. 60 orders/min, 600 reads/min) → `429` + `Retry-After`
- [ ] Key generation script `scripts/create-api-key.ts` — prints the raw key **once**
- [x] `NUXT_STOREFRONT_KEY_HASHES` documented in `.env.example`

⚠️ The key lives in the **Next.js server env only**. Never `NEXT_PUBLIC_*`. The
browser talks to Next.js; only Next.js talks to Stockflow.

**Done when:** a request with no key gets 401, a bad key gets 401, a valid key
works, and the 61st order in a minute gets 429.
→ **401s already verified in B9; the 429 is the remaining work.**

---

## B11 — Payment webhooks + reconciliation 🔴 **BLOCKING THE STOREFRONT**

⚠️ **B9 handed this phase two things it must finish.** A website order is created
`pending` with **no `payments` row and no stock movement** on purpose — see the
B9 deviations. B11 owns both halves: write the payment row, and post the stock.

- [ ] `POST /api/webhooks/paystack` — **no session auth**, signature only
- [ ] Verify `x-paystack-signature` = HMAC-SHA512 of the **raw** body with the secret key.
      Read the raw body — a parsed-and-restringified body fails the check.
- [ ] **`webhook_events` table**: `provider`, `eventId` (unique), `payloadHash`, `receivedAt`, `processedAt`
      ⚠️ Provider retries. Without this table a retry double-credits stock. This is the single
      most dangerous bug in the storefront path.
- [ ] Match `reference` → `orders.payment_reference` **first** (that is what a B9 order
      carries), then the `payments` row; **verify the amount** against `orders.total`
      → mismatch sets `amountMismatch = true` and does **not** mark paid
- [ ] On success: `paymentStatus = 'paid'`, `status = 'paid'`, insert the `payments` row,
      and call `postOrderStock` for the order's lines — **once**
      → it is already idempotent on the order number, and it already skips the
      unresolved lines of an `unmatched` order, so an unmatched line can never
      deduct stock even if the order is later marked paid
- [ ] `refund.processed` → `refunded` + restock per policy (B13)
- [ ] Always return `200` to recognised events (a non-200 makes Paystack retry forever)
- [ ] A `payment_review` queue for mismatches, visible in the admin app
- [ ] Provider-agnostic adapter so Flutterwave is one new file, not a rewrite

**Done when:** a sandbox payment flips the order to paid and drops stock exactly
once, proven by sending the same webhook three times.

---

## B12 — Shipping, delivery fees and fulfilment

- [ ] `shipping_zones` + `shipping_rates` tables, or a flat `settings.deliveryFee` if the client wants simple
- [ ] `GET /api/public/shipping?state=` → fee for that destination (cached)
- [ ] Free-delivery threshold in `settings`
- [ ] Validate destination against a known state/city list — reject junk addresses before payment
- [ ] Recompute `total = subtotal − discount + delivery` **server-side**; never trust a client total
- [ ] `POST /api/orders/:id/fulfil` — sets `fulfilled_at`, optional tracking reference
- [ ] Optional: `GET /api/public/orders/:ref/tracking`

⚠️ Delivery is money. It must be computed on the server and snapshotted on the
order, exactly like line prices.

---

## B13 — Returns and refunds API 🟢 P1

Tables exist (`returns`, `return_items`) but nothing reaches them.

- [ ] `POST /api/returns` — order, items, reason, quantities, `restock` flag
- [ ] Restock writes an `in` movement with `Purpose: Return`; **only** when `restock = true`
      (a damaged item must not re-enter sellable stock)
- [ ] `POST /api/returns/:id/approve` → optional Paystack refund
- [ ] Order status → `refunded` / `closed`; totals adjusted
- [ ] Staff screen to record a return from the order detail page
- [ ] Invariant: `stock after return − stock before return = restocked quantity`

---

## B14 — Discounts and coupons API 🟠

`discounts` exists and is already referenced by `orders.discountId`. Nothing can
create or validate one.

- [ ] CRUD: `GET/POST/PUT/DELETE /api/discounts` (admin only)
- [ ] `POST /api/public/discounts/validate` → `{ valid, discountAmount, reason }`
- [ ] Types: percent (basis points) and fixed (kobo) — already in the schema
- [ ] Rules: minimum spend, expiry, global usage limit, **per-customer** limit
- [ ] Increment `usageCount` **inside** the order write, atomically with it —
      a coupon redeemed twice at the same moment must not both succeed
- [ ] Never let `discount > subtotal`; clamp and report

---

## B15 — Public order status 🟠

- [ ] `GET /api/public/orders/:ref` → `{ orderNumber, status, total, items: [{name, qty}] }`
- [ ] **No PII**: no email, phone, address, or customer id on the public shape
- [ ] Require either the API key **or** a signed short-lived token issued at checkout,
      so order numbers cannot be enumerated
- [ ] Rate-limited; 404 for unknown refs, never a 403/500 that confirms existence

**Done when:** the thank-you page can poll and show "paid → shipped" without ever
seeing who the customer is.

---

## B16 — Caching, security headers, observability 🟠

- [ ] **KV cache** for the product feed, invalidated on product / media / settings writes
- [ ] CORS allowlist from env; no wildcard `*` on the write endpoints
- [ ] Security headers: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, CSP for the admin app
- [ ] `GET /api/health` → DB reachable, migrations applied, version
- [ ] Structured request logging for `/api/public/*` and webhooks (status, latency, key label — never the key)
- [ ] `audit_log` table for price overrides, stock adjustments, refunds and role changes
- [ ] D1 nightly export to R2 (backup), plus a documented restore drill
- [ ] Alerting: failed webhooks, `amountMismatch`, 5xx rate

⚠️ A shop that cannot restore a backup does not have a backend; it has a demo.

---

# PART 4 — What YOU need to get from Cloudflare

Nothing here is guesswork. This is the complete list.

| # | Item | Where to get it | Needed by |
|---|---|---|---|
| 1 | Cloudflare account | cloudflare.com | B1 |
| 2 | Account ID | Dashboard → sidebar | B1, B7 |
| 3 | **D1 database id** | `npx wrangler d1 create stockflow-moses-fashion` | B7 |
| 4 | R2 bucket name | `npx wrangler r2 bucket create stockflow-files` | B3 |
| 5 | **R2 access keys** | Dashboard → R2 → Manage → API Tokens | B3 |
| 6 | KV namespace id | `npx wrangler kv namespace create stockflow_kv` | B7 |
| 7 | Paystack secret + public key | paystack.com dashboard | B5, B11 |
| 8 | Strong session password | generate yourself | B7 |
| 9 | **Storefront origin(s)** | the domain the Next.js site will run on | B8 (CORS) |
| 10 | **Storefront API key** | generated by `scripts/create-api-key.ts` | B10 |

⚠️ **Items 3, 5 and 6 are the three you must fill into `wrangler.local.toml`.**
They are placeholders in the committed `wrangler.toml`. Until item 3 is real, every
database route returns 500 `Missing Cloudflare DB binding (D1)` — the app is
otherwise fine.

⚠️ **R2 access keys are the only genuinely new secret.** R2 needs a plan enabled
(usage-based, with a free tier). Everything else is free.

⚠️ **One D1 database per client.** The name in the committed config is a
placeholder for the first shop. Onboarding a second client means another database
and another binding — see phase B1.

**Never commit any of these.** They go in `wrangler.local.toml` (gitignored) and
`wrangler pages secret put` in production.

---

# PART 5 — Definition of done

Backend is complete when:

- [x] `npm run build` passes — **and the built artifact was started and probed**
- [x] `3.5 yards` stores and calculates exactly
- [x] Money totals have zero float drift — integer kobo
- [x] A client drags a photo onto a product and it appears
- [x] Trash → restore works
- [x] Every product balance equals the sum of its movements
- [x] Two concurrent issues cannot drive the balance negative
- [x] No secret is in the repository
- [ ] **Trash → purge removes the real R2 object** — B3
- [ ] **Provisioning creates a second client with no shared data** — B1
- [ ] **An order reduces stock exactly once, even with webhook retries** — B4, B5, B11
- [ ] **App runs on Cloudflare Pages with remote D1 + R2 + KV** — B7
- [x] **The storefront can read the catalogue from another origin** — B8
- [x] **A website checkout lands in `/orders`** — B9 (stock is deliberately
      untouched until the payment is confirmed; see B11)
- [ ] **Only the shop's website can post orders** — key gate done in B9;
      scopes + rate limiting are B10
- [ ] **A Paystack webhook flips an order to paid exactly once** — B11
- [ ] **Totals are server-computed, never trusted from the client** — B12
- [ ] **No public endpoint exposes cost, margin or customer PII** — B8, B9, B15
- [ ] **The test suite exists** — 70 invariants described, 34 written (B8 + B9 contracts)

⚠️ **Ten of nineteen done.** The remaining nine are the payment half, the remote
infrastructure, and the rest of the tests. The admin backend is finished;
**the website-facing backend can take an order but cannot yet be paid.**

---

## Quick answer — "can the storefront go live today?"

**No.** The website can read the catalogue, fetch a product with variants and
stock, and submit a checkout that lands in `/orders` with the right customer,
address and line snapshots. It still cannot be paid: no webhook flips the order to
`paid`, no stock moves, and the write endpoint is keyed but unthrottled. Those
three things are **B10 → B11**, roughly **4.5 focused hours**.

---

# PART 6 — Change log

| Date | Change |
|---|---|
| 2026-10-12 | Created. Recorded frontend audit, backend inventory, 8 phases. |
| 2026-10-12 | Tenancy model **locked**: one database per client. B0 selected as the starting phase. |
| 2026-10-14 | F1 closed: inventory / orders / customers / analytics built; purchases + returns removed; analytics merged into one route. |
| 2026-10-15 | Drag-and-drop upload + WebP compression shipped (D1-backed, demo-grade). Public catalogue feed live. R2 swap remains in B3. |
| 2026-10-17 | Numeric validation fixed in four layers (shared formatter / API guard / form validation / repair migration `0004`). Movements string-concatenation bug fixed — it corrupted the stock ledger, not just a display field. |
| 2026-10-17 | Customer PII rule locked: staff sees name + order history, not phone/email/address. Built into the B4 schema as `INV-X-009`. **No schema or middleware change** — the existing `admin`/`member`/`viewer` model stands, so staff can correct her own errors. |
| 2026-10-17 | Demo → production cleanup: `DATA-FLOW.md` written, `/analytics` wired to real data (was hardcoded zeros), `/orders` + `/customers` hidden, demo credentials banner and `NUXT_PUBLIC_DEMO` removed. |
| 2026-10-30 | **Storefront gap recorded.** Audited all 61 API routes: only `GET /api/public/products` serves the website. Added §1.6 (built vs missing), phased **B8–B16** for the storefront contract, and a critical path (B8 → B9 → B10 → B11). Marked `orders.status` as missing the `unmatched` value the sync spec requires. |
| 2026-10-30 | Order-form fix: `crypto.randomUUID()` is secure-context only, so `/orders/new` died over a plain-HTTP LAN IP. Replaced the three client calls with `app/utils/uuid.ts`. Not a backend change, recorded because it blocked beta testing over the WSL address. |
| 2026-10-31 | **`drizzle.config.ts` `out` repointed** to `server/database/migrations`, the only folder NuxtHub applies. `npx drizzle-kit check` passes against the new path. Root `migrations/` is stale and can be deleted. **Corrected a wrong claim:** `unmatched` needs **no migration** — `orders.status` is plain `text` with no `CHECK`; only the Drizzle enum and `CREATABLE_STATUSES` gate it. |
| 2026-10-31 | **B8 built** (uncommitted): detail + inventory endpoints, variants and derived stock on all three, weak ETag / `304`, CORS allow-list via `NUXT_STOREFRONT_ORIGINS`, and `/api/public/*` changed to a read-only prefix in the auth middleware. Projection extracted into a pure, 16-test contract module. `NUXT_PUBLIC_STOREFRONT_ORIGINS` in this document was wrong — the variable is server-only, `NUXT_STOREFRONT_ORIGINS`. |
| 2026-10-31 | **B9 built** (uncommitted): `POST /api/public/orders` accepts the §2.3 checkout, resolves SKUs (variant first), dedupes the customer, snapshots every line, and answers `{ orderNumber, status, total }` with no PII. Idempotent on both `external_id` and the new `orders.payment_reference` (migration `0011`). Unknown / inactive / raw-material SKUs save as `status = 'unmatched'` with **no stock movement**. `X-Stockflow-Key` is verified in the auth middleware against `NUXT_STOREFRONT_KEY_HASHES` (SHA-256 digests, fails closed) — B10 keeps ownership of the `api_keys` table and rate limiting. 18 contract tests. |
| 2026-10-31 | **B9 decisions recorded as deviations, not omissions.** No `payments` row and no stock deduction at website-order creation: `payments.status` has no `pending` value, and the sync spec's flow is "mark paid → write movements". `postOrderStock` is idempotent on the order number and already skips unresolved lines, so B11's webhook can safely own both halves. `channel` is never read from the payload (it would unlock the manual price-override path) and a matched line never carries the website's price — Stockflow reprices and flags `amountMismatch`. Migration `0011` was hand-written and journal-appended because `drizzle-kit generate` is broken here (snapshots exist only for `0000`/`0001`). |