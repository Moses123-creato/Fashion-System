# Stockflow + Storefront Architecture (Agent Reference)

Status: decided. Use this document as the source of truth for design and implementation.

---

## 1. Goal

A customer-facing online clothing store that:
- Displays products, photos, and videos.
- Takes payment through Paystack.
- Sends each paid order into Stockflow for recording.
- Sends an order receipt and confirmation email.

Staff manage product data and media in Stockflow. Stockflow is multi-tenant and serves up to ~500 client businesses.

---

## 2. Systems and ownership

| System | Runs on | Owns |
|---|---|---|
| **Stockflow** | Cloudflare Workers + one D1 database **per client** | Products (name, description, price, currency, stock, SKU, category, type), product media metadata (URLs), orders, API keys |
| **Storefront** | Next.js (App Router) | UI, animations, cart (client state), checkout route, webhook route, email sending. No product database. |
| **Cloudflare R2** | Cloudflare object storage | The actual image and video bytes (public and private buckets) |
| **Cloudflare Stream** | Cloudflare | Video transcoding and adaptive streaming for customer-facing video |
| **Cloudflare Images** (or image resizing) | Cloudflare | On-the-fly resizing and format conversion for customer-facing images (optional, recommended) |
| **Paystack** | Third party | Payment processing, transaction record (durable source of payment truth) |
| **Resend** | Third party | Transactional email (receipt, confirmation) |

**Rule:** Stockflow is the only source of truth for products. The storefront never creates or stores products.

---

## 3. Why one system (Setup 1), not a per-client storefront dashboard (Setup 2)

Setup 2 was a separate storefront dashboard that PATCHed image URLs into Stockflow. It was rejected because:

- **Deployment multiplication:** each client would need its own dashboard, DB, R2 config, and auth. Roughly 500 things to deploy and debug.
- **Cross-system write credentials:** storefronts would hold keys that can modify a tenant's products. One leak exposes that tenant's catalogue.
- **Two-step workflow:** staff create a product in one place, then switch to another to add photos. Products go live with no image, and staff forget the second step.
- **Split lifecycle:** deleting a product in Stockflow orphans its media in the other system.
- **More failure points:** a dashboard outage blocks photo uploads, and a failed PATCH leaves a product without an image.

**Chosen: Setup 1.** Staff create the product and upload its media in Stockflow, in one screen.

---

## 4. Core principle: bytes never pass through Stockflow

Stockflow runs on Workers, which have no persistent disk, strict CPU and memory limits, and no safe place for large uploads. Local files are lost on restart.

Therefore:

```
Browser ──bytes──▶ Cloudflare R2          (Stockflow never sees the bytes)
Browser ──metadata──▶ Stockflow           (Stockflow stores only URLs and metadata)
```

A URL string is about 60 bytes. Storing 50 photos across 500 products adds negligible load to Stockflow. Images are served by R2 and the CDN, not by Stockflow.

---

## 5. Media model

Two kinds of media. They must stay separate.

| Kind | Audience | Location |
|---|---|---|
| **Internal reference** (staff photos, fabric details, labels) | Staff only | Private R2 bucket or private prefix. Never public. |
| **Storefront media** (customer photos, videos) | Customers | Public R2 bucket, served via CDN / Cloudflare Images / Stream |

### Schema

Use a child table from the start. Do not begin with a single `imageUrl` column.

⚠️ **CORRECTED to match the live schema** — see §16.1. Stockflow is SQLite, so `uuid`,
`timestamptz`, `bigint` and `enum` do not exist. IDs are prefixed text; timestamps are
integer seconds.

```
product_media
  id           text        pk                      e.g. media_xxxx
  product_id   text        fk → products.id, indexed
  sku          text        indexed
  kind         text        'image' | 'video' | 'internal'
  visibility   text        'public' | 'private'
  r2_key       text        unique                 e.g. {clientSlug}/{sku}/{id}.{ext}
  url          text        nullable
  content_type text
  size_bytes   integer
  position     integer     display order
  status       text        'pending' | 'ready' | 'deleted'
  created_at   integer     unix seconds
  deleted_at   integer     nullable
```

⚠️ **No `tenant_id` column.** Multi-tenancy is one database per client (`database.md` §3),
so a row is already inside its client's database. Adding `tenant_id` would be a second,
contradictory isolation mechanism.

### API compatibility

Public product response keeps the primary image as `imageUrl` for existing consumers and adds a `media` array:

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
    { "kind": "video", "url": "https://customer-xxxx.cloudflarestream.com/…/manifest/video.m3u8", "position": 2 }
  ]
}
```

Changing a public API contract later breaks every client, so add fields, do not rename or remove them.

---

## 6. Upload flow (staff, in Stockflow)

Screen: Products → New Product (or Edit). Fields: name, price, category, type, stock, SKU. Below: a photo and video panel with drag-and-drop.

Steps:

1. **Request presigned upload.** Dashboard calls `POST /api/media/presign` on Stockflow with `{ sku, filename, contentType, sizeBytes }`. Stockflow identifies the client from the authenticated staff session — there is no tenant to derive, because the database *is* the client.
2. **Validate on Stockflow.** Check the content type against an allowlist (`image/jpeg`, `image/png`, `image/webp`, `image/avif`, `video/mp4`, `video/quicktime`, `video/webm`). Check the size limit (images e.g. 25 MB, videos 1 GB). Reject everything else.
3. **Sign for R2.** Stockflow creates `r2_key = {clientSlug}/{sku}/{mediaId}.{ext}`, inserts a `product_media` row with `status = 'pending'`, and returns a presigned URL with a short expiry (e.g. 15 minutes) and enforced content type and length.
4. **Browser uploads directly to R2.** Files under about 100 MB use a single PUT. Videos use **S3-compatible multipart upload**: Stockflow initiates the multipart upload, presigns each part, and the browser uploads parts in parallel. A dropped connection resumes from the last good part instead of restarting.
5. **Confirm.** Browser calls `POST /api/media/confirm` with the media ID and part list (for multipart, Stockflow completes it). Stockflow runs a HEAD on the object to confirm it exists and the size matches, then sets `status = 'ready'` and fills `url`.
6. **Video post-processing.** For videos, Stockflow (or a Worker triggered on upload) hands the object to Cloudflare Stream, stores the returned playback ID, and exposes the HLS manifest URL in `media`. The raw R2 original stays private.
7. **Failure cleanup.** A scheduled job removes `pending` rows older than 24 hours and their R2 objects. An R2 lifecycle rule aborts incomplete multipart uploads after 1 day.

Client-side rules:
- Show upload progress per file. Allow retries per part.
- Compress images before upload when they are very large (e.g. resize longest edge to 3000 px). Optional.
- Never block the whole product save on a single failed file. Products can be saved and media retried.

---

## 7. Serving media to customers

- **Images:** request resized variants through Cloudflare Images or image resizing (e.g. 400w for grids, 1200w for detail pages, WebP/AVIF by `Accept` header). Never send 12 MB originals to a phone.
- **Videos:** always through Cloudflare Stream (HLS adaptive streaming). A raw 1 GB file will destroy load times on cinematic pages.
- **Private internal photos:** never linked from public responses. Served only through authenticated Stockflow endpoints if staff need them.

---

## 8. Public catalogue read path (storefront ← Stockflow)

- Endpoint: `GET /api/public/products`.
- ⚠️ **There is no tenant dimension in the URL or the query.** Each client runs their own
  Stockflow instance pointing at their own D1 database, so one endpoint serves everyone
  with no filter. See §16.2.
- Storefront fetches on the server with `next: { revalidate: 60 }` plus stale-if-error behaviour. Customers see the last good catalogue if Stockflow is down.
- Product pages use the same cache and revalidate on a webhook from Stockflow when a product changes (optional, later).
- Stock check at checkout is always re-fetched live. Do not trust cached stock for a payment decision.

---

## 9. Checkout and payment flow

Storefront has no database. Paystack and Stockflow hold the durable records.

1. **Cart (client):** Zustand store, persisted to localStorage. Holds SKU, quantity only. No prices trusted from the browser.
2. **Checkout route (server):**
   - Re-fetch each SKU from Stockflow. Recalculate totals on the server.
   - Verify stock is sufficient.
   - Call Paystack `POST /transaction/initialize` with:
     - a unique `reference` (generated server-side, e.g. `ord_{uuid}`),
     - amount in kobo (integer),
     - customer email,
     - `metadata`: SKUs and quantities only (Paystack metadata is size-limited). Full details are rebuilt from Stockflow later.
   - Return the Paystack `authorization_url`. Browser redirects there.
3. **Paystack hosted payment:** customer pays on Paystack's page.
4. **Success page (`/checkout/success?reference=...`):** calls Paystack `GET /transaction/verify/:reference` on the server and shows a receipt if status is `success`. This is for display only. It is not the source of fulfilment.
5. **Webhook route (`POST /api/webhooks/paystack`):**
   - Verify the signature: HMAC SHA512 of the raw request body using the Paystack secret key, compared with the `x-paystack-signature` header. Reject if invalid.
   - Handle only `charge.success`. Ignore other events with a 200.
   - Build the order from the metadata and a fresh Stockflow product fetch.
   - POST the order to Stockflow with the Paystack `reference` as the idempotency key. Stockflow must treat a duplicate reference as success and not create a second order.
   - If Stockflow fails, return a non-200 so Paystack retries.
   - On Stockflow success, send the confirmation and receipt email via Resend.
6. **Email sending is not in the critical path for correctness.** If Resend fails, log it and retry from a queue or job. The order is still recorded.

### Order payload to Stockflow (example)

```json
{
  "idempotencyKey": "ord_9f2c…",
  "channel": "storefront",
  "paymentReference": "ord_9f2c…",
  "paymentProvider": "paystack",
  "amountPaid": 45000,
  "currency": "NGN",
  "customer": { "name": "…", "email": "…", "phone": "…", "address": "…" },
  "items": [
    { "sku": "AD-2201", "quantity": 1, "unitPrice": 45000 }
  ]
}
```

Stockflow decides stock decrement and order status. The storefront only sends orders, it never reads or writes orders in Stockflow except through the documented endpoints.

---

## 10. Reliability and failure handling

| Hazard | Handling |
|---|---|
| Stockflow down during checkout | Checkout route fails fast with a clear message. Do not take payment if the catalogue cannot be verified. |
| Stockflow down when webhook fires | Webhook returns non-200. Paystack retries with backoff. |
| Duplicate webhook delivery | Stockflow dedupes on `paymentReference`. Storefront also returns 200 quickly for already-processed events. |
| Lost order (edge case: webhook never delivered) | Scheduled reconcile job lists recent successful Paystack transactions and checks each exists in Stockflow. Paystack is the durable payment record. |
| Customer pays, closes browser | Webhook handles fulfilment. Success page is not required. |
| Stock sold out between cart and payment | Re-check stock at initialize. Accept small race risk; handle oversell by Stockflow rejecting the order and triggering a refund via Paystack, with a notice to the customer. |
| Client data isolation | **One database per client.** A bug cannot cross clients because no query spans two databases. ⚠️ API key still verified on every request, never trusted from a body field. |
| Leaked API key | Keys are rotatable and show last-used time. A storefront key can read the public catalogue and create orders — never edit products. ⚠️ Since the key is bound to a single database, a leak exposes **one client only**, not all 500. |
| Storefront deploy breaks | Vercel (or similar) keeps previous deployment available for instant rollback. |
| Stockflow deploy breaks | Staged deploy; keep the public API versioned. |
| R2 / Stream / Workers outage | Managed multi-region services. Accept as external dependency. Cached catalogue keeps browsing working. |
| Data loss in Stockflow DB | Scheduled backups with tested restores. This is the single most important backup. |
| Accidental delete | Soft delete first (`deleted_at`). R2 purge runs as a delayed job (e.g. 7 days) so deletes are recoverable. |
| Orphaned R2 objects | Reconcile job compares R2 keys against `product_media` rows and removes orphans. |

---

## 11. Storefront stack (final)

Install:

```bash
npx create-next-app@latest my-store --ts --tailwind --app --eslint --src-dir --use-npm
cd my-store
npx shadcn@latest init
npm i zod react-hook-form @hookform/resolvers zustand
npm i gsap @gsap/react lenis motion
npm i resend
```

Notes:
- **gsap + @gsap/react:** scroll-triggered and cinematic animation. ScrollTrigger is in the free package.
- **lenis:** smooth scrolling.
- **motion:** page transitions and UI micro-interactions.
- **zustand:** cart state, persisted to localStorage.
- **react-hook-form + zod:** checkout form validation.
- **resend:** transactional email. Add `@react-email/components` if you want React-based email templates.
- **Paystack:** no SDK required. Use `fetch` against the REST API.
- **Stockflow:** called with `fetch` from server code.

Not needed in the storefront: a database, Payload CMS, Clerk, Better Auth, Stripe, or any dashboard framework. Staff media management lives in Stockflow.

Environment variables (`.env.local`, never committed):

```
PAYSTACK_SECRET_KEY=
STOCKFLOW_API_URL=
STOCKFLOW_API_KEY=
RESEND_API_KEY=
NEXT_PUBLIC_SITE_URL=
```

Optional, for media rendering from Stockflow: `NEXT_PUBLIC_MEDIA_BASE_URL` if using a custom domain on R2.

---

## 12. Stockflow stack additions (for the Workers side)

- Presigned URL generation for R2 (S3-compatible API, via the R2 binding or an S3 signing library that works on Workers, e.g. `aws4fetch`).
- Multipart upload coordination (create, sign parts, complete, abort).
- Cloudflare Stream integration (create direct upload or ingest from R2, store playback IDs).
- `product_media` table and migrations.
- Public API: `GET /api/public/products` with `media` array and `imageUrl` retained.
- Order ingestion endpoint with idempotency on `paymentReference`.
- Scheduled jobs (Workers Cron Triggers): pending-media cleanup, orphan reconcile, soft-delete purge, Paystack reconcile.
- Per-tenant API keys with scopes (`catalogue:read`, `orders:create`, `products:write`, `media:write`).

---

## 13. Build order

⚠️ **CORRECTED — see §16.4.** The previous order built storefront checkout *before*
Stockflow could receive an order. That would ship a checkout with nowhere to send orders.

The rule: **Stockflow must be able to receive an order before the storefront can take a
payment.** Never build a payment path ahead of its destination.

Recommended sequence:

### Stockflow — must exist first

| # | Work | Why it blocks |
|---|---|---|
| 1 | `orders`, `order_items`, `customers` tables | ⚠️ **Do not exist yet.** Nothing else can work |
| 2 | `product_media` table + migration | Media has nowhere to live |
| 3 | Presigned single upload to R2 for images, plus confirm endpoint | Photos |
| 4 | **Order ingestion with idempotency on `paymentReference`** | ⚠️ Checkout cannot ship before this |
| 5 | Public catalogue endpoint with `media` array | Storefront has nothing to show |
| 6 | Multipart upload for videos, plus Stream ingestion | Video is a later step |

### Storefront — safe to start at #5 in parallel

| # | Work | Depends on |
|---|---|---|
| 7 | Scaffold, shadcn, stack | — |
| 8 | Landing page (GSAP + Lenis) | — |
| 9 | Catalogue pages (server fetch, cache, stale-if-error) | Stockflow #5 |

### Checkout — only after Stockflow #4

| # | Work | Depends on |
|---|---|---|
| 10 | Cart (Zustand), product pages, animations | #9 |
| 11 | Checkout route + Paystack initialize | #5, #4 |
| 12 | Webhook route + Stockflow order POST + Resend | #11, #4 |

### Hardening

| # | Work |
|---|---|
| 13 | Scheduled jobs: reconcile, pending-media cleanup, orphan purge, soft-delete purge |
| 14 | Per-tenant scoped API keys (`catalogue:read`, `orders:create`, `media:write`) |
| 15 | Load and failure testing: Stockflow down, webhook retries, duplicate events, oversized uploads, dropped connections |

⚠️ **Parallel work is safe** on steps 5–10. The storefront UI can be built long before
payments exist, which is how the two threads overlap.

---

## 14. Decisions log

| Decision | Reason |
|---|---|
| One system (Stockflow) for product data and media | Avoids per-client dashboards, split lifecycle, and cross-system write credentials |
| Direct browser → R2 uploads | Stockflow Workers cannot hold large files or survive restarts |
| Store URLs, not bytes, in Stockflow | Keeps Stockflow load flat as media grows |
| Child `product_media` table, not single `imageUrl` | Supports galleries and video without breaking public API later |
| Cloudflare Stream for video | Raw 1 GB files cannot serve customers well |
| Storefront has no database | Stockflow owns orders and products. Paystack owns payment truth. |
| Paystack webhook is the fulfilment trigger | Browser redirects can be lost or faked. Signed webhooks cannot. |
| Idempotency key = Paystack reference | Retries and duplicates are safe |
| Drop Payload CMS and any dashboard framework | Media management is already in Stockflow. A second admin would duplicate it. |
| Cache catalogue with stale-if-error | Stockflow outages do not blank the storefront |

---

## 15. Open items

- Confirm maximum images per product (drives gallery limit, e.g. 10).
  ⚠️ See §16.6 — recommend capping at 12.
- ~~Confirm Stockflow handles multiple currencies or NGN only.~~
  ✅ **ANSWERED: one price per product.** No `product_prices` table.
- ~~Decide whether tenants have their own storefront domain or share one.~~
  ✅ **ANSWERED: one website per client.** Each site holds its own API key.
- Decide refund policy for oversell cases.
- Confirm Stockflow's existing API auth model before adding scoped keys.

---

## 16. Audit — Findings And Corrections (2026-10-07)

Every section above was checked against the **live database and running code**, not
against assumptions. Eight issues found. Five are corrected inline; the rest are recorded
here as open risks.

### 16.1 ❌ Schema types did not exist — CORRECTED inline in §5

The `product_media` draft used `uuid`, `timestamptz`, `bigint` and `enum`.

**Stockflow is SQLite. None of those types exist.** Verified against the live database:

```
products.id            TEXT          e.g. prod_07f976cd-e9ca-4dfc-acd7-87d0780890cb
products.created_at    INTEGER       1791610645  ← unix SECONDS, not milliseconds
products.stock_quantity INTEGER
products.cost_price    REAL
```

`§5` has been rewritten to use prefixed text ids, integer seconds, and text enums —
matching every other table in the codebase.

⚠️ **Consequence:** any code written against the original `uuid`/`timestamptz` draft would
fail at runtime. Fixed before it cost anything.

### 16.2 ❌ `tenant_id` contradicted the tenancy decision — CORRECTED inline

The draft had `tenant_id` on `product_media` and "tenantId derived from API key" in three
places.

**Multi-tenancy was decided as one database per client** (`database.md` §3). There is no
tenant dimension to store. A `tenant_id` column would be a second, contradictory isolation
mechanism that could silently disagree with the database boundary.

⚠️ **Bonus benefit:** because each client is a separate database, a leaked API key exposes
**one client**, not all of them. That is stronger than row-level scoping.

### 16.3 ⚠️ Public read path implied a tenant filter — CORRECTED inline

§8 said "tenant-scoped by API key or public tenant slug, depending on design". The design
is now settled: **one instance, one database, no filter.**

### 16.4 ❌ Build order shipped checkout before its destination — CORRECTED inline

The original order was:

```
 7. Storefront: checkout route and Paystack initialize
 ...
 9. Stockflow: order ingestion with idempotency
```

⚠️ **The storefront would have taken money before Stockflow could record the order.**
Payments would land at Paystack and go nowhere. `§13` is reordered so Stockflow order
ingestion is step 4 — before any checkout work begins.

### 16.5 ❌ `orders` and `customers` tables were missing from the build order entirely

The original §13 started at "product CRUD". It never mentioned creating the order tables.

⚠️ **They do not exist.** Verified: 13 tables, no `orders`, no `customers`, no `order_items`.
They are now step 1.

### 16.6 ⚠️ Open — maximum images per product

Still undecided. Recommend **capping at 12**.

Rationale: enough for a full gallery, small enough that the public payload stays light. A
40-photo payload on a listing page hurts mobile load times on a Nigerian connection, which
is the audience.

Enforce at upload time, not in the UI only — a hard limit in the presign endpoint.

### 16.7 ⚠️ Open — fractional stock, unresolved

⚠️ **Not mentioned anywhere in this document, and it will break real usage.**

```
products.stock_quantity   INTEGER
```

`3.5 yards of lining` **cannot be stored.** This affects material tracking specifically —
garments are counted in whole pieces, but materials are measured.

Options:

| Option | Trade-off |
|---|---|
| Fractional integers | Staff must think in halves — poor UX |
| Add a decimal quantity column | ⚠️ `stock_movements.quantity` is also INTEGER |
| Store in smallest unit (inches, cm) | Accurate, but staff convert mentally |

⚠️ **Both** `products.stock_quantity` **and** `stock_movements.quantity` are integers.
Changing only the first leaves the ledger unable to record a fractional movement, which
breaks the single-ledger rule in `database.md` §5.

**Must be resolved before real material stock is entered.**

### 16.8 ⚠️ Conflict — this file versus `Specs/backend/storefront-architecture.md`

⚠️ **Two specs currently disagree.** They must not both survive.

| Topic | `Specs/backend/storefront-architecture.md` | This file |
|---|---|---|
| Where images are managed | Storefront has its own media dashboard | **All media managed in Stockflow** |
| Image storage | Storefront repo | **Cloudflare R2** |
| Media schema | Single `imageUrl` field | **`product_media` child table** |
| Storefront database | Holds media | **No database at all** |

⚠️ **This file is the better design and its §3 explains why** — a per-client dashboard
would multiply deployments and hold cross-system write credentials. The earlier spec
predates that reasoning.

**Action:** `Specs/backend/storefront-architecture.md` §9, §10 and §12 are superseded and
should be treated as historical. Do not build from them.

### 16.9 Verified correct — no change needed

| Section | Checked | Result |
|---|---|---|
| §4 bytes never pass through Stockflow | Workers have no disk | ✅ Correct |
| §5 add fields, never rename public API | Breaking change risk | ✅ Correct |
| §6 content-type allowlist, presign expiry | Upload abuse | ✅ Correct |
| §6 multipart resume | Large video uploads | ✅ Correct |
| §6 never block product save on failed media | Partial failure | ✅ Correct |
| §9 HMAC SHA512 signature verification | Forged payments | ✅ Correct |
| §9 amount in kobo as integer | Float money | ✅ Correct |
| §9 metadata limited to SKUs | Paystack metadata cap | ✅ Correct |
| §9 success page is display only | Not fulfilment truth | ✅ Correct |
| §9 email outside the critical path | Resend outage | ✅ Correct |
| §10 idempotency on payment reference | Duplicate webhooks | ✅ Correct |
| §10 reconcile job from Paystack | Lost webhook | ✅ Correct |
| §11 no SDK for Paystack | `fetch` is sufficient | ✅ Correct |

---

## 17. Safe To Start Building The Storefront

✅ **Steps 7–10 of §13 are unblocked and safe today:**

- Scaffold and stack
- Landing page with GSAP + Lenis
- Shop, product pages, animations
- Cart in Zustand

⚠️ They need **one** thing from Stockflow: the catalogue endpoint with the `media` array.
Until it exists, the storefront can be built against a mocked response and wired later.

**Do not build** checkout, Paystack, webhook or email until Stockflow step 4 exists.

### 17.1 Environment variables — final

```
# Server-only. NEVER prefix with NEXT_PUBLIC_.
STOCKFLOW_API_URL=
STOCKFLOW_API_KEY=
PAYSTACK_SECRET_KEY=
RESEND_API_KEY=

# Safe to expose to the browser.
NEXT_PUBLIC_SITE_URL=
NEXT_PUBLIC_MEDIA_BASE_URL=      # optional, custom R2 domain
```

⚠️ A `NEXT_PUBLIC_` key is shipped to every visitor in the JavaScript bundle. A leaked
Stockflow or Paystack key would be visible in browser devtools on every page.
