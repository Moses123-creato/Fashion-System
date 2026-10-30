# Progress — Stockflow

**Branch:** `new-client-design`
**Frozen V1:** `stockflow-v1` (on GitHub, commit `eb18472`)
**Updated:** 2026-10-29
**Server:** `http://localhost:3000` — `adeyemoses089@gmail.com` / `12345678`

---

## How to read this file

This file is the single source of truth for **where we are**. It is updated at the end
of every piece of work, before moving on.

Four sections, always in this order:

| Section | Meaning |
|---|---|
| ✅ **Done** | Completed and verified. Not touched again unless a bug appears. |
| 🔄 **In Progress** | Started but not finished. |
| 🎯 **Working On Now** | The single current task. |
| ⏭ **Next** | What comes afterwards — written *before* it happens. |

### Rules I follow automatically

You should never have to ask "where are we?" again. I will:

1. Update this file after **any** step, however small
2. Write the next step into **Next** as soon as the current one closes
3. Log every error to `Debug/front-end.md` or `Debug/backend.md` the moment it is fixed
4. Create a spec in `Specs/` before building anything non-trivial

**The three companion files — always synced:**

| File | Updated when |
|---|---|
| `progress.md` (this) | After every step |
| `Debug/front-end.md`, `Debug/backend.md` | Any error found, debugged, and its state |
| `Specs/front-end-visual/`, `Specs/backend/` | Before building a feature |

---

## ✅ Done

### Bug fixes found while building the stock structure

| # | Fix | Detail |
|---|---|---|
| B1 | **Stock Velocity chart showed all zeros** | `created_at` stored in seconds; SQL divided by 1000 → every movement resolved to 1970. Pre-existing, invisible while the DB was empty |
| B2 | **Category pie slices all grey** | `categories.color` defaults to `'#6B7280'`, which is truthy, so the colour fallback never fired |
| B3 | **Pie chart overlapped Stock Velocity** | Fixed `h-56` inside a shorter grid cell |
| B4 | **Recent Activity had no product icons** | Now scissors (amber) for materials, shirt (emerald) for finished goods |

### Stock structure — Steps 1–5 COMPLETE

#### Step 5 — Stock Out purpose toggle ✅

| Item | Detail |
|---|---|
| Purpose control | Appears only when type = **Out** |
| **Sale** | Lists **finished goods only** — "A finished garment was sold" |
| **Usage** | Lists **raw materials only** — "Raw material used while sewing" |
| Auto-clear | Switching purpose clears an incompatible selected product |
| Reset | Purpose resets to `sale` each time the modal opens |

⚠️ **Raw materials remain reachable on stock-out.** Hiding them would make material usage
unrecordable, defeating decision #5. They are separated by purpose instead.

**Manual sales entry:** spec compliance (orphan‑customer cleanup, `list_unit_price_minor` column, root journal 0–10); runtime‑tested (invalid address → 400, customer count unchanged, no orphan); build exit 0; manifest and OpenAPI sync pass. UI click-through and acceptance tests remain pending.

**Verified:** Sale → 3 garments · Usage → 4 materials · cross-listing blocked.

#### Step 4 — Stock In grouping ✅

| Item | Detail |
|---|---|
| Grouped dropdown | `<optgroup>`: "Raw Materials — supplier delivery" / "Finished Goods — production batch" |
| Unit shown per option | `Lining (20 bundles in stock)` — 3.5 **yards** reads as yards |
| Empty groups omitted | No empty headings when a type has no products |
| Hint text | Appears only when both groups exist |
| Behaviour change | **None** — display grouping only |

**Verified live:** 2 materials + 1 finished good, groups resolved correctly; stock-in
movement accepted for both types. Test data deleted.

⚠️ Dropdown is inside `UiModal` so it renders only when the dialog opens — absent from
SSR by design.

**Error hit and fixed:** `Debug/front-end.md` 008 — missing `function` keyword made
`/movements` return 500. Caught by the dev-server `VITE_ERROR` stack.

#### Step 3 — products list type filter ✅

| Item | Detail |
|---|---|
| Filter chips | All / Raw Materials / Finished Goods, each with a live count |
| Coercion | `productTypeOf()` maps absent/`null` → `finished_good`, matching the DB default |
| Hidden when empty | No filter chips on an empty catalogue |
| Variant editor | `__piecesPerBundle` filtered out so it never looks like a Size/Colour axis |

⚠️ **No API change needed** — `productType` was already returned.

**Verified live:** 4 products created (2 raw, 2 finished); filter counts correct at
2/2/4; page loads `200`.

#### Step 2 — product form ✅

| Item | Detail |
|---|---|
| Type selector | Radio cards: Finished Good / Raw Material, with plain-language hint |
| Dynamic unit dropdown | Finished: pieces, dozens · Raw: pieces, yards, metres, bundles, packs, dozens |
| Optional "pieces per bundle" | Appears only for `bundles`. Explicitly optional — staff may not know |
| Bundle count storage | `products.options` JSON, hidden from the variant UI |
| Watcher | Switching type swaps an invalid unit automatically |
| API persistence | `productType` saved on POST and PUT, **whitelist-validated** |

⚠️ `__piecesPerBundle` is filtered out of variant generation so it never renders as a
Size or Colour selector.

**Verified live:** raw material + bundles + 12-per-bundle saved; type flip works; invalid
type `"HACKED"` correctly rejected to `finished_good`; test data deleted.

#### Step 1 — migration

| Item | Detail |
|---|---|
| Spec `005` rewritten | All 6 open questions answered and locked. Rollback plan added §10 |
| `products.product_type` added | `raw_material` \| `finished_good`, defaults `finished_good` |
| Migration `0001_brainy_jack_power.sql` | Generated **and verified applied** |
| **Bug found and fixed** | `Debug/backend.md` 008 — migration written to the wrong folder |
| Settings default fixed | `DEFAULT 'OpenStock Inc.'` → `'Stockflow'` for future rows |
| Data preserved | 1 user, 1 settings row, login still `200` |
| `0000_*` migrations | ✅ Both untouched |

⚠️ **Important:** this bug also closed a latent rebrand flaw — a deleted settings row
would previously have been recreated as `OpenStock Inc.`

**Remaining steps 6–7:** valuation split → usage card

### Infrastructure

| Item | Detail |
|---|---|
| Dev server | Nuxt 4 on port 3001, D1 local database |
| Rebrand to Stockflow | `OpenStock` gone from all screen-visible code |
| Multi-tenant naming | `settings.businessName` = client name; product name always "Stockflow" |
| Database business name | `Stockflow` — 1 row updated |
| `.gitignore` | Blocks images, Stitch exports, `.playwright-mcp/`, `Research Data/`, env files, database |
| Git branch `stockflow-v1` | Frozen and pushed to GitHub — 113 files, 1 commit, author `Moses` only |
| Git branch `new-client-design` | Current working branch — created from `stockflow-v1` |
| CodeRabbit CLI | Installed; 10 findings reviewed |
| Secret check | 0 images, 0 `.env`, 0 database files in any commit |

### Front-end — foundation

| Item | Detail |
|---|---|
| Dark theme | Full dark token set; verified on 6 pages |
| Collapsible sidebar rail | 264px ↔ 64px, persists, group-icon rule works |
| Mobile drawer | Off-canvas below 1024px; ☰ opens, scrim/✕/Escape/route-change close |
| Tablet layout | Drawer below 1024px; full-width content; rail toggle hidden |
| Desktop unchanged | 1440px verified identical after responsive work |
| Tailwind config bug | `content: []` was killing **all** variant classes — fixed |
| Auth middleware | `/api/_auth` exemption removed; icon route now requires trailing slash |

### CodeRabbit fixes applied (7 of 10)

| Finding | File | State |
|---|---|---|
| Save button contrast | `settings/index.vue` | ✅ `bg-surface`, `hover:bg-gray-200` |
| Dark badge contrast | `products/[id].vue` | ✅ 4× `text-green-800/900` → `text-emerald-400` |
| Auth bypass (security) | `server/middleware/auth.ts` | ✅ `_auth` removed, trailing slash on icon route |
| Broken animation keys | `tailwind.config.ts` | ✅ 5 keys now match kebab-case keyframes |
| `.glass` white bg | `main.css` | ✅ `bg-surface/80` |
| `.hairline-card` white bg | `main.css` | ✅ `bg-surface` |
| Avatar logs out instantly | `AppSidebar.vue` | ✅ confirm tap required |
| Nav group path matching | `AppSidebar.vue` | ✅ uses `isActive()` |
| "OpenStock" in login | `login.vue` | ✅ already fixed by rebrand |
| "Welcome to OpenStock" | `setup.vue` | ✅ already fixed by rebrand |

### Testing

| Item | Detail |
|---|---|
| `Test/front-end/test.md` | 59 passing tests across 6 categories |
| `Debug/front-end.md` | 7 error entries, 6 resolved, 1 open |
| Responsive verification | 390px / 820px / 1440px, 6 pages, no overflow |

### Specs written

| Spec | Purpose |
|---|---|
| `Specs/front-end-visual/001` | Dark reskin and collapsible nav |
| `Specs/front-end-visual/002` | Collapsible sidebar rail |
| `Specs/front-end-visual/003` | Dashboard surfaces, charts, primitives |
| `Specs/front-end-visual/004` | Inventory Health gauge + movements table — **not built** |
| `Specs/backend/web-to-inventory-sync.md` | Website ↔ inventory communication plan |

### Decisions made

| Decision | Detail |
|---|---|
| WooCommerce | **Struck out.** Client dropped it over WordPress plugin problems |
| New website | **Next.js**, separate repo |
| Payments | **Paystack first.** Flutterwave deferred unless foreign-currency settlement is needed. Both take international cards; Paystack 3.9% + ₦100 international, 1.5% + ₦100 local |
| WhatsApp orders | **Manual entry by staff.** Automation deferred to P3 |
| Currency model | **Multi-currency.** `settings.currency` is only the default; each order stores its own |
| Stock structure | **Two-stage** — raw materials (IN only) and finished goods (IN and OUT). Spec `005` |
| Quantity + measurement | **Two fields, one sentence.** `quantity 3.5` + `unit 'yards'`. Never one ambiguous number |
| Storefront location | **Separate GitHub repo.** Stockflow is sold to many clients; her website is not |
| Website per client | **One per client.** The API key identifies the tenant — no domain lookup |
| Storefront database | **None.** Stateless. No customers, orders or products duplicated |
| Storefront stack | Next.js + Tailwind + shadcn + `zod` only. **`pg` / `drizzle-orm` / `better-auth` dropped** |
| Order flow | Storefront **POSTs directly** to Stockflow. No polling |
| Payment | Storefront → Paystack. **Stockflow never touches card data** |
| Worldwide pricing | **Local prices per currency**, not live FX conversion |

---

## 🔄 In Progress

Nothing. Clean state — no half-finished work carried between steps.

---

## 🎯 Working On Now

Nothing active. Manual sales entry implementation, spec compliance, build, and API gates are complete (see ✅ Done). UI click-through and acceptance tests remain pending. Next focus is B7 Cloudflare deploy, then B3 R2, then B5 Paystack, B1 multi-tenancy, and the test suite.

---

## ✅ Step 11 — Media dashboard COMPLETE

Built `/media` plus the `product_media` table and API.

**Schema**
- Migration `0002_cheerful_tombstone.sql` — purely additive (`CREATE TABLE` + 3
  `CREATE INDEX`). `0000_*` untouched.
- Copied to `server/database/migrations/` and appended to that folder's journal.
  NuxtHub reads `.data/hub/database/migrations/`, which syncs from there.
- `visibility` (`public` / `private`), `kind` (`image` / `video`), `position`,
  `status`, `r2Key`, `deletedAt`.

**API** — `server/api/media/`
`index.get.ts` (scope + grouping + search) · `index.post.ts` · `[id].patch.ts` ·
`[id].delete.ts` (soft) · `[id]/restore.post.ts` · `[id]/purge.post.ts` ·
`reorder.post.ts`

No new dependencies. Validation follows the existing `readBody` + `createError`
convention; `zod` was checked and is not installed, so it was not used.

**Page** — `app/pages/media/index.vue`, sidebar link under Catalog

| Requirement | Status |
|---|---|
| Storefront / Internal / Trash tabs | Done |
| Nothing is lost on delete | Soft delete; R2 object untouched; Restore works |
| Replace never overwrites | `r2Key` derives a fresh media id per upload |
| Internal can never be published | `private` → `public` returns **403**; no promote UI |
| Demote is allowed | `public` → `private` returns **200** |
| Permanent delete is guarded | Requires typing the exact product name |
| Empty library is usable | Falls back to all products with an Add tile |

**Bugs found and fixed while building** — see `Debug/front-end.md` 010.
Product names were white-on-white, the video tile and Main badge were invisible,
and the delete-forever button collapsed to 8×8 because `lucide:trash-x` does not
exist. Root cause for the first three: this repo **inverts** the Tailwind gray ramp
(`gray-900` is white), so `bg-white` must never be used for a card.

**Not built — deliberately**
- Direct file upload. Needs the Cloudflare R2 bucket; the paste-a-URL path works now.
- R2 object deletion on purge. Endpoint returns `r2Purged: false` rather than
  pretending. Lifecycle rules must be configured when R2 is connected.

**Test data:** cleared. `product_media` has 0 rows; the 8 products are intact.

### ✅ Run 9 — four new pages (2026-10-14)

| Page | Data | State |
|---|---|---|
| `/inventory` | **real** — 867 units, ₦1,048,700, 8 products | Complete |
| `/analytics` → Inventory tab | **real** | Complete |
| `/analytics` → Sales / Orders tabs | none until B4 | Honest empty state |
| `/orders` | none until B4 | Honest empty state |
| `/customers` | none until B4 | Honest empty state |

> **Historical note:** this table records Run 9. B4 closed 2026-10-25; `/orders`,
> `/customers` and the Sales/Orders analytics tabs now read live data.

New API: `server/api/inventory/index.get.ts`. Designed against the Stitch screens
(`ella_inventory`, `ella_customers`, `ella_analytics`). ⚠️ No Stitch design exists
for Orders, so it was built on the same design system.

Nav changed: `/purchases` + `/returns` removed (client decision), Analytics merged
from 3 routes into one tabbed page. **11 real links, zero dead.** Closes F1.

⚠️ Orders and Customers deliberately call **no API** and show **no invented rows** —
those tables do not exist. Each states plainly it fills once order storage lands.

⚠️ Stitch's "Create purchase order" button was **not** built; Reorder belongs to the
purchase flow the client removed.

### ✅ Run 10 — Drag-and-drop upload + client-side compression (2026-10-15)

**This closes the demo blocker:** staff drop a photo on a product and it reaches
the storefront feed. No links, no Cloudflare account.

| Piece | File | State |
|---|---|---|
| `media_blobs` table | `server/database/schema.ts`, migration `0003` | Done, cascade verified |
| Upload endpoint | `server/api/media/upload.post.ts` | Done, 200 verified |
| Byte serving | `server/api/media/file/[id].get.ts` | Public 200 / private **404** |
| Public catalogue feed | `server/api/public/products/index.get.ts` | 4 products, zero leakage |
| Drag-and-drop UI | `app/components/MediaUploader.vue` | Verified in browser |
| WebP compression | `app/composables/useImageCompress.ts` | **29.53 MB → 1.263 MB** |

**Flow:** drag photo → browser compresses to 1600px WebP → `POST /api/media/upload`
→ bytes into `media_blobs` → served at `/api/media/file/<id>` → appears in
`/api/public/products`.

⚠️ **Demo-grade storage, not production.** Bytes sit in D1. The R2 swap is
contained: `product_media` is metadata-only in both worlds and the storefront
only ever uses `/api/media/file/<id>`. See `question.md`.

⚠️ **Production D1 caps a value near 2 MB** and local miniflare does not enforce
it, so an oversized *direct* upload would pass locally and fail on deploy. Normal
uploads are safe because compression runs first.

⚠️ The dev server was OOM-killed repeatedly (67 Mi free). Several test steps
returned `fetch failed` from infrastructure, not app faults.

### ✅ Run 11 — Numeric validation, all four layers (2026-07-17)

Client hit `item.costPrice?.toFixed is not a function` → **500 on /products**.
One row had `cost_price = ''` (TEXT) in a REAL column. Full write-up:
`Debug/error-finding.md` and `Debug/backend.md` 015.

| # | Layer | File |
|---|---|---|
| 1 | Shared formatters — 14 raw `.toFixed()` replaced | `app/utils/format.ts` |
| 2 | API coercion + validation — 4 endpoints | `server/utils/numbers.ts` |
| 3 | Form validation | `app/utils/validation.ts` |
| 4 | Repair existing data | `migrations/0004_repair_numeric_text.sql` |

**Duplication removed while fixing:** 4 identical `formatMoney` → 1 shared
helper; 2 copies of the margin calculation → 1 `priceFromMargin`; validation
duplicated across 4 endpoints → 1 `assertProductNumbers`.

⚠️ **A worse bug found while fixing:** `movements` did
`currentStock + quantity`, and JavaScript **concatenates** when one side is a
string — `39 + ''` is `"39"`, which SQLite stores as TEXT in an INTEGER column.
That corrupts the **stock ledger**, not just a display field. Now validated
before any arithmetic.

⚠️ **Layer 4 was not optional** — without repairing the `Razor` row the page
stays broken no matter how good the code is.

**Verified:** `/products` 500 → **200**; `""`, `"abc"`, `"1,000"`, `-5` all
rejected with clear messages; numeric strings still accepted; 0 bad numeric rows
remain.

### ✅ Run 12 — Demo → production cleanup (2026-10-17)

**`DATA-FLOW.md` created** — the map of which screens feed live data, which are
shells, and how the tables connect.

| Screen | Before | After |
|---|---|---|
| `/analytics` | **no `useFetch` at all** — every figure hardcoded `0` | ✅ reads `/api/inventory` |
| `/orders`, `/customers` | visible in nav, showing zeros | ✅ hidden from nav (`hiddenUntilData`) |
| `/auth/login` | **showed `demo@demo.com / 12345678` to any visitor** | ✅ banner removed |
| `NUXT_PUBLIC_DEMO` | set in `.env` | ✅ removed from `.env` + `.env.example` |
| `public.demo` in `nuxt.config.ts` | present | ✅ removed |
| `/settings` seed/clear | visible | ✅ already dev-only (`v-if="isDev"`) |

⚠️ **The login page was leaking real credentials.** The banner rendered
`demo@demo.com / 12345678` to every visitor because `NUXT_PUBLIC_DEMO` was set.
Found while auditing, not by the demo.

⚠️ **The analytics page was a lie.** Its script ended at the TypeScript
interfaces — the `useFetch` calls and computed properties were missing, so every
number was a hardcoded `0` behind a finished-looking layout. It now reads
`/api/inventory` and renders the same figures as `/inventory`.

⚠️ **Three pages 500'd during this work:** `settings` is `Settings | null` until
the fetch resolves, and the first render is server-side, so `settings.currency`
threw *"Cannot read properties of null"*. Fixed with a null-safe `currency`
computed in each page.

**Verified:** all 13 routes → **200**; nav shows 10 live links, no shells;
analytics renders `101,498,700` / `913` matching the API exactly;
**production build passes** with 0 errors.

### ✅ Run 13 — Test suite configured (2026-10-17)

**Manifest-driven.** `testkit.manifest.ts` describes the Stockflow domain; every
test layer is derived from it. Built from the real schema, routes, screens and
auth rules — **not** the generic template.

| Artefact | Purpose |
|---|---|
| `testkit.manifest.ts` | 10 entities, 102 fields, 50 API operations, 13 screens, 50 invariants |
| `stryker.conf.json` | Mutation testing over the three rule-bearing files |
| `vitest.config.ts` | 4 layers, e2e excluded, property defaults |
| `playwright.config.ts` | Chromium + Pixel 7, trace on first retry |
| `openapi.json` | 36 paths / 52 operations, **generated from the real route table** |
| `tests/fixtures/property-config.ts` | fast-check settings + generators from the manifest |
| `tests/e2e/helpers/axe.ts` | axe — **fails on serious/critical only** |
| `k6/smoke.js` | thresholds read from `nonFunctional`, not hardcoded |
| `Test/contracts/traceability.md` | every invariant → its test id, with status |
| `scripts/check-openapi-sync.ts` | proves the spec still matches the served routes |

**Six tools installed:** vitest, fast-check, msw, @playwright/test,
@axe-core/playwright, big-list-of-naughty-strings. Plus @stryker-mutator/core,
stryker and tsx.

**Verified (no tests run):**
- `manifest-lint --strict` → **0 errors, 0 warnings**
- `check-openapi-sync` → **52 operations match the route table**
- `tsc --noEmit` on every new file → **clean**

⚠️ **The template did not match this project and was reconciled, not copied.**
Removed: the `location` entity, the `stock` table, the draft→posted→reversed
movement lifecycle, and the `manager`/`operator` roles. Real roles are
`admin`/`member`/`viewer`. The template's "SKU unique and immutable" is **not**
true here — there is no unique index on any table — so it became `Q-SKU-01`.

⚠️ **5 open questions block test generation** (the blueprint's human gate):
`Q-MONEY-01` (REAL vs kobo), `Q-QTY-01` (fractional stock), `Q-CONC-01` (stock
concurrency), `Q-SKU-01` (SKU uniqueness), `Q-STOCKSRC-01` (balance column vs
ledger). Each changes how tests must be written, so they are asked before the
suite is written rather than after.

### ✅ Run 14 — Roles + customer PII decided (2026-10-17)

**No schema change. No middleware change.** The client rejected "staff can create
but never edit" because she could not correct her own typos — the owner is not in
the shop every day.

| Role | Value in DB | Display label | Access |
|---|---|---|---|
| Owner | `admin` | **Owner** | everything, including users |
| Staff | `member` | **Staff** | read + write everything, not users |
| Viewer | `viewer` | Viewer — *not used by this shop* | read-only, kept in code |

⚠️ **Only the display labels changed.** The stored values, the schema enum, the
`auth.d.ts` type and the middleware are byte-for-byte unchanged. Verified:
`git diff` on `server/middleware/auth.ts`, `server/database/schema.ts` and
`server/types/auth.d.ts` shows no edits from this task.

**Customer PII — the rule that shaped B4:**
staff sees a customer's **name and order history**, but **not phone, email or
address**. The owner sees everything.

⚠️ B4 built this into the schema and API. Contact fields are **absent** from a
staff response, not null or blank — a blank value is indistinguishable from
"we have no phone number" and leaks that it was redacted.

Manifest invariant `INV-X-009`; B4 verification on 2026-10-25 confirmed the
projection, and `Debug/backend.md` 021 records a related search leak: a member
could previously confirm a hidden email or phone through the search filter. The
haystack is now role-aware (members search names only).

### ✅ Run 15 — Exact money, exact quantity, ledger is truth (2026-07-17)

All **five** manifest questions answered and closed. `manifest-lint --strict` now
reports **0 open questions, 0 errors, 0 warnings**.

| Answer | What changed |
|---|---|
| Money → **kobo** | `cost_price_minor` etc. Integer, exact, no float drift |
| Quantity → **milli-units** | `3.5 yards` = `3500`. `2.7` no longer rounds to `3` |
| Concurrency → **atomic UPDATE** | Guard in the WHERE clause, not a read-then-write |
| SKU → **unique, editable** | A typo must be fixable; deleting to fix it would destroy history |
| Balance → **the ledger is truth** | The product form can no longer write stock |

**Migrations `0005` (exact units) and `0006` (backfill opening balances) — both live.**

⚠️ **Migration `0006` fixed a gap that had been there all along.** No product's
balance could be explained by its ledger — 12 of 12 — because opening stock was
never written as a movement. The balances were right; the ledger was incomplete.
Now **12/12 match**.

⚠️ **A silent stock-loss bug was fixed at the same time.** `requireInt` did
`Math.round(2.7)` → `3`. A client typing 2.7 yards lost 0.3 yards with nobody
told. Quantities keep their fraction now.

**The unit lives in the column name; the conversion lives in the column type**
(`server/database/units.ts`). The app still passes and receives plain naira and
whole units — no call site can forget to convert.

⚠️ **7 raw SQL sites bypass the column type** and had to be divided back out
(`SUM(cost_price_minor * stock_quantity_milli) / 100000.0`). Missing one would have
shown a valuation **100,000× too large**. Each is marked with a comment.

**Concurrency proven, not assumed:**
```
2 parallel issues of 2.25 units against a balance of 2.25
  A → 409 rejected      B → 200, newStock = 0
  final balance 0, never negative, ledger explains it
Repeated 5 times → 5 passed, 0 failed
```

### ✅ Run 16 — Tax removed (2026-10-23)

The client does not charge tax. Removed end to end, with **no data loss**.

| Layer | What changed |
|---|---|
| Schema | `taxes` table, `products.tax_id`, `product_variants.tax_id`, relations and types removed |
| API | `GET/POST /api/taxes`, `PUT/DELETE /api/taxes/:id` deleted; product/variant endpoints no longer read or write tax |
| UI | `/taxes` page and Settings "Tax Rules" card deleted; product + variant forms lost their tax selectors |
| Dev routes | `__migrate`, `__clear`, `__seed` updated — they imported `taxes` and would have broken the build |
| Manifest | Tax entity, `INV-TAX-001/002`, 4 API routes and the `/taxes` screen removed |

**Migration `0007_remove_tax` is live locally.**

⚠️ **The first draft would have deleted data.** `PRAGMA defer_foreign_keys` does
not stop `ON DELETE CASCADE`, and production D1 enforces foreign keys. Rebuilding
`products` would have silently wiped variants, media, movements and price
history. The shipped migration snapshots every child table, rebuilds the parents,
then restores the children.

Verified on copies with foreign keys **ON** and **OFF**:

```
12 products · 2 variants · 21 movements · 7 media rows
valuation ₦373,000 (37,300,000 kobo / 912,000 milli)
0 foreign-key violations · 0 leftover backup tables
```

Applied to the live local DB atomically and recorded in `_hub_migrations`.

**Docs updated:** `Debug/backend.md` 017, this file, `question.md`,
`Test/front-end/test.md`, `Test/contracts/traceability.md`, `database.md`,
`BACKEND-ROADMAP.md`, `README.md`, `Specs/backend/web-to-inventory-sync.md`.

### ✅ Run 17 — B4 sales backend COMPLETE (2026-10-25)

The sales half now exists end to end. Migration `0008_sales_structure` is applied
locally: **8 tables** — `customers`, `addresses`, `orders`, `order_items`,
`payments`, `returns`, `return_items`, `discounts`.

| Layer | What changed |
|---|---|
| Schema | 8 tables + relations + indexes; money/quantity/percent custom types reused |
| Shared logic | `server/utils/sales.ts` — customer/address resolution, totals, stock posting, ledger restore, aggregates, idempotent create |
| Orders API | list + stats, create, detail, status update. Stock deducts only at `paid`/`fulfilled`/`closed`; cancel writes a `return` movement |
| Customers API | list + segments, detail, admin-only edit; `member` responses omit `email`/`phone`/address keys entirely |
| Addresses API | CRUD under `/api/customers/:id/addresses`; one default, promoted on delete |
| Dashboard | stats + charts read `orders`/`order_items`/`payments`; Sales and Orders tabs now real |
| UI | `/orders`, `/customers`, `/analytics` wired to live APIs; nav no longer hides Orders/Customers. Lists/filters only — no order form or detail/status actions |

**Verified over HTTP:**

```
paid order SF-261025-53775F   Royal Gown qty 2 → stock 10 → 8
externalId retry              201 then 200 created:false, stock deducted once
2 parallel PUT paid           one 200, one 409, one out movement, stock 5 → 4
cancel SF-261025-7B3ACA       return movement 4 → 5, aggregates reset
paid → fulfilled → closed     all accepted
address create                isDefault true cleared the previous default
qty 999                      409 with unavailable[], no order written
member login                  customer keys: id, name, orderCount, totalSpent,
                              firstOrderAt, lastOrderAt, segment — no PII
```

⚠️ **Two real bugs fixed:**

1. A raw `Date` inside a Drizzle `sql` template bypasses type encoding, and D1
   rejects objects (`D1_TYPE_ERROR`). `COALESCE(first_order_at, ${now})` now
   passes unix seconds. See `Debug/backend.md` 018.
2. Two parallel `PUT paid` requests could both post stock; the losing payment
   batch then restored the winner's deduction, leaving a paid order with net-zero
   stock. The transition now claims the order atomically
   (`UPDATE … WHERE status = ? RETURNING`), and payment status/amount are
   validated before any order is written. 2 parallel requests → one 200, one
   409, one `out` movement. See `Debug/backend.md` 020.

⚠️ **Build passes.** `npm run build` exit 0. `npx nuxi typecheck` is broken in this
environment (auto-installs TypeScript 7 + vue-tsc 3, `./lib/tsc` export missing),
so the build remains the verification gate.

**Docs updated:** this file, `Debug/backend.md` 018/020/021, `error handling.md`,
`BACKEND-ROADMAP.md`, `DATA-FLOW.md`, `Test/contracts/traceability.md`,
`testkit.manifest.ts`, `openapi.json`.

⚠️ The test suite still has **0 automated tests of 70 invariants**. The HTTP
checks above are manual; `npm run test:manifest` validates the manifest only.

### ✅ Run 19 — Variant stock ownership + raw materials (2026-10-26)

Migration `0009_variant_stock_ownership` moved parent opening stock onto each
product's first variant and zeroed the parent. Variant products now own their
stock; the parent is a container and keeps only default pricing.

| Layer | What changed |
|---|---|
| Stock engine | `server/utils/stock.ts` — effective stock is `COALESCE(SUM(variant.stock_quantity_milli), products.stock_quantity_milli)`; `applyStockChange` and `postStockCount` own every write |
| APIs | Movement create accepts `variantId`; new `POST /api/movements/stock-count`; product create/edit and variant edit post stock deltas as movements; deleting a referenced variant returns **409** |
| Read paths | Dashboard stats/charts, `/api/inventory`, low-stock notifications and the product list all use effective stock |
| UI | `/raw-materials` page + sidebar link; variant selector on movements; product list shows variant price ranges and **value at cost**; Financials stays visible as new-variant defaults; stock/low-stock fields stay per-variant |
| Docs/contracts | Manifest and OpenAPI updated for stock-count and `/raw-materials`; stock spec added |

**Verified:**

```
simple product opening 2.5        aggregate 2.5
variant product opening 3 + 5     aggregate 8, parent 0
variant in/out                    movements + effective balance correct
stock count                       absolute count -> delta adjustment
referenced variant delete         409
```

**Browser:** a two-variant product rendered `100.00 – 120.00 ₦` cost,
`150.00 – 180.00 ₦` price and `560.00 ₦` value; a one-variant product rendered
`10,000.00 ₦` / `15,000.00 ₦` / `50,000.00 ₦`; the edit modal showed name, SKU,
current stock, cost, selling price and low-stock fields without clipping, plus
the Financials defaults note and the per-variant inventory note.

⚠️ `/products/[id]` still reads the parent cost, price and stock. For a variant
product it can therefore show zero; the list and edit form are correct. This is
the remaining variant UI gap.

⚠️ The browser pass logged the existing sidebar hydration mismatch and the
`Toast system not initialized` warning. Neither is caused by the variant list
change; both predate this run.

### Icon audit — RESOLVED (`Debug/front-end.md` 011)

30 invalid Lucide v3 names fixed across 17 files (`loader-2` → `loader-circle`,
`alert-circle` → `circle-alert`, `alert-triangle` → `triangle-alert`,
`check-circle` → `circle-check`, `bar-chart-2` → `chart-column`,
`circle-help` → `circle-question-mark`, `home` → `house`, `code-2` → `code-xml`,
`columns`/`rows` → `columns-3`/`rows-3`, `monitor-heart` → `heart-pulse`).

`180` distinct icon names now resolve; `58/58` verified rendering in-browser.

⚠️ `lucide:badge-naira` does not exist — **Lucide has no Naira glyph.** NGN now uses
`lucide:banknote`.

⚠️ The first audit scanned only `.vue` and wrongly reported two `.ts` composables as
clean. Audit all file types that can hold an icon name.

---

## ⏭ Next

### ✅ Build steps — ALL COMPLETE

| Step | Work | State |
|---|---|---|
| ✅ 1–5 | Migration, product type, units, forms, filters, movements | Done |
| ✅ 6 | Valuation split + monthly review | Done |
| ✅ 7 | Material usage | Done (removed as duplicate of the usage card) |
| ✅ 8 | Recent Stock Movements table | Done |
| ✅ 9 | Inventory Health gauge | Done |
| ✅ 10 | Overview header — search, notifications, breadcrumbs, 007 fix | **Done** (fix verified on screen; only the log entry needs closing) |
| ✅ 11 | `/media` dashboard — `product_media`, tabs, drag/drop upload, compression | **Done** |
| ✅ 12 | `/inventory` · `/orders` · `/customers` · `/analytics` | **Done** |

⚠️ **This list is historical.** The DB now holds **8 products**, not 0, so future
schema changes carry real data risk and need additive migrations.

### 🚧 Currently building

Nothing active. Manual sales entry is implemented and build-verified
(`Specs/backend/manual-sales-entry.md`); UI click-through and acceptance tests
remain pending. Next: **B7 — deploy to Cloudflare**, B3 (R2), B5 (Paystack), B1
(multi-tenancy), then the test suite.

Remaining known gap: `/products/[id]` is not yet variant-aware for price and
stock (the list and edit form are).

### Operational

- **Free memory before running the server.** Nuxt dev needs ~1.5GB. Running it alongside
  n8n and autonova exhausted RAM and caused module compile timeouts (`Debug/backend.md` 009)

### Backlog — front-end

9. **Inventory Health gauge.** Spec `004` written. Needs metric choice: A (5
   placeholders), B (3 real metrics), C (hybrid)
10. **Recent Stock Movements table.** Six columns; data available now
11. **Overview header** — search modal, notifications, mobile button fix
12. **Fix `Debug/front-end.md` entry 007** — header cramped at 390px. OPEN
13. **Manual order form + sales detail screens.** `POST /api/orders` and the
    read/update APIs are verified, but staff cannot create an order, open order
    detail, mark paid/cancel, or create/edit a customer from the UI yet. See
    `Specs/backend/web-to-inventory-sync.md` Phase 2. OPEN

### Authoritative documents

| Document | Purpose |
|---|---|
| **`stockflow-storefront-architecture-v2.md`** | ⭐ **THE storefront build document.** Supersedes both older files |
| `database.md` | Platform, schema reality, tenancy decision |
| `Specs/backend/web-to-inventory-sync.md` | API contract |
| `stockflow-storefront-architecture.md` | ⚠️ **SUPERSEDED** — contains types that don't exist |
| `Specs/backend/storefront-architecture.md` | ⚠️ **SUPERSEDED** — describes a rejected media design |

### Backlog — backend

13. ~~**Phase 1 — `customers`, `orders`, `order_items` tables.**~~ ✅ done in B4
14. ~~**Phase 2 — `/orders`, `/customers` pages**~~ ✅ done in B4. The pages
    list and open live API data; a **manual order form is still not built** —
    order creation is API-only for now.
15. **Phase 3 — `/api/public/*` behind an API key** 🟢 **~1 hr, needs B4 (now done).**
    The products table already works, so this **unblocks website building immediately**
16. **Phase 4 — Paystack webhook** with signature verification + idempotency
17. **Phase 5 — Next.js storefront** — separate repo, `Specs/backend/storefront-architecture.md`

---

## ⚠️ Open Questions

### Answered and locked — no longer blocking

| # | Question | Answer |
|---|----------|--------|
| 1 | Gauge metric set | **Hybrid** — 1 real score + placeholders |
| 2 | Lining colour | **Variant** |
| 3 | Pieces per bundle | **Preset + free entry**, unknown is fine |
| 4 | Batch tracking | **No** |
| 5 | Labour cost | **Removed** — profit = selling − cost |
| 6 | Material OUT | **Yes, manual entry** |
| 7 | Material → dress link | **No** |
| 8 | Valuation | **Split** into two cards |
| 9 | Revenue chart exclusion | **N/A** — no revenue chart exists |
| 10 | Payments | **Paystack first**, Flutterwave deferred |

### Storefront & sales decisions (answered 2026-10-17)

| # | Question | Answer |
|---|----------|--------|
| 2 | Shipping charged or free above a threshold? | **FREE SHIPPING.** No charge for now; can be added later. |
| 3 | Fixed prices or negotiated by DM? | **FIXED PRICES.** Negotiation can be added later as an override. |
| 4 | Delivery, pickup or both? | **BOTH.** |
| 5 | Where do product images live? | **D1 `media_blobs` now**, Cloudflare R2 after the demo. Metadata stays in `product_media`; the storefront only uses `/api/media/file/:id`. |
| 7 | Storefront repo name and location? | **Later** — the client provides it when the storefront is connected. |
| 8 | Hold foreign currency, or NGN settlement? | **NGN + Paystack only.** Flutterwave later; no currency holding in Stockflow. |
| 9 | Local prices — one table or per-currency override? | **One price, no extra table.** `products.selling_price` is the only price. |
| 10 | Customer accounts on the site? | **No accounts for now.** Accounts can be added later on the storefront, not in Stockflow. |
| 11 | Abandoned cart recovery needed? | **YES** — lives on the storefront side, not as a Stockflow table. |
| 12 | Blog or content on the site? | **YES** — the storefront needs its own database. |

### Still open — implementation

| # | Item | State |
|---|------|-------|
| 6 | `viewer` role | **Decision:** viewer is not part of the product; owner/staff only. **Code still enforces admin/member/viewer** — implementation mismatch remains. |

---

## 📌 Standing Rules

- **`stock_movements` is the only stock ledger.** Never a parallel counter.
- **Money as integer minor units** (kobo), never floats.
- **Migrations are additive.** Never edit `0000_*` files — the local D1 has them applied.
- **Never hardcode a business name** in UI. It comes from `settings.businessName`.
- **Run `git status migrations/` before any commit** to confirm no existing migration was edited.
- **Never push without asking.** `--force` only to `stockflow-v1`.
- **Update this file after every step.** The next task goes in *Next* before it starts.