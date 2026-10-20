# Stockflow Storefront Architecture — v2 (Definitive)

**Status:** DECIDED. This is the document a builder works from.
**Created:** 2026-10-07
**Supersedes:** `stockflow-storefront-architecture.md` and `Specs/backend/storefront-architecture.md`
**Companion:** `database.md` (platform + tenancy), `Specs/backend/web-to-inventory-sync.md` (API contract)

> ⚠️ **Build only from this document.** Two earlier files exist and contain superseded
> designs. Section 18 lists every conflict so you can recognise them.

---

## 1. What We Are Building

A customer-facing online clothing store that:

- Shows products, photos and video
- Takes payment via Paystack
- Sends every paid order into Stockflow for recording
- Emails the customer a confirmation

**Stockflow is a multi-tenant inventory SaaS sold to ~500 client businesses.** Every
client runs the same codebase against their own database. Nothing is forked, nothing is
customised per client.

### 1.1 The single rule

```
Stockflow is the only source of truth for products, stock, customers and orders.
The storefront holds none of them.
```

If a value exists in both systems, it is a bug. This rule drives every decision below.

---

## 2. Systems and Ownership

| System | Runs on | Owns |
|---|---|---|
| **Stockflow** | Cloudflare Workers + **one D1 database per client** | Products, media metadata (URLs), stock ledger, orders, customers, staff users, API keys |
| **Storefront** | Next.js App Router | UI, animations, cart (browser), checkout route, webhook route, emails. **No database.** |
| **Cloudflare R2** | Object storage | The actual image and video **bytes** |
| **Cloudflare Stream** | Video | Transcoding + adaptive HLS playback |
| **Cloudflare Images** | Image transforms | Resizing, WebP/AVIF conversion |
| **Paystack** | Third party | Payment processing. **Durable payment record.** |
| **Resend** | Third party | Transactional email |

---

## 3. Multi-Tenancy — One Database Per Client

⚠️ **There is no `tenant_id` anywhere.** Do not add one.

```
Client A  →  Stockflow instance A  →  D1 database aa11
Client B  →  Stockflow instance B  →  D1 database bb22
Client C  →  Stockflow instance C  →  D1 database cc33
                        ▲
                  same build, every time
```

**Why database-per-client over a shared database with `tenant_id`:**

| | Database per client | One DB + tenant_id |
|---|---|---|
| Isolation | Perfect. No query spans two clients | Application-enforced only |
| Blast radius of a bug | One client | **Every client** |
| Leaked API key | Exposes one client | Exposes all clients |
| Migrations | Per database | Once |
| Cost | Slightly higher | Cheaper |

⚠️ A missing `WHERE tenant_id = ?` on a shared database leaks customer names, addresses
and phone numbers between businesses. That is not a bug you catch in testing.

---

## 4. Platform Facts You Cannot Assume

⚠️ **Stockflow is SQLite. Not Postgres.** Verified against the live database.

| Fact | Reality |
|---|---|
| Engine | **SQLite 3.45.1** via Cloudflare D1 |
| Row types | `TEXT`, `INTEGER`, `REAL`. **No `uuid`, `timestamptz`, `bigint`, `enum`** |
| Primary keys | **Prefixed text** — `prod_…`, `mov_…`, `usr_…` |
| Timestamps | **`INTEGER`, unix SECONDS.** Not milliseconds |
| Enums | `TEXT` with app-level validation |
| Money (existing) | `REAL`. ⚠️ New money columns must be **integer minor units** |
| Stock quantity | **`INTEGER`.** ⚠️ Cannot store 3.5 yards — see §16.4 |

### 4.1 Live table shapes

```sql
products
  id TEXT PK · sku · barcode · name · description · category_id
  cost_price REAL · selling_price REAL · margin_percent REAL · tax_id
  stock_quantity INTEGER · stock_min INTEGER · stock_max INTEGER
  unit TEXT · product_type TEXT DEFAULT 'finished_good'
  supplier_id TEXT · is_active INTEGER · options TEXT(json)
  created_at INTEGER · updated_at INTEGER

stock_movements                    -- THE LEDGER. Sole source of stock truth
  id TEXT PK · product_id TEXT · variant_id TEXT
  type TEXT  ('in'|'out'|'adjustment')   -- quantity is NEGATIVE for out
  quantity INTEGER · stock_before INTEGER · stock_after INTEGER
  unit_cost REAL · reference TEXT · reason TEXT · supplier_id TEXT
  created_at INTEGER
```

⚠️ **`stock_movements` is append-only and authoritative.** Never maintain a parallel
counter. Every stock change — website sale, WhatsApp sale, manual adjustment, return —
writes one row. This is why idempotency matters so much.

### 4.2 Does not exist yet

⚠️ **`orders`, `order_items`, `customers` are MISSING.** 13 tables exist; none of these are
among them. They are step 1 of the build order.

---

## 5. Products On The Website

| Product type | Appears on storefront? |
|---|---|
| `finished_good` — sellable garment | ✅ **Yes** |
| `raw_material` — lining, ashoke, zipper | ❌ **No** |

**Rule:** `GET /api/public/products` filters to `product_type = 'finished_good'`.

**Why:** nobody buys a metre of lining online, and the internal API returns cost prices.
Serving raw materials would leak margins to anyone who opens devtools.

### 5.1 Public catalogue response

```json
{
  "sku": "AD-2201",
  "name": "Ankara Wrap Maxi Dress",
  "description": "…",
  "sellingPrice": 45000,
  "currency": "NGN",
  "stockQuantity": 16,
  "inStock": true,
  "categoryName": "Finished Goods",
  "imageUrl": "https://…/ankara-1.jpg",
  "media": [
    { "kind": "image", "url": "https://…/ankara-1.jpg", "position": 0 },
    { "kind": "image", "url": "https://…/ankara-2.jpg", "position": 1 },
    { "kind": "video", "url": "https://customer-x.cloudflarestream.com/…/manifest/video.m3u8", "position": 2 }
  ]
}
```

⚠️ **Add fields, never rename or remove.** This contract is public. A rename breaks every
client at once.

---

## 6. Media Model

### 6.1 Two kinds, kept strictly separate

| Kind | `visibility` | Audience | Bucket |
|---|---|---|---|
| Storefront media | `public` | Customers | Public R2 bucket |
| Internal reference | `private` | Staff only | Private R2 bucket or prefix |

⚠️ **Private media must never appear in any public API response.** Fabric and label photos
are for staff recognition, not the public.

### 6.2 Schema

Use a child table. Do not start with a single `imageUrl` column — a gallery needs a table.

```sql
product_media
  id           TEXT PK              -- e.g. media_xxxx
  product_id   TEXT FK → products.id, indexed
  sku          TEXT indexed
  kind         TEXT   'image'|'video'|'internal'
  visibility   TEXT   'public'|'private'
  r2_key       TEXT UNIQUE          -- {clientSlug}/{sku}/{mediaId}.{ext}
  url          TEXT nullable
  content_type TEXT
  size_bytes   INTEGER
  position     INTEGER              -- display order
  status       TEXT   'pending'|'ready'|'deleted'
  created_at   INTEGER
  deleted_at   INTEGER nullable
```

⚠️ Cap at **12 media items per product.** Enforce server-side in the presign endpoint,
not only in the UI. A 40-image payload cripples mobile load on a Nigerian connection.

---

## 7. Core Principle — Bytes Never Pass Through Stockflow

Stockflow runs on Cloudflare Workers, which have **no persistent disk** and strict CPU and
memory limits. Local files vanish on restart.

```
Browser ──bytes──▶ Cloudflare R2        (Stockflow never sees the bytes)
Browser ──metadata──▶ Stockflow         (Stockflow stores URLs only)
```

A URL is ~60 bytes. 12 photos × 500 products is negligible. **Images are served by R2 and
the CDN, never by Stockflow.** Stockflow's load stays flat as media grows.

---

## 8. Upload Flow (staff, inside Stockflow)

Screen: **Products → New/Edit Product**, photo and video panel below the fields.

### 8.1 Images

1. **Presign** — staff browser calls `POST /api/media/presign` with `{ sku, filename, contentType, sizeBytes }`.
2. **Validate** — content type against allowlist (`image/jpeg`, `image/png`, `image/webp`, `image/avif`, `video/mp4`, `video/quicktime`, `video/webm`) and size limits (images 25 MB, video 1 GB). Also enforce the 12-item cap.
3. **Sign** — Stockflow builds `r2_key`, inserts `product_media` with `status = 'pending'`, returns a presigned URL (15-minute expiry, enforced content type and length).
4. **Upload** — browser PUTs **directly to R2**.
5. **Confirm** — browser calls `POST /api/media/confirm`. Stockflow HEADs the object, verifies size, sets `status = 'ready'` and fills `url`.
6. **Cleanup** — cron removes `pending` rows older than 24 h plus their R2 objects.

### 8.2 Video

Same flow, plus:

- **Multipart upload** for files over ~100 MB. Stockflow initiates, presigns each part, browser uploads in parallel. A dropped connection resumes from the last good part.
- After confirm, Stockflow hands the object to **Cloudflare Stream**, stores the playback ID, and exposes the HLS manifest URL. The R2 original stays private.
- The row remains `pending` until the playback ID returns. Async by design.

### 8.3 Client rules

- Show per-file progress. Retry per part.
- Compress oversized images before upload (longest edge to 3000 px). Optional.
- ⚠️ **Never block the product save on one failed file.** Products save; media retries.

---

## 9. Media Dashboard (Stockflow sidebar)

**Route:** `/media` · **Sidebar:** Catalog → Media

Staff need visibility into what is uploaded, and the ability to correct it.

### 9.1 Layout

```
Media

[ Upload photos ]  [ Upload video ]

┌──────────────────────────────────────────────────────┐
│ Ankara Wrap Maxi Dress                     8 items    │
│  [img][img][img][video][+]      drag to reorder       │
│  Replace · Set as main · Make internal · Delete      │
├──────────────────────────────────────────────────────┤
│ Lining (White)                          2 items       │
│  [img][img]                       internal only       │
└──────────────────────────────────────────────────────┘
```

### 9.2 Tabs

| Tab | Shows |
|---|---|
| **Storefront** | `visibility = 'public'` |
| **Internal** | `visibility = 'private'` — staff only |

### 9.3 Actions

| Action | Behaviour |
|---|---|
| Replace | ⚠️ **Overwrites at the same position.** Re-photographing a product must not leave old shots mixed in |
| Reorder | Drag to change `position` |
| Set as main | Moves to `position = 0`, becomes `imageUrl` |
| Toggle visibility | Public ↔ internal |
| Delete | **Soft delete.** `deleted_at` set, row hidden, R2 object purged by cron after 7 days |

⚠️ Soft delete only. Accidental deletes must be recoverable.

⚠️ The two-tab split is a safety boundary, not a preference. One wrong query leaks internal
photos publicly.

---

## 10. Checkout And Payment Flow

Storefront has **no database**. Paystack and Stockflow hold the durable records.

1. **Cart (client)** — Zustand, persisted to `localStorage`. Holds **SKU and quantity only**. ⚠️ Never trust prices from the browser.
2. **Checkout route (server)**
   - Re-fetch every SKU from Stockflow. Recalculate all totals server-side.
   - Verify stock is sufficient.
   - Call Paystack `POST /transaction/initialize` with a unique `reference` (e.g. `ord_9f2c…`), **amount in kobo as an integer**, customer email, and `metadata` containing **SKUs and quantities only** (Paystack metadata is size-limited).
   - Return `authorization_url`. Browser redirects.
3. **Paystack hosted page** — customer pays.
4. **Success page** — `GET /transaction/verify/:reference` on the server, shown for **display only**. ⚠️ It is not the fulfilment trigger.
5. **Webhook `POST /api/webhooks/paystack`** — the only fulfilment trigger:
   - Verify **HMAC SHA512** of the raw body against `x-paystack-signature`. Reject invalid.
   - Handle only `charge.success`. Ignore everything else with a `200`.
   - Rebuild the order from metadata plus a fresh Stockflow fetch.
   - POST to Stockflow with the Paystack reference as **idempotency key**. Duplicates return success without creating a second order.
   - If Stockflow fails, return **non-200** so Paystack retries.
   - On success, send the confirmation email.
6. **Email is not on the critical path.** If Resend fails, log and retry from a queue. ⚠️ **The order is still recorded.**

### 10.1 Order payload

```json
{
  "idempotencyKey": "ord_9f2c…",
  "paymentReference": "ord_9f2c…",
  "channel": "storefront",
  "paymentProvider": "paystack",
  "amountPaid": 45000,
  "currency": "NGN",
  "customer": { "name": "…", "email": "…", "phone": "…", "address": "…" },
  "items": [{ "sku": "AD-2201", "quantity": 1, "unitPrice": 45000 }]
}
```

⚠️ **Stockflow decides stock decrement and order status.** The storefront never writes
stock, never marks orders, never touches the ledger.

---

## 11. Unknown SKU Handling

If the website sends a SKU that does not exist in Stockflow:

```
⚠️ Save the order as status = 'unmatched'
⚠️ DO NOT touch stock
⚠️ Surface it on a reconciliation screen for staff
```

⚠️ **Never guess.** A website typo must not silently decrement the wrong product.

---

## 12. Reliability And Failure Handling

| Hazard | Handling |
|---|---|
| Stockflow down during checkout | Fail fast with a clear message. ⚠️ Do not take payment if the catalogue cannot be verified |
| Stockflow down when webhook fires | Return non-200. Paystack retries with backoff |
| Duplicate webhook | Stockflow dedupes on `paymentReference`. Storefront returns 200 fast for already-processed events |
| Webhook never delivered | Reconcile job lists recent successful Paystack transactions and checks each exists in Stockflow. ⚠️ **Paystack is the durable payment record** |
| Customer pays then closes the browser | Webhook handles fulfilment. The success page is irrelevant |
| Stock sells out between cart and payment | Re-check at initialize. Small race remains. Stockflow rejects the oversell, trigger a Paystack refund, notify the customer |
| **Client data isolation** | **One database per client.** No query spans two clients |
| Leaked API key | Rotatable, last-used tracked, bound to one client only. Storefront key: read catalogue + create orders, never edit products |
| R2 / Stream outage | Accept as external dependency. Cached catalogue keeps browsing alive |
| Stockflow DB loss | Backups with **tested restores**. ⚠️ The single most important backup |
| Accidental delete | Soft delete. R2 purge is a delayed job (7 days) |
| Orphaned R2 objects | Reconcile job compares R2 keys against `product_media` |

---

## 13. Storefront Stack (final)

```bash
npx create-next-app@latest my-store --ts --tailwind --app --eslint --src-dir --use-npm
cd my-store
npx shadcn@latest init

npm i zod react-hook-form @hookform/resolvers zustand
npm i gsap @gsap/react lenis motion
npm i resend

npm run dev
```

| Package | Purpose |
|---|---|
| `zod` + `react-hook-form` + `@hookform/resolvers` | Checkout validation |
| `zustand` | Cart state, persisted to `localStorage` |
| `gsap` + `@gsap/react` | Landing page scroll animation. ⚠️ ScrollTrigger is free; "Club" plugins are paid |
| `lenis` | Smooth scroll, paired with GSAP |
| `motion` | Product popup and page transitions in the shop |
| `resend` | Transactional email |

**Not installed, deliberately:**

| Package | Why not |
|---|---|
| `pg` | Would run Postgres beside Stockflow's D1. Two engines, two backups |
| `drizzle-orm` / `drizzle-kit` | The storefront has no database |
| `better-auth` | Customer identity belongs in Stockflow |
| `@react-email/components` | Plain HTML email templates are simpler to debug |

**Paystack:** no SDK needed. Use `fetch` against the REST API.

### 13.1 Environment variables

```
# Server-only. NEVER prefix with NEXT_PUBLIC_.
STOCKFLOW_API_URL=
STOCKFLOW_API_KEY=
PAYSTACK_SECRET_KEY=
RESEND_API_KEY=

# Safe for the browser.
NEXT_PUBLIC_SITE_URL=
NEXT_PUBLIC_MEDIA_BASE_URL=       # optional custom R2 domain
```

⚠️ `NEXT_PUBLIC_` values are in the JavaScript bundle, visible in devtools to every
visitor. A leaked Stockflow or Paystack key would be exposed on every page.

---

## 14. Costs

| Service | Free tier | Beyond |
|---|---|---|
| Cloudflare Workers | 100k req/day | Pay-as-you-go |
| Cloudflare D1 | 5M rows read/day, 100k written/day | Pay-as-you-go |
| Cloudflare R2 | 10 GB, 1M uploads, 10M downloads | ~$0.015/GB/mo |
| Cloudflare Pages | 500 builds/month | — |
| **Paystack** | — | ⚠️ **1.5% + ₦100 per transaction** |
| Resend | 3,000 emails/month | $20/mo for 50,000 |
| Cloudflare Stream / Images | Small allowances | Per-unit |
| All npm packages | Free | — |

⚠️ **Paystack is the main ongoing cost**, and it scales with revenue.

⚠️ **Do not deploy the storefront to Vercel's free Hobby plan.** It is not licensed for
commercial use. Deploy to **Cloudflare Pages** instead — same account as everything else,
one bill, no licensing question.

⚠️ **Verify current pricing before budgeting.** These tiers change.

---

## 15. Build Order

⚠️ **The rule: Stockflow must be able to receive an order before the storefront can take a
payment.** Never build a payment path ahead of its destination.

### Phase A — Stockflow (blocks everything)

| # | Work | Why it blocks |
|---|---|---|
| 1 | `orders`, `order_items`, `customers` tables + migrations | ⚠️ **Do not exist.** Nothing works without them |
| 2 | `product_media` table + migration | Media has nowhere to live |
| 3 | Presigned image upload + confirm endpoint | Photos |
| 4 | **Order ingestion with idempotency on `paymentReference`** | ⚠️ Checkout cannot ship before this |
| 5 | `GET /api/public/products` with `media` array | Storefront has nothing to render |
| 6 | Multipart video upload + Stream ingestion | Video is later |
| 7 | `/media` dashboard page | §9 |

### Phase B — Storefront (safe from step 5 onward)

| # | Work | Depends on |
|---|---|---|
| 8 | Scaffold, shadcn, stack | — |
| 9 | Landing page (GSAP + Lenis) | — |
| 10 | Shop + product pages + animations | 5 |
| 11 | Cart (Zustand) | 10 |
| 12 | Checkout + Paystack initialize | 5, **and 4** |
| 13 | Webhook + Stockflow order POST + Resend | 12, 4 |

### Phase C — Hardening

| # | Work |
|---|---|
| 14 | Cron: pending-media cleanup, orphan reconcile, soft-delete purge, Paystack reconcile |
| 15 | Scoped API keys (`catalogue:read`, `orders:create`, `media:write`) |
| 16 | Failure testing: Stockflow down, webhook retries, duplicates, oversized uploads, dropped connections |

⚠️ **Steps 8–11 can start immediately** and are not blocked. Build the UI against a mocked
catalogue response and wire it to the real endpoint at step 10.

---

## 16. Known Problems To Resolve

⚠️ Carried forward deliberately. Each will cause real damage if ignored.

### 16.1 Fractional stock — **blocks material tracking**

```
products.stock_quantity    INTEGER
stock_movements.quantity   INTEGER
```

⚠️ `3.5 yards` **cannot be stored.** Both columns must change together. Fixing only the
first leaves the ledger unable to record a fractional movement, breaking the single-ledger
rule in §4.1.

### 16.2 Migrations are written to a folder the server never reads

⚠️ Two folders exist. `npm run db:generate` writes to `migrations/`; the running server
reads `server/database/migrations/`. A migration in only the first place is **never
applied** — and the server will still log "migrations up to date".

### 16.3 Foreign keys are not enforced

SQLite disables FK enforcement by default. Declared constraints exist but are not
enforced on delete, so orphans are possible.

### 16.4 Money is `REAL` on `products`

Tolerable for estimates, wrong for a payment ledger. New money columns must use integer
minor units.

---

## 17. What Is Already Decided — Do Not Reopen

| Question | Decision |
|---|---|
| Storefront database | **None** |
| Media managed in | **Stockflow**, not the storefront |
| Image files live in | **Cloudflare R2** |
| Multi-tenancy | **One database per client** |
| Websites | **One per client** |
| Raw materials on the site | **No** |
| Orders reach Stockflow via | **Direct POST**, never polling |
| Payment | **Storefront → Paystack.** Stockflow never touches card data |
| Prices | **One per product.** No `product_prices` table |
| Deposits / part payment | **Not used** |
| WhatsApp orders | **Manual entry** by staff |
| Product name | Always **Stockflow**. Client name is `settings.businessName` |

---

## 18. Superseded Documents — Recognise, Do Not Build From

⚠️ These exist in the repo and contain **different** designs.

| File | Conflict |
|---|---|
| `stockflow-storefront-architecture.md` | §5 uses `uuid`/`timestamptz`/`tenant_id`, which do not exist. §13 build order ships checkout before order ingestion |
| `Specs/backend/storefront-architecture.md` | §9/§10/§12 describe a storefront media dashboard and a storefront database. Both rejected |

**This document is correct. Build from it.**

---

## 19. Definition Of Done

**Stockflow**
- [ ] `orders`, `order_items`, `customers` tables exist
- [ ] Unique index on order idempotency key
- [ ] `product_media` exists with `visibility` and `position`
- [ ] Presigned upload validates type, size, and the 12-item cap
- [ ] `GET /api/public/products` returns finished goods only, with `imageUrl` and `media`
- [ ] Order ingestion is idempotent on the payment reference
- [ ] `/media` dashboard lists, reorders, replaces and soft-deletes
- [ ] No `0000_*` migration edited; `git status migrations/` clean of old files

**Storefront**
- [ ] Scaffold matches §13 exactly — no `pg`, no ORM, no auth library
- [ ] No database anywhere in the storefront
- [ ] All four secret env vars are server-only
- [ ] Product pages render live Stockflow data with media
- [ ] Cart persists, holds SKU and quantity only
- [ ] Totals recalculated server-side at checkout
- [ ] Webhook verifies HMAC before any fulfilment
- [ ] Duplicate webhook creates no second order
- [ ] Resend failure does not block order recording

**Both**
- [ ] Client A cannot read Client B's data — proven by test
- [ ] Same build serves every client, zero per-client code changes