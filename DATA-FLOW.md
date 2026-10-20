# Data Flow — how the catalog communicates

**Created:** 2026-10-17
**Purpose:** one place to see which screens feed live data, which are empty shells,
and what each table talks to.

> Read this before adding a screen. It answers: *does this page already work, or
> is it waiting on a table that does not exist?*

---

## 1. The tables and how they connect

```
categories ──┐
taxes ───────┼──▶ products ──┬──▶ product_variants ──┐
suppliers ───┘              │                        │
                            ├──▶ product_media       │
                            │        │               │
                            │        └──▶ media_blobs│
                            │                        │
                            ├──▶ supplier_prices ────┤
                            │        │               │
                            │        └──▶ variant_supplier_exclusions
                            │                        
                            └──▶ stock_movements ───┘
                                     │
                            product_media, product_variants,
                            supplier_prices, history tables all
                            CASCADE from products
```

**Key rule:** `stock_movements` is the only stock ledger. There is no parallel
counter anywhere. Every stock number on every screen is derived from it.

| Table | Belongs to | Cascade on product delete |
|---|---|---|
| `categories` | independent | — |
| `taxes` | independent | — |
| `suppliers` | independent | — |
| `products` | the hub | — |
| `product_variants` | product | ✅ |
| `product_media` | product | ✅ |
| `media_blobs` | media row | ✅ |
| `supplier_prices` | product + supplier | ✅ |
| `variant_supplier_exclusions` | variant + supplier | ✅ |
| `stock_movements` | product (+ optional variant/supplier) | ✅ |
| `supplier_price_history`, `selling_price_history` | audit trail | ✅ |
| `settings` | one row per database | — |

⚠️ Deleting a product destroys its media, variants, prices and movement history.
This is deliberate — there is no orphan data — but it is **not undoable**.

---

## 2. Screen status — what feeds real data today

| Screen | Reads from | Status |
|---|---|---|
| `/` Overview | `/api/dashboard/stats`, `/api/dashboard/charts` | ✅ **LIVE** |
| `/products` | `/api/products`, `/api/categories`, `/api/suppliers`, `/api/taxes` | ✅ **LIVE** |
| `/categories` | `/api/categories` | ✅ **LIVE** |
| `/media` | `/api/media`, `/api/media/reorder` | ✅ **LIVE** |
| `/inventory` | `/api/inventory` | ✅ **LIVE** |
| `/movements` | `/api/movements`, `/api/products`, `/api/suppliers` | ✅ **LIVE** |
| `/suppliers` | `/api/suppliers` | ✅ **LIVE** |
| `/taxes` | `/api/taxes` | ✅ **LIVE** |
| `/users` | `/api/users` | ✅ **LIVE** |
| `/settings` | `useSettings()` → `/api/settings` | ✅ **LIVE** |
| `/analytics` | `/api/inventory` | ✅ **LIVE** (Inventory tab) |
| `/orders` | **nothing** | 🚧 **SHELL** — hidden from nav |
| `/customers` | **nothing** | 🚧 **SHELL** — hidden from nav |

### What "SHELL" means

The layout, stat cards, filters and tables are built and styled. The numbers
behind them are hardcoded zeros and the row lists are empty arrays. They **look**
finished but feed nothing.

⚠️ A shell is worse than a missing page: staff can mistake it for a working
screen and conclude the shop has no sales, when in fact sales were never recorded.

---

## 3. Why the three shells exist

All three are blocked on **one missing group of tables** — `BACKEND-ROADMAP.md`
phase **B4**:

| Table | Blocks |
|---|---|
| `customers` | `/customers`, `/analytics` order counts |
| `addresses` | delivery |
| `orders` | `/orders`, `/analytics` revenue, AOV, fulfilment |
| `order_items` | revenue, top products, units sold |
| `payments` | revenue confirmation, Paystack reconciliation |
| `returns` | restocking |

⚠️ **Nothing else is blocking them.** Once B4 lands, each shell swaps its empty
array for a `useFetch` and the existing layout works. No redesign needed.

`/analytics` tab status:

| Tab | Needs | State |
|---|---|---|
| Inventory | `products` + `stock_movements` | ✅ **live** — reads `/api/inventory` |
| Sales | `orders`, `order_items` | 🚧 hidden until B4 |
| Orders | `orders`, `payments` | 🚧 hidden until B4 |

---

## 4. What feeds what — the real chains

### Creating a product

```
/products form
  → POST /api/products
  → products row + product_variants rows
  → immediately visible on:
       /products list
       /inventory (quantity, reorder point, value)
       /dashboard stats (totalProducts, totalStockValue)
       /analytics → Inventory tab (once wired)
```

⚠️ A new product appears on `/products` and `/inventory` immediately, but
**contributes nothing to revenue** until an order references it.

### Stock movement

```
/movements form
  → POST /api/movements
  → stock_movements row + UPDATE products.stock_quantity
  → immediately visible on:
       /inventory (on-hand, status pills)
       /dashboard stats (valuation, gauge)
```

⚠️ This is the only path that changes stock. Editing a product's stock number
directly does not create a movement and will disagree with the ledger.

### Uploading a photo

```
/media drop zone
  → browser compresses to WebP (1600px)
  → POST /api/media/upload
  → product_media row + media_blobs row
  → visible on:
       /media (thumbnail)
       product page (if wired)
       GET /api/public/products → the storefront
```

⚠️ `visibility = 'private'` (Internal) never reaches the storefront, and returns
404 from the file route even with a direct link.

### Deleting anything

```
DELETE product  → CASCADE removes variants, media, blobs, prices, movements
DELETE media    → soft only. Row flagged, bytes kept, Trash can restore it.
```

---

## 5. Demo scaffolding to remove before launch

| # | Where | What it does | Action |
|---|---|---|---|
| 1 | `/settings` | **"Populate sample data"** button → `POST /api/__seed` | ✅ already dev-only (`v-if="isDev"`) |
| 2 | `/settings` | **"Clear all data"** button → `POST /api/__clear` | ✅ already dev-only (`v-if="isDev"`) |
| 3 | `/orders`, `/customers` | hardcoded zeros, empty rows | ✅ hidden from nav (`hiddenUntilData`) until B4 |
| 4 | `/analytics` | Sales/Orders tabs showed zeros | ✅ those tabs hidden until B4 |
| 5 | `.env` | `NUXT_PUBLIC_DEMO` flag | ✅ removed |
| 6 | `/auth/login` | **hardcoded demo credentials shown to visitors** | ✅ banner removed |
| 7 | `nuxt.config.ts` | `public.demo` flag | ✅ removed |

⚠️ **Item 6 was a live production leak.** The login page rendered
`demo@demo.com / 12345678` to any visitor when `NUXT_PUBLIC_DEMO` was set — and
it **was** set. Removed the banner, the config flag and the env var.

### ⚠️ About `__seed` and `__clear`

Both are listed in `server/middleware/auth.ts` as **public routes** — they do not
require a session. Each carries its own guard:

```ts
if (!import.meta.dev) {
  const secretKey = useRuntimeConfig().adminSecretKey;
  if (!secretKey) throw createError({ statusCode: 403, ... });
}
```

⚠️ `NUXT_ADMIN_SECRET_KEY` is **not set**, so in production these fail closed with
403. That is safe *today*.

⚠️ **But** if anyone ever sets that variable, both endpoints become reachable
with the key — and `__clear` deletes every movement and history row. Recommend
removing both endpoints entirely for production rather than relying on a secret
nobody remembers to configure.

---

## 6. Route map — where to look when adding a screen

| Need | Use |
|---|---|
| Product master data | `/api/products` |
| Category tree | `/api/categories` |
| Stock on hand, low/out of stock | `/api/inventory` |
| The stock ledger | `/api/movements` |
| Photos / video | `/api/media` |
| Public storefront feed | `/api/public/products` |
| Dashboard aggregates | `/api/dashboard/stats`, `/api/dashboard/charts` |
| Shop settings (name, currency) | `/api/settings` |

⚠️ `/api/public/products` is the only endpoint meant to be called without a
session. It excludes raw materials and strips cost, margin and supplier data.