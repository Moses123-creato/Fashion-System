# Stockflow — Backend Roadmap

**Created:** 2026-10-12 · **Last updated:** 2026-10-25
**Branch:** `new-client-design` @ `cee35f6` (pushed)
**Database:** Cloudflare D1 (SQLite) via NuxtHub — local dev only so far
**Deploy target:** Cloudflare Pages via `npm run deploy:cf`
**Status:** Frontend feature-complete. Backend inventory **and sales** halves are
built; the remaining work is deploys, payments, R2 and the test suite.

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

### Migrations — 8 applied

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
| Branch | `new-client-design` @ `cee35f6` (pushed) |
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
| `NUXT_PAYSTACK_SECRET_KEY` | ❌ | ❌ | **Phase B5** — payments |
| `NUXT_PAYSTACK_PUBLIC_KEY` | ❌ | ❌ | **Phase B5** — checkout |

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

| Phase | What it delivers | Status | Time left |
|---|---|---|---|
| **B0** | Production build gate | ✅ **DONE** 2026-07-17 | — |
| **B1** | Multi-tenancy — one DB per client | ⬜ not started | ~4 hrs |
| **B2** | Exact money + quantity, ledger truth | ✅ **DONE** 2026-07-17 | — |
| **B3** | R2 storage (bytes out of the database) | ⬜ not started | ~2 hrs |
| **B4** | **Sales tables** — orders, customers, payments | ✅ **DONE (backend)** 2026-10-25 | UI form/detail backlog |
| **B5** | Paystack payments | ⬜ not started | ~3 hrs |
| **B6** | Purchases | ⬜ not started | ~3 hrs |
| **B7** | Deploy to Cloudflare | ⬜ not started | ~2 hrs |
| | **Also outstanding** | | |
| | **The test suite** — 70 invariants described, **0 written** | ⬜ not started | ~6–8 hrs |

⚠️ **The inventory half of the backend is done.** Products, stock, the ledger,
suppliers, media, the dashboard aggregates, and the exactness of the numbers are
all built and verified.

⚠️ **The sales half is built.** Orders, customers, addresses and payments are
live; `/orders` and `/customers` read real data and `/analytics` has all tabs.

⚠️ **Recommended order from here:** **B7** (deploy) → **B3** (R2) → **B5**
(payments) → **B1** (multi-tenancy) → the test suite. Deploy early so each step
is proven in the real environment.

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
| 7 | Paystack secret + public key | paystack.com dashboard | B5 |
| 8 | Strong session password | generate yourself | B7 |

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
- [ ] **An order reduces stock exactly once, even with webhook retries** — B4, B5
- [ ] **App runs on Cloudflare Pages with remote D1 + R2 + KV** — B7
- [ ] **The test suite exists** — 52 invariants described, 0 written

⚠️ **Nine of thirteen done.** The four that remain are the sales side, the
remote infrastructure, and the tests.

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