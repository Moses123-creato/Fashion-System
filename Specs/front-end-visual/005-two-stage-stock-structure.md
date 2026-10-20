# 005 — Two-Stage Stock Structure: Raw Materials & Finished Goods

**Branch:** `new-client-design`
**Date:** 2026-10-07
**Status:** DECIDED — ready to build
**Scope:** Products, Categories, Movements, Dashboard. Suppliers/taxes/users/settings unchanged.

---

## 0. Decisions (locked 2026-10-07)

All six open questions answered. Recorded here so a later reader knows why the
structure is shaped this way.

| # | Question | Decision | Rationale |
|---|----------|----------|-----------|
| 1 | Lining colour — sub-category or variant? | **Variant** | Colours are attributes of one product, not separate products. Lining with 8 colours should not be 8 category rows |
| 2 | How many pieces in one bundle? | **Preset dropdown + free entry** | She genuinely does not know. System must not force a wrong answer |
| 3 | Track finished goods by batch? | **No** | Normal product tracking. Batches add complexity for no daily benefit |
| 4 | Labour cost per dress or per hour? | **Removed entirely** | `cost_price` and `selling_price` only. Profit = selling − cost |
| 5 | Material OUT allowed? | **Yes, manual entry** | Staff already record sewing; asking them to record usage is the same muscle. No BOM automation |
| 6 | Link "which materials made this dress"? | **No** | Too crowded. Explicitly rejected |
| 7 | Total valuation | **Split into two cards** | Finished goods and raw materials valued separately, never combined |
| 8 | Gauge | **Hybrid** | 1 real composite score + honest placeholders |

### Why variant, not sub-category

`product_variants` already exists with its own `name`, `sku`, `costPrice`, `price` and
`stockQuantity`. "White Lining" becomes a variant row. **No migration required for
colours** — the structure is already in place.

Normal categories stay exactly as they are. Both coexist:
category *groups* the product, variant *differentiates* it.

### Why material OUT is manual, not automated

No Bill of Materials. Staff record consumption the same way they record any other
movement. If a dress uses 3.5 yards of lining, someone types it.

**Trade-off accepted:** if staff forget, material stock stays high. This is visible
and correctable. Chosen over BOM automation for simplicity.

### Consequence of #5 — important

Because materials CAN be stocked out, the **stock-out screen must show raw
materials.** An earlier draft of this spec hid them. That is now reversed: hiding
them would make usage unrecordable, defeating the whole point of decision #5.

The distinction is *purpose*, not visibility:

| Type | Stock in | Stock out | Purpose of out |
|---|---|---|---|
| Raw material | ✅ supplier delivery | ✅ **manual** | Consumption during sewing |
| Finished good | ✅ production batch | ✅ sale | Revenue |

---

## 1. Schema Changes

### 1.1 `products.product_type` (new column)

```ts
productType: text('product_type').default('finished_good'),
```

| Value | Meaning |
|---|---|
| `raw_material` | Consumed in production. Never sold. |
| `finished_good` | Sellable garment. |

**Default is `finished_good`** — everything stocked before this change was sellable,
so existing rows must stay sellable.

⚠️ **Additive only.** Never edit `0000_ancient_stellaris.sql`; the local D1 has it
applied. Generate a new numbered migration via `npm run db:generate`.

### 1.2 No other schema change

| Field | Why it already works |
|---|---|
| Colours | `product_variants` exists with name, sku, cost, price, stock |
| Categories | `categories.parentId` supports nesting; unchanged |
| Quantity + unit | `products.unit` is text; extend the allowed values in the UI |
| Bundle contents | `products.options` is JSON — store the piece count there |

---

## 2. Quantity and Measurement

**Two fields. Never one.** Staff read it as one sentence:

```
Quantity:   [ 3.5 ]    Unit: [ Yards ▾ ]
```

Stored as `quantity 3.5`, `unit 'yards'`.

**Why not combined:** 3.5 yards is continuous and meaningful. ½ bundle is not —
it depends on what is inside. Averaging stock over time works for yards and breaks
for bundles.

### 2.1 Unit options

| Product type | Units offered |
|---|---|
| Raw material | `pieces`, `yards`, `packs`, `bundles`, `dozens`, `metres` |
| Finished good | `pieces`, `dozens` |

Staff select once when creating a product. The dropdown is then fixed for that product.

⚠️ **Current state is broken for this.** `products.unit` has only four options
(`unit`, `kg`, `m`, `l`). "1 bundle" cannot be entered today. Must be replaced.

### 2.2 Bundle piece count

When `Bundles` is selected, a second input appears:

```
Quantity:  [ 2    ]  Unit: [ Bundles ▾ ]
Pieces per bundle:  [ 12 ]     ← new, optional
```

Store in `products.options` as JSON. Never required — she may not know. If unknown,
the field is simply skipped and the quantity stays as entered.

---

## 3. The Staff Experience

### 3.1 Product form

Two additions:

**Type selector** (new, required):
```
Product type:  ( ) Finished Good    ( • ) Raw Material
```

**Unit dropdown** becomes dynamic based on the type.

### 3.2 Stock In — one screen, two purposes

Not two tabs. One list, but visually grouped by type so staff always know what they
are recording.

```
STOCK IN
├── Raw Materials
│   ├── Lining — White          3.5 yards
│   ├── Ashoke                  4 yards
│   └── Zipper — Gold           2 dozens
└── Finished Goods
    ├── Ankara Wrap Maxi Dress   12 pieces
    └── Satin Evening Gown        6 pieces
```

### 3.2 Stock In — grouped product dropdown ✅ BUILT

Grouping only. No behaviour change — both types already move IN identically.

The stock-in product `<select>` uses `<optgroup>` so a worker always knows what they
are recording before they save:

```
Raw Materials — supplier delivery
    Lining (20 bundles in stock)
    Zipper (200 pieces in stock)
Finished Goods — production batch
    Ankara Wrap Maxi (12 pieces in stock)
```

- `rawMaterials` / `finishedGoods` computeds filter `GET /api/products` by type.
- Each option shows `{{ stock }} {{ unit }}` so 3.5 **yards** is visible as yards, not
  a bare number.
- A group is omitted entirely when empty — no empty headings.
- Helper hint appears only when **both** groups exist.
- `typeOfProduct()` coerces absent/`null` → `finished_good`.

⚠️ The dropdown lives inside `UiModal`, so it renders only when the dialog is open. It
will never appear in SSR output — that is expected.

**Status:** ✅ verified live with 2 materials + 1 finished good; stock-in movement
accepted for both types.

### 3.2d Products list — type filter ✅ BUILT

Filter chips above the table, each showing a live count:

```
[ All 4 ]  [ Raw Materials 2 ]  [ Finished Goods 2 ]
```

- Client-side only. `productType` is already returned by `GET /api/products`, so no
  request change.
- `productTypeOf()` coerces `null`/absent to `finished_good`, matching the database
  default, so rows predating the migration still appear under Finished Goods.
- Chips hidden when the catalogue is empty — a filter over nothing is noise.
- `__piecesPerBundle` also filtered out of the visible variant-option editor so it can
  never be mistaken for a Size or Colour axis.

**Status:** ✅ verified live with 4 mixed products (2 raw, 2 finished).

### 3.3 Stock Out — both types visible

```
STOCK OUT
Purpose:  ( ) Sale    ( • ) Usage — material consumed

Finished Goods
    ├── Ankara Wrap Maxi Dress    2 pieces
    └── Satin Evening Gown        1 piece

Raw Materials        ← shown because usage is recorded here
    ├── Lining — White          3.5 yards
    └── Ashoke                  90 pieces
```

**The Purpose toggle is the key.** It stops a worker accidentally recording a sale of
lining, and makes "Usage" explicit for sewing.

⚠️ Both types always visible. Filtering them out would make usage unrecordable.

---

## 4. Impact Map

| Area | Change | Severity |
|---|---|---|
| `products` table | **Add `product_type`. Extend `unit` options** | 🟡 Medium |
| `categories` | **None** — parentId and colour already exist | 🟢 None |
| Product form | Type selector + dynamic unit dropdown + optional bundle count | 🟡 Medium |
| Products list | Type filter (All / Raw Materials / Finished Goods) | 🟢 Small |
| Stock In | Grouped display by type | 🟢 Small |
| Stock Out | **Purpose toggle + both types visible** | 🟡 Medium |
| Dashboard valuation | **Split into two cards** | 🟡 Medium |
| Dashboard raw-material card | **New pie chart — usage by material** | 🟢 Small |
| Low-stock alerts | Works unchanged; will now alert on materials too — **useful, not a bug** | 🟢 None |
| Suppliers / Taxes / Users / Settings | **None** | 🟢 None |

### 4.1 Explicitly NOT changing

| Item | Reason |
|---|---|
| Revenue charts | **None exist today.** Not created, so nothing to exclude |
| Stock Velocity chart | Unchanged — shows all movements, which is correct |
| Category Split chart | Unchanged — more slices is accurate, not wrong |
| Batch tracking | Rejected |
| BOM | Rejected |
| Labour cost | Rejected |

---

## 5. Valuation — Split

**Requested:** finished goods and raw materials valued separately. Never combined.

```
Total Valuation — Finished Goods   Σ (stock_quantity × cost_price)
                                      where product_type = 'finished_good'

Total Valuation — Raw Materials    Σ (stock_quantity × cost_price)
                                      where product_type = 'raw_material'
```

Two cards replacing the single "Total Valuation" card.

⚠️ **Honest limit: this is stock on hand, not monthly flow.** "Used this month" requires
reading movements across a period. Ship the split first; monthly reporting comes after
real data exists.

⚠️ **Cost price must match the stocking unit.** If lining is counted in yards, cost
price is per yard. Mismatched units produce meaningless numbers. This must be
communicated to staff.

---

## 6. Raw Material Usage Card (new)

A separate card on the Overview. Does not touch the sales charts.

**Purpose:** show what she is consuming, not what she is selling.

Sourced from `stock_movements` where `type = 'out'` and the product is
`raw_material`. Groups by material, sums quantity over the selected period.

Empty until material OUT is recorded. Shows an honest empty state.

⚠️ This depends on staff actually recording usage (decision #5). Until they do, the
card is empty by design — not broken.

---

## 7. Migration Safety

| Rule | Reason |
|---|---|
| Additive migration only | Existing D1 has `0000_*` applied |
| `0000_ancient_stellaris.sql` **never edited** | Would desync schema from database |
| Default `finished_good` | Every existing product was sellable |
| Categories untouched | Only new rows added |
| Suppliers untouched | — |

⚠️ **The database currently holds 0 products.** This change is free to make now. After
real stock exists it becomes a migration with data risk.

**Before committing, verify:** `git status migrations/` shows no modification to
existing files.

---

## 8. Build Order

| Step | Work | Risk |
|---|---|---|
| 1 | Additive migration: `product_type` | 🟢 Changes no behaviour |
| 2 | Product form: type selector + dynamic units + bundle count | 🟢 Additive |
| 3 | Products list: type filter | 🟢 Additive |
| 4 | Stock In: grouped display | 🟢 Display only |
| 5 | Stock Out: purpose toggle + both types | 🟡 Behaviour change |
| 6 | Valuation split | 🟡 Query change |
| 7 | Raw material usage card | 🟢 New card |

⚠️ Steps 1–4 are safe and testable immediately. Step 5 is the first real behaviour
change and needs a test pass.

---

## 9. Definition of Done

- [ ] `product_type` added, defaults `finished_good`
- [ ] Existing `0000_*` migrations untouched
- [ ] Product form has type selector
- [ ] Unit dropdown offers yards, packs, bundles, dozens, pieces
- [ ] Bundle piece count optional; unanswerable is acceptable
- [ ] Products list filters by type
- [ ] Stock In groups materials and finished goods
- [ ] Stock Out has Purpose toggle (Sale / Usage)
- [ ] Raw materials visible in Stock Out
- [ ] Valuation split into two cards
- [ ] Raw material usage card added, empty state honest
- [ ] Colours entered as variants
- [ ] No existing page broken
- [ ] Tests added to `Test/front-end/test.md`
- [ ] Errors logged to `Debug/`

---

## 10. Rollback Plan

| Step | How to revert |
|---|---|
| 1 migration | Column is additive and unused by old code — harmless if left |
| 2–3 form | Revert the files; no data impact |
| 4–5 movements | Revert the files; ledger rows unaffected |
| 6 valuation | Revert the query |
| 7 card | Revert the files |

**No step destroys data.** Worst case is reverting files. The migration is safe to
leave in place permanently because it only adds a defaulted column.

⚠️ If the migration itself must be rolled back, the column is simply unused. No data
loss either way.