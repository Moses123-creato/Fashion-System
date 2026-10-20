# Storefront Architecture — Next.js Website & Stockflow Connection

**Date:** 2026-10-07
**Status:** DECIDED — §9, §10, §12 SUPERSEDED (see banner below)
**Companion spec:** `web-to-inventory-sync.md` (the API contract)
**Superseded by:** `stockflow-storefront-architecture.md` (media model)

---

## 0. Decisions (locked 2026-10-07)

| # | Question | Decision | Rationale |
|---|----------|----------|-----------|
| 1 | Where does the website live? | **Separate GitHub repo** | Stockflow is sold to many clients; the storefront belongs to one business |
| 2 | How many websites? | **One per client** | Each site holds its own API key. No domain-to-tenant lookup needed |
| 3 | Does the storefront have its own database? | **No** | Stockflow already owns customers, orders and stock. Copying any of it creates two sources of truth |
| 4 | How does an order reach Stockflow? | **Storefront POSTs directly** (`POST /api/public/orders`) | One path. A sale cannot exist on the site but not in the inventory |
| 5 | Who takes the payment? | **The storefront, via Paystack** | Stockflow never touches card data. Keeps PCI scope out of the inventory |
| 6 | Worldwide selling | **Local prices per currency** | She controls margin per market. Avoids live FX drift |

---

> ⚠️ **SUPERSEDED IN PART — 2026-10-07**
> Sections 9 (Product Images), 10 (Storefront Owns Its Own Content) and 12
> (Definition of Done) are **superseded** by `stockflow-storefront-architecture.md`.
>
> Media is now managed **entirely in Stockflow**. The storefront has **no media
> dashboard and no database**. Image files live in **Cloudflare R2**; Stockflow stores
> URLs in a `product_media` child table.
>
> Reason: a per-client storefront dashboard would multiply deployments and hold
> cross-system write credentials. See `stockflow-storefront-architecture.md` §3.
>
> **Do not build from this file's §9, §10 or §12.**

## 1. Two Repositories

```
Fashion-System/          ← Stockflow. SOLD to every client.
  app/  server/  ...        One product, many tenants, one codebase.

Fashion-Storefront/      ← Her website. SOLD to nobody.
  src/ ...                 One business, one codebase.
```

They communicate **only over HTTP**. This means:

- Stockflow can be updated for every client without touching any website
- A website can be redesigned without a database migration
- Either side can be rebuilt without the other

⚠️ **Never merge them.** The moment a storefront lives in the Stockflow repo, every
Stockflow update becomes a change to a client's website.

---

## 2. Tenant Resolution — One Site Per Client

Each site's API key identifies the client. No subdomain routing needed.

```
client-a.com  ──key A──┐
client-b.com  ──key B──┼──▶  one Stockflow API
client-c.com  ──key C──┘
```

The key is bound to a tenant row server-side. The request arrives, the key answers
"which client", and the response is scoped to that tenant.

⚠️ If websites are ever shared across clients, this changes to domain-to-tenant
resolution. That was avoided deliberately — it is the main reason one-site-per-client is
the better starting position.

### 2.1 Where the key lives

- **Server-side only.** Never `NEXT_PUBLIC_*` — Next.js exposes that prefix to the
  browser, which would leak the key to every visitor.
- Read from `process.env.STOCKFLOW_API_KEY`.
- The key is configured by the client in her Stockflow settings page. She could point a
  different storefront at her account without a developer.

---

## 3. Storefront Stack — What to Install

### 3.1 Approved

```bash
npx create-next-app@latest my-store --ts --tailwind --app --eslint --src-dir --use-npm
cd my-store
npx shadcn@latest init
npm i zod
npm run dev
```

| Package | Why |
|---|---|
| `create-next-app` | App Router + TypeScript + Tailwind. Correct foundation |
| `shadcn` | Components are copied into the repo, not added as a dependency. No lock-in |
| `zod` | Validates the checkout payload before it leaves the site |

### 3.2 Not installed at launch

| Package | Verdict | Reason |
|---|---|---|
| `drizzle-orm` | ⏸ Only if the site stores its own content | No site data at launch |
| `pg` | ❌ Drop | The site would run Postgres while Stockflow runs **D1 (SQLite)**. Two engines, two backups, two migrations |
| `better-auth` | ⏸ Only if customers need accounts | Customer identity already belongs in Stockflow |
| `drizzle-kit` | ⏸ Paired with `drizzle-orm` | — |

⚠️ Installing `drizzle-orm` + `pg` + `better-auth` on day one would create a **second
database holding duplicate customers and orders**. That is the precise failure mode
`web-to-inventory-sync.md` §3 exists to prevent.

### 3.3 What a storefront needs — no database

```
Product page  →  fetched live from Stockflow
Cart          →  lives in the customer's browser
Checkout      →  POSTed straight to Stockflow
```

Zero persistence on the storefront. Nothing to keep in sync, nothing to migrate.

---

## 4. When A Database Returns — And Where It Goes

A database is only needed for a feature that requires server-held state.

| Feature | Needs storage? | **Where it belongs** |
|---|---|---|
| Product browsing | ❌ No | Live from Stockflow |
| Cart | ❌ No | Browser storage |
| Checkout | ❌ No | POST to Stockflow |
| **Abandoned cart recovery** | ✅ Yes | **Stockflow table** |
| **Customer accounts / order history** | ✅ Yes | **Stockflow `customers` table** |
| Blog, landing pages, copy | ✅ Yes | Storefront's own database |
| Email subscribers | ✅ Yes | Storefront or a mailing service |

⚠️ **Read the pattern:** features that belong to *inventory truth* go in **Stockflow**.
Only *content* — blog posts, marketing copy, images — is genuinely the storefront's own
business.

So a database may eventually be added for a blog. That is an hours-not-days change,
because nothing depends on it existing first.

---

## 5. Connection Flow

```
Customer browses
      ↓
Storefront fetches GET /api/public/products        (cached briefly)
      ↓
Cart held in the browser
      ↓
Checkout → POST /api/public/orders                (create order, status 'pending')
      ↓
Storefront initialises Paystack payment with order total
      ↓
Customer pays
      ↓
Paystack → POST /api/webhooks/paystack            (signed)
      ↓
Stockflow verifies signature, marks order paid,
writes stock_movements, updates stock_quantity
      ↓
Storefront polls order status or receives a redirect
```

### 5.1 Why direct POST, not periodic sync

| | Direct POST | Periodic pull |
|---|---|---|
| Latency | Immediate | Minutes |
| Site down | Checkout fails loudly | Orders queue, stock drifts |
| Overselling | Prevented at payment | Possible — she sells stock she thinks she has |

⚠️ **Overselling is the failure that ends a boutique's trust.** Direct POST is
recommended despite costing a few more hours.

### 5.2 Money never touches Stockflow

The storefront initiates payment with Paystack. Stockflow only records *that* a
payment succeeded. No card data, no PCI scope in the inventory system.

---

## 6. Worldwide Pricing

**One price per product.** Decided 2026-10-07.

`products.selling_price` is the only price. **No `product_prices` table is created.**

The storefront displays whatever single price Stockflow returns. If she later wants a
second price for another market, that becomes a deliberate migration — not something the
schema carries as an empty table from day one.

⚠️ Selling worldwide with one price means the site shows the same figure to every market.
If that becomes a problem, the change is additive and safe.

---

## 7. Build Order

| Step | Work | Blocked by |
|---|---|---|
| 1 | Finish Stockflow core | — |
| 2 | `customers` / `orders` / `order_items` tables | — |
| 3 | **Public catalogue API** | Step 1 only ✅ |
| 4 | **Storefront: layout, product pages** | Step 3 |
| 5 | Cart in browser | Step 4 |
| 6 | `POST /api/public/orders` | Step 2 |
| 7 | Checkout + Paystack | Steps 5, 6 |
| 8 | Webhook with signature verification | Step 6 |

⚠️ **Steps 3 and 4 do not wait for the inventory work.** The catalogue API only reads the
`products` table, which already exists and works. **You can start building the website
now.**

---

## 8. Security Notes

| Risk | Control |
|---|---|
| API key leaked to browser | Server-side env only. Never `NEXT_PUBLIC_*`. Never logged |
| Forged payment confirmation | Verify the Paystack HMAC signature on the raw body |
| Duplicate webhook | Idempotency on `orders.external_id` |
| Overselling | Re-check stock at payment confirmation |
| Price tampering | Stockflow is the pricing authority. The site reads, never sets |

---

## 9. Product Images — Two Repositories, One Source of Truth

**Decided 2026-10-07.**

| Concern | Lives in | Why |
|---|---|---|
| Product name, price, type, stock, category | **Stockflow** | Source of truth. Changes flow to the site automatically |
| Image and video **files** | **Storefront repo** | Heavy binary assets do not belong in an inventory system or in git |
| Image **URL** on the product record | **Stockflow** | The catalogue API can then return everything the site needs in one call |

### 9.1 Why not two product lists

If the storefront owned its own product records, a price change in Stockflow would not
reach the site. Two lists, two truths. That is the failure this whole design avoids.

### 9.2 The workflow

```
1. Staff creates the product in Stockflow
      name, price, type, stock, SKU          ← Stockflow owns this
              ↓
2. Staff opens the storefront dashboard
      uploads photos / video for that SKU    ← storefront owns the files
              ↓
3. Storefront POSTs the resulting URL
      PATCH /api/public/products/:sku { imageUrl }
              ↓
4. Stockflow stores the URL on the product
              ↓
5. GET /api/public/products returns
      name, price, stock, imageUrl           ← site has everything in one call
```

⚠️ The storefront dashboard is **not** a source of truth for anything except media. It
edits Stockflow through the same public API, so there is exactly one product record.

### 9.3 Two kinds of image, deliberately separate

| Image | Purpose | Where |
|---|---|---|
| **Stockflow internal image** | Staff recognise the finished product while stocking it | Stockflow |
| **Storefront media** | What customers see on the site | Storefront files, URL held in Stockflow |

The client described these as different needs, and they are. Internal reference photos
never need to be public; storefront media always are.

---

## 10. Storefront Owns Its Own Content

Alongside media, the storefront repo hosts anything that is genuinely the website's
business:

| Feature | Storage |
|---|---|
| Product images and video | Storefront (URL held in Stockflow) |
| Contact form submissions | Storefront |
| Blog posts, landing page copy | Storefront |
| Email subscribers | Storefront |

⚠️ The contact form does **not** write to Stockflow. Those are sales enquiries, not
inventory records.

**This is the one place the storefront keeps data** — content and media only. Never
products, customers, orders or stock.

---

## 11. Open Questions

1. **Local prices — one table or override table?** (§6)
2. **Customer accounts on the site?** If yes, auth lives in Stockflow, not `better-auth`
   in the storefront
3. **Abandoned cart recovery needed?** Adds a Stockflow table
4. **Blog / content on the site?** Adds a database to the storefront
5. **Where do product images live?** Currently excluded from git by `.gitignore`
6. **Storefront repo name and location?**
7. **Shipping charged, or free above a threshold?**
8. **Delivery, pickup, or both?**

---

## 12. Definition of Done — Storefront Skeleton

- [ ] Created with the approved command set — no `pg`, no `drizzle-orm`, no `better-auth`
- [ ] `STOCKFLOW_API_KEY` in `.env.local`, server-side only
- [ ] `zod` schema validates the checkout payload
- [ ] Product page renders live data from `GET /api/public/products`
- [ ] Cart state held in the browser, no server persistence
- [ ] No customers or orders table exists anywhere in the storefront
- [ ] Storefront is a **separate repository**
