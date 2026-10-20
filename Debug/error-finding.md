# Error finding — `costPrice?.toFixed is not a function`

**Date:** 2026-07-17
**Reported by:** client, while entering a product
**Error page:** `Debug/error finding.png`
**Status:** ⚠️ DIAGNOSED — not fixed yet

---

## 1. What the client saw

```
Error: An error has occurred
item.costPrice?.toFixed is not a function

GET http://172.24.82.124:3001/products   →   500
```

The whole **Products page went blank**. Not a bad cell — the entire route
returned 500.

---

## 2. The exact problem

One product in the database has a **text value in a numeric column**:

```
products.cost_price   declared REAL
Razor (Raz-01)        stored  ''        typeof = TEXT      ← the culprit
```

`''` is an empty string. In JavaScript, strings have no `.toFixed()` method —
only numbers do. So:

```js
item.costPrice?.toFixed(2)
//   ↑ optional chaining guards null/undefined
//   '' is neither, so it proceeds to call .toFixed → TypeError → 500
```

⚠️ **`?.` did not save it.** Optional chaining skips `null` and `undefined`, not
empty strings or other garbage. That is why the error still fired.

---

## 3. Root cause — a four-link chain, no single guard

```
[1] User clears / mistypes the Cost Price field
        ↓
[2] Vue yields '' — v-model.number only coerces PARSEABLE values
        ↓
[3] API does `body.costPrice ?? 0` — ?? catches null/undefined, NOT ''
        ↓
[4] SQLite is dynamically typed — stores TEXT in a REAL column, no complaint
        ↓
[5] UI calls .toFixed(2) on '' → TypeError → 500
```

### [2] The Vue gotcha

```vue
<UiInput v-model.number="form.costPrice" type="number" />
```

`.number` runs `toNumber()`. Vue's implementation returns the **original value**
when parsing fails, so a cleared field becomes `''` — not `0`.

⚠️ This is the classic `v-model.number` trap and it is **not** a Nuxt or UiInput
bug. It reproduces anywhere `.number` meets an empty input.

### [3] `??` is not validation

```ts
costPrice: body.costPrice ?? 0
```

| Incoming value | `?? 0` result | Should it be accepted? |
|---|---|---|
| `undefined` | `0` | ✅ |
| `null` | `0` | ✅ |
| `''` | **`''`** | ❌ passes straight through |
| `'abc'` | **`'abc'`** | ❌ passes straight through |
| `'100,000'` | **`'100,000'`** | ❌ stored as text |

### [4] SQLite did not protect us

SQLite uses **dynamic typing**. A column declared `real` will still accept text
and store it with its own type. It is not a data-integrity guard, and we were
relying on it as one.

---

## 4. Blast radius — this is not one field

### 4.1 Four endpoints accept unchecked numbers

| Endpoint | Exposure |
|---|---|
| `server/api/products/index.post.ts` | `costPrice`, `sellingPrice`, `stockQuantity`, `marginPercent`, variants |
| `server/api/products/[id].put.ts` | same |
| `server/api/products/[id]/variants/[variantId].put.ts` | variant prices |
| `server/api/movements/index.post.ts` | `quantity`, and it **recalculates stock** |

⚠️ `movements` is the worst of these: a bad `unitCost` or `quantity` propagates
into `stock_movements`, and from there into every stock and valuation number.

### 4.2 Fourteen unguarded render sites

Money is formatted inline with raw `.toFixed()` in **14 places** across 3 files:

```
app/pages/products/index.vue        lines 772, 779, 890, 898
app/pages/products/[id].vue         lines 374, 377, 476, 545, 559, 586, 780, 804
app/components/charts/PriceEvolutionChart.vue   line 101
```

There is **no shared money formatter**, so every one of these needs its own guard.
One bad row anywhere breaks whichever route renders it.

### 4.3 One bad row takes down a whole page

This is the real severity. A single malformed product does not show a small
warning — it **500s the entire route**. The client sees a blank screen and may
assume the whole application is broken.

---

## 5. Why it worked until now

Nothing about the app changed. The bug was always present — it was **latent**,
waiting for an input the database had never seen. Every earlier entry happened
to be parseable, so nothing surfaced.

⚠️ The lesson: "it worked fine until I typed that" almost never means the feature
was fine. It means **the guard was missing** and an unusual input finally
reached it.

---

## 6. Other places with the same exposure

Not yet confirmed broken — same shape, same risk. These need the same treatment:

| Area | Risk |
|---|---|
| Search modal | typing symbols / very long input / only whitespace |
| Stock In / Stock Out | `quantity` accepts text → poisons the ledger |
| Variants | own `costPrice`, `price`, `stockQuantity` |
| Supplier prices | `price` fields |
| Media upload | oversized / wrong MIME / disk full |
| Cold start on Cloudflare | what the client sees on first load |
| Dashboard aggregations | one bad row breaks every stat |

---

## 7. Recommended fix — four layers

⚠️ Layer 1 alone would have hidden this. All four are needed.

| # | Layer | Why it is needed |
|---|---|---|
| 1 | **Shared `formatMoney` / `toNumber` helper** that coerces or returns a safe placeholder | stops the crash **at render**, for all 14 call sites at once |
| 2 | **Normalise at the API boundary** — `Number(v)` + `Number.isFinite`, reject otherwise | stops bad data entering |
| 3 | **Form validation before submit** — required, numeric, `min="0"` | stops it being sent, with a clear message to the user |
| 4 | **A repair migration** converting existing TEXT values to numbers | fixes data already stored |

⚠️ Layer 4 is not optional. Fixing the code without repairing `Razor` leaves the
page broken, because the bad row is still in the database.

---

## 8. Reproduction

```js
// Products page, cost price field:
//  1. open a product, or Add Product
//  2. focus "Cost Price" and clear it completely
//  3. save
//  4. reload /products  → 500
```

```bash
# confirm the stored type
sqlite3 .data/hub/d1/miniflare-D1DatabaseObject/*.sqlite \
  "select name, cost_price, typeof(cost_price) from products where typeof(cost_price) not in ('integer','real','null');"
# Razor|''|text
```

---

## 9. Prevention

- ⚠️ **Never format money with a raw `.toFixed()`** — always through one helper.
- ⚠️ **Never trust a number from the client.** Coerce and validate at the API.
- ⚠️ **`??` is not validation.** It only handles `null` and `undefined`.
- Add a database guard test: "no numeric column contains text" — run it against
  the live database, not just in unit tests.
- Treat any client-reported "it broke when I typed X" as a missing-input-validation
  report until proven otherwise.