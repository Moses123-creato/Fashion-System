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
suppliers ───┼──▶ products ──┬──▶ product_variants ──┐
             │              │                        │
             │              ├──▶ product_media       │
             │              │        │               │
             │              │        └──▶ media_blobs│
             │              │                        │
             │              ├──▶ supplier_prices ────┤
             │              │        │               │
             │              │        └──▶ variant_supplier_exclusions
             │              │
             │              └──▶ stock_movements ───┘
             │
             │   customers ──┬──▶ addresses
             │               ├──▶ orders ──┬──▶ order_items ──▶ stock_movements
             │               │             ├──▶ payments
             │               │             └──▶ returns ──▶ return_items
             │               └──▶ payments (denormalized customer)
             │
             └── discounts ──▶ orders

             product_media, product_variants, supplier_prices,
             history tables all CASCADE from products.
             orders CASCADE to their items, payments and returns.
```

**Key rule:** `stock_movements` is the only stock ledger. There is no parallel
counter anywhere. Every stock number on every screen is derived from it.

| Table | Belongs to | Cascade on product delete |
|---|---|---|
| `categories` | independent | — |
| `suppliers` | independent | — |
| `products` | the hub | — |
| `product_variants` | product | ✅ |
| `product_media` | product | ✅ |
| `media_blobs` | media row | ✅ |
| `supplier_prices` | product + supplier | ✅ |
| `variant_supplier_exclusions` | variant + supplier | ✅ |
| `stock_movements` | product (+ optional variant/supplier) | ✅ |
| `supplier_price_history`, `selling_price_history` | audit trail | ✅ |
| `customers` | independent | — |
| `addresses` | customer | ✅ (customer delete) |
| `orders` | customer (+ optional address/discount) | — (customer set null) |
| `order_items` | order (+ optional product/variant) | ✅ (order delete); product/variant set null |
| `payments` | order + customer | ✅ (order delete) |
| `returns` / `return_items` | order / return | ✅ (order delete) |
| `discounts` | independent | — |
| `settings` | one row per database | — |

⚠️ Deleting a product destroys its media, variants, prices and movement history.
This is deliberate — there is no orphan data — but it is **not undoable**.

---

## 2. Screen status — what feeds real data today

| Screen | Reads from | Status |
|---|---|---|
| `/` Overview | `/api/dashboard/stats`, `/api/dashboard/charts` | ✅ **LIVE** |
| `/products` | `/api/products`, `/api/categories`, `/api/suppliers` | ✅ **LIVE** |
| `/raw-materials` | `/api/products`, `/api/movements` | ✅ **LIVE** |
| `/categories` | `/api/categories` | ✅ **LIVE** |
| `/media` | `/api/media`, `/api/media/reorder` | ✅ **LIVE** |
| `/inventory` | `/api/inventory` | ✅ **LIVE** |
| `/movements` | `/api/movements`, `/api/products`, `/api/suppliers` | ✅ **LIVE** |
| `/suppliers` | `/api/suppliers` | ✅ **LIVE** |
| `/users` | `/api/users` | ✅ **LIVE** |
| `/settings` | `useSettings()` → `/api/settings` | ✅ **LIVE** |
| `/analytics` | `/api/dashboard/charts`, `/api/inventory` | ✅ **LIVE** (Sales / Orders / Inventory tabs) |
| `/orders` | `/api/orders` | ✅ **LIVE** |
| `/customers` | `/api/customers` | ✅ **LIVE** |

### Sales screens are live

Phase **B4** landed on 2026-10-25. `/orders` and `/customers` now read real
tables, and `/analytics` exposes all three tabs. The two sales pages currently
provide list, filter/search and summary tiles only — order detail, the manual
order form and customer create/edit are still UI backlog. There are no hardcoded shells
left in the nav.

`/analytics` tab status:

| Tab | Reads | State |
|---|---|---|
| Inventory | `products` + `stock_movements` via `/api/inventory` | ✅ **live** |
| Sales | `orders`, `order_items`, `payments` via `/api/dashboard/charts` | ✅ **live** |
| Orders | `orders`, `payments` via `/api/dashboard/charts` | ✅ **live** |

---

## 4. What feeds what — the real chains

### Creating a product

```
/products form
  → POST /api/products
  → products row + product_variants rows
  → opening stock on each variant posts through applyStockChange()
  → immediately visible on:
       /products list (price range, value at cost)
       /raw-materials (for raw materials)
       /inventory (effective quantity, reorder point, value)
       /dashboard stats (totalProducts, totalStockValue)
       /analytics → Inventory tab
```

⚠️ A new product appears on `/products` and `/inventory` immediately, but
**contributes nothing to revenue** until an order references it.

⚠️ For a variant product the parent is a container: parent stock stays `0`, and
variants own the stock. Effective stock is
`COALESCE(SUM(variant.stock_quantity_milli), products.stock_quantity_milli)`.

### Placing an order

```
Staff order form (still backlog) or storefront checkout (Phase 3)
  → POST /api/orders
  → customers row (matched by email/phone, or created)
  → orders row + order_items snapshots (name, SKU, unit price, cost)
  → status paid/fulfilled/closed posts one negative stock_movements row per line
  → customers.order_count / total_spent / first_order_at / last_order_at updated
  → immediately visible on:
       /orders list
       /customers list
       /analytics → Sales tab
       /dashboard stats (totalRevenue, totalOrders, awaitingFulfilment)
```

⚠️ Draft and confirmed orders do **not** move stock. Cancelling an order that
already posted stock writes a `return` movement so the ledger stays balanced.

### Stock movement

```
/movements form or /raw-materials quick action
  → POST /api/movements (or /api/movements/stock-count)
  → applyStockChange() / postStockCount()
  → stock_movements row + atomic stock_quantity_milli update
     (variant row when variantId is present, product row otherwise)
  → immediately visible on:
       /products (variant stock and value)
       /raw-materials (on-hand)
       /inventory (on-hand, status pills)
       /dashboard stats (valuation, gauge)
```

⚠️ This is the only path that changes stock. Product and variant **edits** also
pass their stock deltas through `applyStockChange()`; they never write
`stock_quantity` behind the ledger's back.

⚠️ Variant products require a `variantId` on movement create; simple products
reject one. Deleting a referenced variant returns **409**.
`/api/movements/stock-count` takes the absolute counted quantity and writes the
difference as an adjustment with an optimistic balance guard.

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
| 3 | `/orders`, `/customers` | hardcoded zeros, empty rows | ✅ replaced with real `/api/orders` and `/api/customers` reads |
| 4 | `/analytics` | Sales/Orders tabs showed zeros | ✅ Sales and Orders tabs now read `/api/dashboard/charts` |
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
| Orders | `/api/orders` |
| Customers + addresses | `/api/customers`, `/api/customers/:id/addresses` |
| Category tree | `/api/categories` |
| Stock on hand, low/out of stock | `/api/inventory` |
| The stock ledger | `/api/movements` |
| Photos / video | `/api/media` |
| Public storefront feed | `/api/public/products` |
| Dashboard aggregates | `/api/dashboard/stats`, `/api/dashboard/charts` |
| Shop settings (name, currency) | `/api/settings` |

⚠️ `/api/public/products` is the only endpoint meant to be called without a
session. It excludes raw materials and strips cost, margin and supplier data.