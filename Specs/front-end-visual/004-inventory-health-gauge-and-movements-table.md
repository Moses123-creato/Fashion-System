# 004 — Inventory Health Arc Gauge & Recent Movements Table

**Area:** Front-end / Overview
**Depends on:** `003-dashboard-surfaces-charts-and-primitives.md`
**Design source:** `Ella inventory_stitch_new_project_init/ella_overview_dashboard/code.html`
**Status:** SPEC — not yet implemented

---

## 1. Purpose

Two Overview surfaces are missing against the approved design. Both are visible
gaps the moment the Nuxt Overview is placed beside the Stitch export.

| # | Gap | Current state | Target |
|---|-----|---------------|--------|
| 1 | Inventory Health card | **Does not exist.** `grep -inE 'health\|arc\|gauge'` returns nothing | Full card: arc gauge + 5 meter rows |
| 2 | Recent Stock Movements | Exists as a small `recent-activity` widget — a vertical list with no SKU, type, value or date columns | Full-width card with a 6-column table |

---

## 2. Backend Constraints — Read Before Writing Copy

These are hard limits. Inventing numbers that the database cannot support would
mislead the client.

### 2.1 What exists

| Metric | Source | Available? |
|---|---|---|
| Total products | `stats.totalProducts` | Yes |
| Low-stock count | `stats.lowStockCount` | Yes |
| Low-stock products | `stats.lowStockProducts` | Yes |
| Total stock value | `stats.totalStockValue` | Yes |
| Recent movements | `stats.recentMovements` | Yes, `limit: 5` |
| Movement quantity / type / date | `stock_movements` columns | Yes |
| Movement **value** | quantity × unit cost | **Derivable** |
| Movement **SKU** | `product.sku` via relation | **Derivable** |
| Product **category** | `product.category` via relation | **Derivable** |

### 2.2 What does NOT exist

The five gauge sub-metrics in the design are **not computable** from this schema:

| Design metric | Why not |
|---|---|
| Stock Coverage | Needs sales history / forecast. No orders table. |
| Sell-Through Rate | Needs units sold ÷ units received. No orders table. |
| Size Range Coverage | Needs variant size attributes. Not modelled. |
| Stockout Risk | No demand signal to score risk against. |
| Supplier Reliability | No supplier performance or lead-time data. |

**Decision:** the five meter rows are built and rendered, but each shows an explicit
`—` / `Pending data` state rather than a fabricated percentage. The composite score
reads `—` with the label `Needs sales data`. Hardcoding the design's `78`, `85`, `72`,
`90`, `68`, `55` would be a lie the client's own data could expose immediately.

### 2.3 Empty-database reality

The local DB holds **0 products by explicit client decision**. So on first load both
surfaces show empty states. This must look intentional, not broken:

- Gauge: `0` score, label `No data yet`, arc track only, no fake gradient fill.
- Table: empty state row, not a bare void.

---

## 3. Inventory Health Arc Gauge

### 3.1 Geometry

Taken verbatim from the design export. Do not re-derive these numbers.

| Property | Value |
|---|---|
| SVG viewBox | `0 0 160 90` |
| Arc path | `M 20 80 A 60 60 0 0 1 140 80` |
| Radius | `60` (semicircle, 180°) |
| Stroke width | `10` |
| Full circumference | `188.5` |
| Design reference fill | `78%` → `stroke-dashoffset: 41.5` |
| Container | `w-48 h-28` (`192×112`), `overflow-visible` |

### 3.2 Arc fill maths

```
offset = 188.5 * (1 - score / 100)
```

`score = 78` → `188.5 * 0.22 = 41.47` → `41.5`, matching the export exactly.
`score = 0` → `188.5` (fully hidden). Guard against `score` outside `0..100`.

### 3.3 Structure

```
Card: bg-surface, border-border, rounded-xl, card-highlight, p-5, flex flex-col justify-between
├── Header row
│   ├── icon-tile (lucide:monitor-heart) + "Inventory Health"  (15px semibold, white)
│   └── trend badge: bg-emerald-500/10, text-emerald-400, "lucide:trending-up +N pts"
│       └── hidden when no prior score exists
├── Gauge block (relative, my-1)
│   ├── SVG w-48 h-28
│   │   ├── <defs>
│   │   │   ├── linearGradient #gauge-grad  #3B82F6 → #06B6D4
│   │   │   └── filter #glow  stdDeviation 3, composite over
│   │   ├── track:        stroke rgba(255,255,255,0.08)
│   │   └── progress arc: stroke url(#gauge-grad), dasharray 188.5, dashoffset = computed
│   ├── scale labels: absolute, inset-x-8 bottom-3, justify-between, 10px #71717A → "0" / "100"
│   └── centre metric: absolute bottom-1 flex-col items-center
│       ├── score: 38px bold white tabular leading-none
│       └── label: 12px #71717A
└── 5 meter rows, space-y-0.5
    └── each: h-10, hairline-top, icon-tile 24px, label w-28 truncate,
               progress bar flex-1 h-1.5 bg-white/10, value tabular bold + chevron
```

### 3.4 Meter rows — fixed order and colours

| # | Label | Icon | Bar colour | Design value |
|---|---|---|---|---|
| 1 | Stock Coverage | `lucide:landmark` | emerald-400 | 85 |
| 2 | Sell-Through Rate | `lucide:shopping-cart` | blue-400 | 72 |
| 3 | Size Range Coverage | `lucide:ruler` | violet-400 | 90 |
| 4 | Stockout Risk | `lucide:shield` | amber-400 | 68 |
| 5 | Supplier Reliability | `lucide:clipboard-list` | cyan-400 | 55 |

Order and colours are fixed. Values become `null` per §2.2.

### 3.5 Score derivation

```
score = stats.totalProducts === 0
  ? null
  : round(100 * (1 - lowStockCount / totalProducts))
```

Clamp to `0..100`. When `null`, centre shows `—` and label reads `Needs sales data`.

### 3.6 Accessibility

- `role="img"` with `aria-label="Inventory health: 78 out of 100"` on the SVG.
- Trend badge is decorative; `aria-hidden="true"`.
- Meter rows expose `aria-valuenow` / `aria-valuemin` / `aria-valuemax` when a
  value exists, and plain text when it does not.
- Gradient `id="gauge-grad"` must be unique per instance. If two gauges ever mount,
  pass an `id` prop rather than hardcoding.

---

## 4. Recent Stock Movements Table

### 4.1 Placement

**Full-width card below the widget grid**, matching `ROW 3` in the design. Not a grid
widget — a table this wide inside a draggable grid cell fights the drag handle.

The existing `recent-activity` widget is **replaced** by this card. Keeping both shows
the same data twice.

### 4.2 Columns

| Column | Content | Alignment | Classes |
|---|---|---|---|
| Product | icon tile + name + category chip | left | `13px` semibold white |
| SKU | `product.sku`, fallback `—` | left | `12px` mono `#71717A` |
| Type | pill: Stock In / Stock Out | left | `11px` semibold |
| Quantity | `+48` / `−6` | right | `13px` mono bold tabular |
| Value | quantity × unit cost | right | `13px` mono medium white |
| Date | `Apr 10, 2026` | right | `12px` `#71717A` |

Header row: `11px`, uppercase, tracking-wider, `#71717A`, hairline-bottom.

### 4.3 Row treatment

- Height `52px`, `hover:bg-white/[0.02]`.
- Product icon tile `32×32`, `rounded-lg`. Tinted by category; fall back to violet
  when a product has no category.
- Category chip: `10px` semibold, tinted to match the tile.
- Type pill: Stock In → `bg-emerald-500/10 text-emerald-400`; Stock Out → `bg-rose-500/10 text-rose-400`.
- Quantity sign follows `movement.type`, colour matches the pill.

### 4.4 Value derivation

```
value = Math.abs(movement.quantity) * (movement.product?.costPrice ?? 0)
```

Guard `null` product → render `—` in every derived column. Currency comes from
`settings.currency` via the existing `formatCurrency`.

### 4.5 Container and mobile

- Wrapped in `div.overflow-x-auto`. At 390px the table is ~549px and must scroll
  inside its card — it must never widen the page.
- Row actions do not exist; the whole row is a link to `/movements`.
- Verified pattern already exists on `/products` (test 4.27).

### 4.6 Empty state

Zero movements must render a deliberate empty block — centred icon, `No stock
movements yet`, and a link to `/movements`. Not a blank card.

### 4.7 "See All" button

`border-white/[0.14]`, transparent, `12px`, top-right of the card header, links to
`/movements`. Hidden below `sm` only if space demands it — at 390px the card is
full width, so keep it.

---

## 5. Data Fetching

Both surfaces read from the **existing** `/api/dashboard/stats` payload. No new
endpoint, no extra round trip.

```ts
const { data: stats } = await useFetch('/api/dashboard/stats');
```

`recentMovements` currently arrives capped at `limit: 5`. Five rows matches the
design's row count, so no endpoint change is required. If a client later wants more,
raise the limit there rather than adding a second fetch.

---

## 6. Placement in `index.vue`

Order on the page after this change:

```
1. Page header  (Overview / Edit Dashboard / Last 30 Days)
2. Widget settings panel        (edit mode only)
3. Stat cards + charts grid     (VueDraggable, unchanged)
4. Inventory Health card        ← NEW
5. Recent Stock Movements card  ← NEW, replaces recent-activity widget
```

- The two new cards sit **outside** `VueDraggable`, so they are not draggable and
  cannot be resized as 1×1 grid cells.
- Both must render at full width: `w-full`, no `gridColumn` span.
- Remove `recent-activity` from the widget set in
  `app/composables/useDashboardWidgets.ts`, otherwise users see both.

---

## 7. Test Plan

To be executed and recorded in `Test/front-end/test.md` §7.

### 7.1 Gauge

| # | Test | Expected |
|---|------|----------|
| 7.1.1 | Card renders at `1440px` | Arc, scale labels, centre metric, 5 rows |
| 7.1.2 | `stroke-dasharray` equals `188.5` | matches design |
| 7.1.3 | `stroke-dashoffset` matches `188.5 * (1 - score/100)` | computed |
| 7.1.4 | Score `0` (empty DB) → offset `188.5`, arc hidden | no false fill |
| 7.1.5 | Centre metric shows `—` when score is `null` | not `0` |
| 7.1.6 | Five meter rows render in fixed order | §3.4 |
| 7.1.7 | Meter values show `—`, never fabricated percentages | §2.2 |
| 7.1.8 | Trend badge hidden when no prior score | no fake `+4 pts` |
| 7.1.9 | SVG has `role="img"` and descriptive `aria-label` | a11y |
| 7.1.10 | Gauge renders at `390px` and `820px` | no overflow |

### 7.2 Movements table

| # | Test | Expected |
|---|------|----------|
| 7.2.1 | Six columns render in order | §4.2 |
| 7.2.2 | Type pill colour matches movement type | in/out |
| 7.2.3 | Quantity sign and colour follow type | `+`/`−` |
| 7.2.4 | SKU renders, or `—` when absent | no `undefined` |
| 7.2.5 | Value = qty × cost, formatted with settings currency | correct |
| 7.2.6 | `null` product does not throw | `—` fallback |
| 7.2.7 | Empty DB shows deliberate empty state | §4.6 |
| 7.2.8 | Table scrolls inside `overflow-x-auto` at `390px` | page does not overflow |
| 7.2.9 | Row links to `/movements` | works |
| 7.2.10 | `recent-activity` no longer appears in the grid | not duplicated |

### 7.3 Regression

| # | Test | Expected |
|---|------|----------|
| 7.3.1 | Existing 59 tests in `test.md` still pass | no regressions |
| 7.3.2 | Desktop 264px / 64px rail unaffected | unchanged |
| 7.3.3 | Drawer behaviour at 390px unaffected | unchanged |
| 7.3.4 | Dev log free of new errors | clean |

---

## 8. Open Items for the Client

Worth raising once, early, because it affects how the Overview reads:

1. **The five sub-metrics need sales data that does not exist yet.** Stock Coverage and
   Sell-Through Rate become real once an `orders` table and sales history exist — which
   is also what the nine pending routes would bring.
2. **Supplier Reliability needs supplier performance data** — lead times, fill rates.
3. **Size Range Coverage needs variant size attributes** on products.
4. **Until then the card honestly shows placeholders.** If the client prefers a
   differently-scoped health score built from data that exists now (stock coverage
   against reorder point, dead-stock ratio, valuation concentration), that is a
   better immediate win and should be agreed before coding.

---

## 9. Definition of Done

- [ ] Gauge card matches §3 geometry, colours and structure
- [ ] Arc offset computed from real data, not hardcoded
- [ ] Five meter rows present with honest placeholder states
- [ ] Movements table matches §4 with six columns
- [ ] `recent-activity` widget removed, no duplication
- [ ] Empty states deliberate at both surfaces
- [ ] No horizontal overflow at 390px or 820px
- [ ] Tests 7.1–7.3 executed and recorded in `Test/front-end/test.md`
- [ ] Any regression logged in `Debug/front-end.md`
- [ ] Desktop verified unchanged at 1440px