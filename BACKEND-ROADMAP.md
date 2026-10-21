# Stockflow — Backend Roadmap

**Created:** 2026-10-12
**Branch:** `new-client-design` (nothing pushed)
**Database:** Cloudflare D1 (SQLite) via NuxtHub — local dev only so far
**Deploy target:** Cloudflare Pages via `npm run deploy:cf`

> This document is the single source of truth for backend work. It records what
> **exists**, what is **missing**, and the exact order to build the rest.

---

# PART 0 — Frontend status (honest audit)

⚠️ **The frontend is roughly 85% done, not finished.** A previous log claimed
search / notifications / gauge / movements-table were unbuilt — that was stale;
they are built and verified. But these are genuinely outstanding:

| # | Item | State | Notes |
|---|---|---|---|
| F1 | ~~8 nav routes are dead links~~ | ✅ DONE 2026-10-14 | `/inventory`, `/orders`, `/customers` built. `/purchases` + `/returns` removed by client decision. Analytics collapsed to one `/analytics` page with Sales / Orders / Inventory tabs. Nav is 11 real links, zero dead. |
| F2 | **Drag-and-drop media upload** | ⚠️ TODO | Only a paste-a-URL box exists. Needs the R2 bucket (see B4). |
| F3 | **Production build never run** | ⚠️ TODO | `npm run build` has never completed. No `.output/` artifact. This must pass before any client sees the app. |
| F4 | **Non-admin role untested** | ⚠️ Blocked | Only one admin account exists. `viewer` is read-only, `member` unverified. |
| F5 | **Cross-browser untested** | ⚠️ TODO | Chromium only. Firefox / Safari / iOS Safari unverified. |
| F6 | **Toast / notification visuals** | ⚠️ TODO | Never visually reviewed. |
| F7 | **`Debug/front-end.md` 007** | ⚠️ OPEN | Overview header at 390px is fixed on screen, but the log entry was never closed. |
| F8 | **Stale test entries 6.1–6.8** | ⚠️ TODO | Claim features are unbuilt. Need correcting. |

**Recommendation:** F3 (the production build) now **passes** — see below. Clear the
remaining F4–F8 before handing the app to a client.

---

# PART 1 — What exists today

## 1.1 Database tables (13 defined, all in one database)

| Table | Purpose | Rows now |
|---|---|---|
| `users` | Auth + roles (`admin` / `member` / `viewer`) | 1 |
| `settings` | Single-row tenant config: `businessName`, `currency` | 1 |
| `categories` | Product categories | 3 |
| `products` | Both `FINISHED_GOOD` and `RAW_MATERIAL` | 8 |
| `product_variants` | Colour / size variants | 0 |
| `product_media` | Photos + video. `visibility` = `public`/`private`, soft delete | 0 |
| `suppliers` | Supplier records | 0 |
| `supplier_prices` | Per-supplier pricing for a product | 0 |
| `variant_supplier_exclusions` | Supplier skips a variant | 0 |
| `supplier_price_history` | Price change log | 0 |
| `selling_price_history` | Selling price change log | 0 |
| `taxes` | Tax rates | 0 |
| `stock_movements` | **The only stock ledger** | 7 |

Migrations applied: `0000_sudden_baron_strucker`, `0001_brainy_jack_power`, `0002_cheerful_tombstone`.

⚠️ **Migration trap:** there are **three** locations in play.

```
migrations/                                  ← drizzle-kit writes here (root)
server/database/migrations/                 ← copy required (gitignored? no)
.data/hub/database/migrations/               ← gitignored, NuxtHub actually READS this
```

Drizzle generates into the root folder. NuxtHub applies from `.data/hub/database/migrations/`,
which syncs from `server/database/migrations/`. **A migration that is not copied into
`server/database/migrations/` and added to its `meta/_journal.json` will never run.**
This has already caused one outage — see `Debug/backend.md`.

## 1.2 Infrastructure

| Item | State |
|---|---|
| `wrangler.toml` | ❌ **Does not exist.** Only `wrangler.toml.example`. |
| D1 binding | Local `.data/hub` only. No remote database created. |
| KV namespace | Enabled in `nuxt.config.ts` (`kv: true`) but no remote namespace. |
| R2 bucket | ❌ **Not configured.** Commented out in the example file. |
| Remote deploy | ❌ Never executed. |
| Git remote | `https://github.com/Moses123-creato/Fashion-System.git` |
| Frozen branch | `stockflow-v1` @ `eb18472` (safe recovery point) |

## 1.3 Environment variables (current)

| Variable | Declared | Set | Used by |
|---|---|---|---|
| `NUXT_SESSION_PASSWORD` | ✅ `.env.example` | ✅ | Session encryption |
| `NUXT_PUBLIC_DEMO` | ✅ `.env.example` | ✅ | Demo flag |
| `NUXT_ADMIN_SECRET_KEY` | ❌ not in example | ❌ | `__clear.post.ts`, `__seed.post.ts` only |

⚠️ **`adminSecretKey` is declared in `runtimeConfig` and used by the dev-only
`__clear` and `__seed` endpoints, but `NUXT_ADMIN_SECRET_KEY` is never set.**
Those endpoints will fail — which is safe, but it should be intentional, not accidental.

## 1.4 Tables that do NOT exist

The app has no sales side at all. **Nine tables are missing:**

| Missing | Needed for | Needed by |
|---|---|---|
| `customers` | Customer records | `/customers`, every order |
| `addresses` | Delivery address | Checkout, orders |
| `orders` | Order header, totals, status | `/orders`, dashboard sales |
| `order_items` | Line items, qty, price snapshot | `/orders`, revenue |
| `payments` | Paystack reference + status | Order settlement |
| `returns` | Return + restock | `/returns` |
| `discounts` / `coupons` | Price reduction | Checkout |
| `stock_movements` exists | — | — |

## 1.5 Known data-type blockers

| Problem | Current | Why it blocks |
|---|---|---|
| **Stock quantity is `INTEGER`** | `products.stock_quantity`, `stock_movements.quantity` | `3.5 yards` of fabric **cannot be stored**. Raw materials are sold by half-units. This blocks B2. |
| **Money is `REAL`** (float) | `products.cost_price`, `selling_price` | Floating point cannot represent `0.1` exactly. Money must be integer minor units (kobo). |
| ⚠️ **Correction (2026-10-17)** | `products`, `users` | An earlier note claimed *"there is no unique index on any table"*. **That was wrong.** `products_sku_unique` (sku) and `users_email_unique` (email) both exist, from migration `0000`. SKU **is** unique at the DB level. |
| **No `tenant_id` anywhere** | schema has none | Single-tenant only. See B1. |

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

---

## B0 — Production build gate *(do this first)*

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

## B1 — Multi-tenancy foundation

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

## B2 — Fix money and stock precision ⚠️ high risk  ✅ **DONE 2026-07-17**

✅ **Complete.** Money is integer kobo, quantity is integer milli-units, percentage
is basis points. Migrations `0005` (exact units) and `0006` (backfill opening
balances) are both applied. `3.5 yards` stores exactly. The ledger now explains
every balance. See `Debug/backend.md` 016.

**Why:** raw materials are sold in halves. `3.5 yards` currently cannot be stored.

- [ ] Decide storage for quantity:
      - **Option A (recommended):** store quantity in **thousandths** — `3.5 yards` → `3500`.
        Integer column, exact arithmetic, display divides by 1000.
      - Option B: keep `REAL`. Simple, but float drift on every sum.
- [ ] Decide storage for money: **integer minor units.** `₦5,000.50` → `500050` kobo.
- [ ] Write `migrations/0003_*.sql` — **additive columns only**
      - add new columns (`stock_quantity_milli`, `cost_price_minor`, …)
      - backfill from the existing `REAL` columns
      - keep old columns until verified, then drop in a later migration
- [ ] Update every read/write: dashboard stats, stock movements, product forms
- [ ] Update the unit picker to accept decimals (yards, metres)
- [ ] Regression test: buy 2.5 yards, use 1.25, confirm 1.25 remains

⚠️ **Never edit `0000_*`, `0001_*` or `0002_*`** — they are already applied.

**Done when:** `3.5 − 1.25 = 2.25` exactly, and money totals have no drift.

---

## B3 — R2 storage + real media upload  *(drag-and-drop DONE, D1-backed)*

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

## B4 — Sales tables

**Goal:** orders, customers, payments. Unlocks the 6 dead routes.

Migration `migrations/0004_sales.sql` — **additive**, 8 new tables:

- [ ] `customers` — name, phone, email, address, `notes`, timestamps
      ⚠️ **PII VISIBILITY IS BUILT INTO THE SCHEMA, NOT ADDED LATER.**
      Decided 2026-10-17: staff (`member`) sees the customer's **name and order
      history** (order count, total spent, last order) but **NOT** phone, email or
      address. The owner (`admin`) sees everything.
      Implement as a **projected response** — for a `member` caller the endpoint
      returns the name and order fields and omits the contact fields **entirely**
      (absent, not null, not blank). A blank value is indistinguishable from
      "we have no phone number" and leaks that it was redacted.
      Manifest invariant: `INV-X-009`.
- [ ] `addresses` — customer, line1, city, state, country, is_default
- [ ] `orders` — `order_number`, customer, status, subtotal/discount/tax/total
      **all money as integer minor units** (per B2)
- [ ] `order_items` — order, product, variant, `quantity` (per B2), unit price snapshot
      ⚠️ snapshot the price — never read live price for a historic order
- [ ] `payments` — order, provider (`paystack`), reference, amount, status, paid_at
- [ ] `returns` — order, item, reason, qty, restocked flag
- [ ] `discounts` / `coupons` — code, type (percent/fixed), value, limits, expiry

Plus:
- [ ] API: CRUD for customers, addresses, orders
- [ ] Stock effect: placing an order writes to `stock_movements` (`Purpose: Sale`)
- [ ] Order status transitions: draft → confirmed → paid → fulfilled → closed
- [ ] Dashboard revenue queries read from `orders`, not live prices
- [x] Frontend F1: `/inventory`, `/orders`, `/customers`, `/analytics` built (2026-10-14)
      ⚠️ `/returns` and `/purchases` were **removed by client decision** — do not build them.
      `/analytics` is one page with Sales / Orders / Inventory tabs, not three routes.

**Done when:** an order reduces stock and shows up in the dashboard.

---

## B5 — Paystack payments

- [ ] Create Paystack account, get `secret key` + `public key`
- [ ] Store as server secrets — **never** in `public` runtime config
- [ ] `POST /api/payments/initialize` → returns authorization URL
- [ ] Verify webhook signature on `POST /api/payments/webhook`
      ⚠️ **webhook must be idempotent** — Paystack retries; double-crediting stock is a real risk
- [ ] Record `payments` row, flip order to `paid`, write the stock movement
- [ ] Frontend: pay button on the order screen

**Done when:** a payment flips an order to paid and reduces stock exactly once.

---

## B6 — Purchases & supplier invoices

- [ ] `purchases` + `purchase_items` tables
- [ ] Receiving a purchase writes `stock_movements` (`Purpose: Stock In`)
- [ ] Updates `supplier_prices` and writes `supplier_price_history`
- [ ] Frontend `/purchases` route
- [ ] A purchase must **increase** stock; an order must **decrease** it

---

## B7 — Deploy to Cloudflare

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
| 3 | D1 database ID | `npx wrangler d1 create <name>` | B7 |
| 4 | R2 bucket name | `npx wrangler r2 bucket create stockflow-files` | B3 |
| 5 | R2 access keys | Dashboard → R2 → Manage → API Tokens | B3 |
| 6 | KV namespace ID | `npx wrangler kv namespace create stockflow_kv` | B7 |
| 7 | Paystack secret + public key | paystack.com dashboard | B5 |
| 8 | Strong session password | generate yourself | B7 |

⚠️ **R2 access keys are the only genuinely new secret.** R2 also needs a paid plan
(usage-based) — free tier exists but requires enabling it. The rest are free.

**Never commit any of these.** They go in `.env` locally and
`wrangler pages secret put` in production.

---

# PART 5 — Definition of done

Backend is complete when:

- [ ] `npm run build` passes
- [ ] Provisioning creates a second client with no shared data
- [ ] `3.5 yards` stores and calculates exactly
- [ ] Money totals have zero float drift
- [ ] A client drags a photo onto a product and it appears
- [ ] Trash → restore works, and purge removes the real R2 object
- [ ] An order reduces stock exactly once, even with webhook retries
- [ ] App runs on Cloudflare Pages with remote D1 + R2 + KV
- [ ] All 8 previously-dead routes work
- [ ] No secret is in the repository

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