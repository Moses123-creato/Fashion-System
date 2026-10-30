# Stock Entry, Variant Inventory, and Raw Materials

**Branch:** `new-client-design`
**Date:** 2026-10-25
**Status:** APPROVED — build
**Scope:** product creation, variant stock, movements, dashboard/inventory reads, raw-material inventory and stock count.
**Related:** `Specs/backend/manual-sales-entry.md` (separate; not changed by this spec).

---

## 1. Decisions

| # | Decision | Result |
|---|---|---|
| 1 | Product creation and opening stock | Saving a product with an opening quantity creates its opening stock movement in the same request. No second visit to Movements. |
| 2 | Variant stock ownership | For a product with variants, each variant is the stock-holding row. The parent product is not a second stock holder. |
| 3 | Variant opening stock | Every variant with an opening quantity gets its own opening `in` movement with `variantId`. |
| 4 | Dashboard and inventory totals | Effective product stock is the sum of variant stock when variants exist, otherwise the product stock. Dashboard valuation, low stock, inventory list and totals use that effective value. |
| 5 | Raw materials | Add a dedicated **Raw Materials** screen with on-hand balance, stock in, usage, and stock count. |
| 6 | Stock count | A stock count records the counted quantity as the new balance and writes one `adjustment` movement for the difference. It is not a blind overwrite. |
| 7 | Variant form | Cost price, selling price, opening/current stock, and low-stock level are visible and editable for every variant. The variant table must not clip fields. |
| 8 | Ledger rule | `Q-STOCKSRC-01` still applies: stock changes only through movements. Direct writes to `stock_quantity` are removed from variant edit paths. |

### 1.1 Why the parent is not a second stock holder

A product with Red 5 and Blue 3 has 8 units, but those 8 are owned by two variant
rows. Writing 8 back to the parent as well would create two sources of truth. The
balance readers therefore use:

```sql
CASE
  WHEN variant rows exist THEN SUM(variant.stock_quantity_milli)
  ELSE product.stock_quantity_milli
END
```

No migration is required. `stock_movements.variant_id` already exists and
`product_variants.stock_quantity_milli` already stores variant balances.

### 1.2 Current defects being corrected

1. Variant opening stock is written directly to `product_variants` with no
   movement, so the ledger cannot explain the balance.
2. The dashboard, charts and inventory API read only `products.stock_quantity`,
   so variant stock is invisible there.
3. The product edit path deletes and re-inserts every variant. That destroys
   variant IDs and would break once opening movements or order lines reference
   them.
4. The variant edit endpoint writes `stockQuantity` directly, bypassing the
   ledger.
5. The product modal is `max-w-lg` and the variant row is a five-column table.
   Cost price is absent and the row clips.
6. Movements only accept a product, not a variant, so variant stock cannot be
   received or adjusted from the stock screens.
7. There is no raw-material inventory or stock-count screen.

---

## 2. Stock Rules

### 2.1 Simple product (no variants)

- On create, `stockQuantity` is the opening balance.
- If it is non-zero, insert one `in` movement:
  - `productId`
  - `variantId: null`
  - `quantity`
  - `stockBefore: 0`
  - `stockAfter: opening`
  - `reason: 'Opening balance'`
- Set `products.stock_quantity_milli` to the opening balance.
- If it is zero, no movement is created. The product still appears in the catalogue.

### 2.2 Variant product

- The product row is inserted with `stock_quantity_milli = 0`.
- Each variant is inserted with `stock_quantity_milli = 0`.
- For each variant opening quantity greater than zero:
  - insert one `in` movement with `variantId`
  - `stockBefore: 0`
  - `stockAfter: opening`
  - `reason: 'Opening balance'`
  - set that variant's balance to the opening quantity.
- The parent product balance is not used for reads. Effective stock is the sum of
  the variant balances.

### 2.3 Editing variants

- Renaming, SKU, cost, price and reorder point update in place.
- A changed stock quantity is applied through a movement, never a raw update:
  - increase → `in`
  - decrease → `out` (guarded against negative stock)
  - reason: `'Variant stock adjusted'`
- New variants are inserted and receive an opening movement when their quantity is
  non-zero.
- Removed variants with no movement or order references are deleted. A variant
  with history is not deleted; the request returns **409** with a clear message.

### 2.4 Stock count

`POST /api/movements/stock-count`

Request:

```json
{
  "productId": "prod_...",
  "variantId": "var_... (optional)",
  "countedQuantity": 12.5,
  "reason": "Month-end count"
}
```

Rules:

- `countedQuantity` must be a number `>= 0`; fractional values are allowed.
- Current balance is read from the variant if `variantId` is supplied, otherwise
  from the product.
- `delta = counted - current`.
- If `delta === 0`, no movement is written; return the unchanged balance.
- The balance update is guarded with `WHERE stock = current` (optimistic
  concurrency). If another movement changed it first, return **409** and ask for a
  reload.
- Write one `adjustment` movement:
  - signed `quantity` = delta
  - `stockBefore` = current
  - `stockAfter` = counted
  - `reason` = supplied reason or `'Stock count'`
- If the movement insert fails, restore the previous balance.

### 2.5 Movements endpoint

`POST /api/movements` gains an optional `variantId`.

- For a product with variants, `variantId` is required. A product-level movement
  is refused with **400**.
- For a product without variants, `variantId` must be absent.
- The movement is written with `variantId`.
- The variant balance is updated atomically with the same non-negative guard used
  today.
- `GET /api/movements` returns the related variant so the table can show
  `Product — Variant`.

---

## 3. Raw Materials Screen

Route: `/raw-materials`
Navigation: **Stock → Raw Materials** (after Inventory).

The screen is deliberately separate from finished goods sales.

### 3.1 Header

- Title: **Raw Materials**
- Subtitle: “Fabric, lace, lining and other material on hand.”
- Actions: **Stock In** and **Stock Count**.

### 3.2 Summary cards

1. Materials tracked
2. Total quantity on hand
3. Value at cost
4. Below reorder point

### 3.3 Table

One row per raw material:

- Material name, SKU, category
- Unit
- On hand
- Reorder point
- Value at cost
- Status: In stock / Low / Out
- Actions:
  - **Stock In**
  - **Use**
  - **Count**

Search filters by name/SKU. Type is fixed to `raw_material`; no finished goods
appear here.

If a raw material has variants, the row shows the aggregate and the action opens a
variant selector. The first version must not hide those variants.

### 3.4 Stock In modal

- Material
- Variant (only when the material has variants)
- Quantity
- Supplier (optional)
- Reference (optional)
- Notes (optional)
- Submits `POST /api/movements` with `type: 'in'`.

### 3.5 Use modal

- Material
- Variant (only when variants exist)
- Quantity
- Notes / purpose
- Submits `POST /api/movements` with `type: 'out'`.
- Server stores the movement as negative quantity.
- Refuses usage above the balance with **409**.

### 3.6 Count modal

- Material
- Variant (only when variants exist)
- Counted quantity
- Reason (optional)
- Shows current system quantity and the resulting difference before submit.
- Submits `POST /api/movements/stock-count`.

### 3.7 Recent activity

The table may show the latest relevant movements below the list, or a compact
“Last movement” column. It must show variant names when present.

---

## 4. Product and Variant Form

### 4.1 Modal width

The product modal changes from `lg` (`max-w-lg`) to `2xl` (`max-w-2xl`).

### 4.2 Variant editor

The five-column table is replaced with stacked variant panels. Each variant panel
contains:

- Variant name / generated combination
- SKU
- Cost price
- Selling price
- Opening stock (create) / Current stock (edit)
- Low-stock level
- Remove action

Layout: name on its own row, then a responsive grid of the numeric fields. Nothing
is truncated at desktop or mobile widths. The panel scrolls with the modal body.

### 4.3 Product-level fields

- With no variants: show Financials and Inventory Control exactly as today.
- With variants: hide the product-level Financials/Inventory Control blocks and
  show the variant panels. Product-level cost and price remain available as the
  defaults used when generating variants.
- The product-level opening stock field is not shown for variant products.

### 4.4 Validation

- Each variant name is required.
- Cost, price, stock and reorder point must be finite numbers.
- Stock cannot be negative.
- Duplicate variant names are refused before submit.

---

## 5. API Changes

| Method | Path | Change |
|---|---|---|
| `POST` | `/api/products` | Create opening movements for simple products and each variant. |
| `PUT` | `/api/products/:id` | Upsert variants instead of delete/reinsert. Ledger stock changes. Refuse deletion of referenced variants. |
| `PUT` | `/api/products/:id/variants/:variantId` | Stock changes become movements. |
| `POST` | `/api/movements` | Accept optional `variantId`; require it for variant products. |
| `POST` | `/api/movements/stock-count` | New. Absolute count with optimistic concurrency. |
| `GET` | `/api/movements` | Include the variant relation. |
| `GET` | `/api/dashboard/stats` | Effective stock and value; low-stock uses variants. |
| `GET` | `/api/dashboard/charts` | Top products and stock levels use effective stock. |
| `GET` | `/api/inventory` | Effective stock, value, counts. |

No schema migration is required.

---

## 6. Edge Cases

- Product created with zero opening stock: no movement, but visible in the catalogue.
- Variant created with zero opening stock: variant exists, balance zero, no movement.
- Product with variants and a product-level movement attempt: **400**.
- Stock count delta zero: no movement.
- Stock count with a stale balance: **409**.
- Usage greater than balance: **409**, no change.
- Removing a variant that has movements/order lines: **409**, no deletion.
- Editing a product and keeping the same variant IDs: IDs do not change.
- Dashboard low stock for variant products: based on effective aggregate.
- Deactivated products remain excluded from dashboard/inventory as today.

---

## 7. Acceptance Criteria

1. Add a simple product with opening stock 10. It appears in Products, Inventory,
   Overview recent movements and dashboard value immediately; Movements shows one
   `Opening balance` `in` movement.
2. Add a product with Red 5 and Blue 3. Dashboard total is 8; Inventory shows 8;
   Movements shows two opening movements with the variant names; product detail
   shows Red 5 and Blue 3.
3. Add a raw material from Raw Materials → Stock In. Its balance increases and the
   movement is visible.
4. Record usage. Its balance decreases and a negative `out` movement is visible.
5. Stock count 12 against a system balance of 9. The new balance is 12 and one
   `adjustment` movement of +3 exists.
6. Attempt a concurrent stock count. One succeeds; the other gets **409** and does
   not overwrite.
7. Enable variants, add a color, and confirm cost price, selling price, stock and
   low-stock fields are fully visible and editable at desktop and mobile widths.
8. Edit an existing variant's stock. A movement is written and the dashboard
   reflects the change.
9. Edit a product without changing variants. Variant IDs and movement history stay
   intact.
10. Build, manifest lint and OpenAPI sync pass.

---

## 8. Test Plan

- API/database checks with a temporary product and variant:
  - opening movement count and values
  - dashboard effective stock/value
  - inventory effective stock
  - stock count delta and guard
  - variant edit movement
  - referenced variant deletion refusal
- Manual UI pass:
  - `/products` create simple and variant products
  - `/raw-materials` stock in, use, count
  - `/inventory` totals
  - `/` overview totals and recent movements
  - `/movements` variant names
- `npm run build`
- `npm run test:manifest`
- `npm run test:openapi-sync`

---

## 9. Out of Scope

- Manual sales order form (`Specs/backend/manual-sales-entry.md`)
- Bills of materials or automatic material consumption
- Purchase orders and supplier receiving documents
- Per-variant stock valuation history
- R2, Paystack, multi-tenancy
