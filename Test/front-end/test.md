# Front-End Test Log

Running record of every front-end test carried out, grouped by the area touched.
Newest entries appended to the bottom of each section.

Test environment: `http://172.24.82.124:3001` (WSL host IP — changes on WSL restart).
Account: `adeyemoses089@gmail.com`. Database: local D1, 1 user, 0 products.

---

## 1. Server & Build Health

| # | Test | Expected | Result | Notes |
|---|------|----------|--------|-------|
| 1.1 | `npx nuxi dev` boots and binds port | Listening on `0.0.0.0:3001` | PASS | |
| 1.2 | `GET /auth/login` unauthenticated | `200` | PASS | |
| 1.3 | `GET /products` unauthenticated | `302` to login | PASS | |
| 1.4 | `GET /api/auth/check` | `200` | PASS | |
| 1.5 | `GET /api/products` unauthenticated | `401` | PASS | |
| 1.6 | `POST /api/auth/login` with valid creds | `200` | PASS | |
| 1.7 | `GET /` with valid session | `200`, renders Overview | PASS | |
| 1.8 | Dev-server log free of compile errors | No Vue/Vite errors | PASS | Only `error-component.mjs` filename match — not an error |
| 1.9 | Tailwind variant classes emitted to CSS | `sm:` `md:` `lg:` `xl:` present | PASS | Verified in built CSS |

---

## 2. Dark Theme & Design Tokens

| # | Test | Expected | Result | Notes |
|---|------|----------|--------|-------|
| 2.1 | Page background renders dark | `#0E0E0E` family, not white | PASS | Verified in Overview, Products, Categories, Suppliers, Movements, Settings |
| 2.2 | `main.css` actually loads | Tailwind utilities present | PASS | Required `tailwindcss.cssPath` in `nuxt.config.ts` |
| 2.3 | Card surfaces read as raised dark panels | `bg-surface`, 1px hairline border | PASS | |
| 2.4 | Primary/secondary button contrast | Readable on dark | PASS | |
| 2.5 | Modal backdrop darkens content | `rgba(0,0,0,0.7)` | PASS | Computed-value check, not eyeballed |
| 2.6 | Native `<select>` readable on dark | Dark bg, light text | PASS | Computed-value check |
| 2.7 | Date/time input controls themed | Dark, no white popover | PASS | |
| 2.8 | Chart.js grid/axis colours dark | No light gridlines | PASS | Defaults set in `chartjs.client.ts` |

---

## 3. Collapsible Sidebar Rail (Desktop)

| # | Test | Expected | Result | Notes |
|---|------|----------|--------|-------|
| 3.1 | Rail expanded on desktop | `264px` | PASS | |
| 3.2 | Click rail toggle collapses | `64px` | PASS | |
| 3.3 | Content column follows rail width | `536px` → `736px` | PASS | Margin tracks rail |
| 3.4 | Rail toggle expands again | `264px` | PASS | |
| 3.5 | Collapsed state persists across reload | Stays `64px` | PASS | localStorage `ella-sidebar-collapsed` |
| 3.6 | Clicking group icon expands rail **and** opens group | `64px` → `264px` + group open | PASS | No ambiguous state |
| 3.7 | Active group auto-opens on direct URL / refresh | Group visible | PASS | |
| 3.8 | Active-group highlight follows route | Correct group lit | PASS | |
| 3.9 | Admin-only child hidden for non-admin | `Users` hidden | PASS | |

---

## 4. Mobile & Tablet Responsiveness

Breakpoint rule: below `1024px` (`lg`) the sidebar is an off-canvas drawer and the
content column takes the full viewport width. `1024px` and up keeps the fixed rail.

Viewports tested: `390×844` (phone), `820×1180` (tablet), `1440×900` (desktop).

### 4a. Mobile 390×844 — drawer

| # | Test | Expected | Result | Notes |
|---|------|----------|--------|-------|
| 4.1 | Drawer hidden on load | `x = -264` | PASS | |
| 4.2 | Content full width | `margin-left: 0px` | PASS | |
| 4.3 | Hamburger button visible | ☰ present | PASS | |
| 4.4 | Hamburger opens drawer | `x: -264 → 0`, scrim appears | PASS | |
| 4.5 | Scrim visible while open | `bg-black/70` overlay | PASS | |
| 4.6 | Background scroll locked while open | `overflow: hidden` on `<html>` | PASS | |
| 4.7 | Tap scrim closes drawer | `x → -264`, scrim gone | PASS | |
| 4.8 | ✕ button closes drawer | `x → -264` | PASS | |
| 4.9 | Escape closes drawer | `x → -264` | PASS | |
| 4.10 | Tap nav link navigates **and** closes | Path changes + drawer closed | PASS | Explicit `@click` + route watcher |
| 4.11 | Drawer always fully expanded (no icon rail) | `264px` width | PASS | Icon rail is not a usable touch target |
| 4.12 | Close button hidden on desktop | `lg:hidden` | PASS | |

### 4b. Tablet 820×1180

| # | Test | Expected | Result | Notes |
|---|------|----------|--------|-------|
| 4.13 | Drawer hidden on load | `x = -264` | PASS | |
| 4.14 | Content full width | `margin-left: 0px` | PASS | |
| 4.15 | Hamburger opens / Escape closes | `0` ↔ `-264` | PASS | |
| 4.16 | Rail toggle hidden on tablet | Not visible | PASS | |
| 4.17 | Quick-action buttons still shown | `In / Out / Product` visible | PASS | `hidden md:flex` |

### 4c. Header at small widths

| # | Test | Expected | Result | Notes |
|---|------|----------|--------|-------|
| 4.18 | Breadcrumbs show current page only | Parent crumbs hidden | PASS | `hidden sm:flex` |
| 4.19 | Quick actions hidden on phone | Not visible at 390px | PASS | Prevents overflow |
| 4.20 | Notification dropdown clamped to viewport | Fits 390px | PASS | `w-[min(20rem,calc(100vw-2rem))]` |

### 4d. Horizontal overflow — all pages at 390px

| # | Page | Expected | Result |
|---|------|----------|--------|
| 4.21 | `/` | No page-level X overflow | PASS |
| 4.22 | `/products` | No page-level X overflow | PASS |
| 4.23 | `/categories` | No page-level X overflow | PASS |
| 4.24 | `/suppliers` | No page-level X overflow | PASS |
| 4.25 | `/movements` | No page-level X overflow | PASS |
| 4.26 | `/settings` | No page-level X overflow | PASS |

Method: `document.scrollWidth` compared against `window.innerWidth`. All pages
returned `390 == 390`.

### 4e. Wide tables on mobile

| # | Test | Expected | Result | Notes |
|---|------|----------|--------|-------|
| 4.27 | Products table scrolls, does not break page | `549px` table inside `overflow-x-auto` | PASS | |
| 4.28 | Suppliers / Movements tables same | Contained scroller | PASS | |

### 4f. Desktop unaffected by responsive work

| # | Test | Expected | Result | Notes |
|---|------|----------|--------|-------|
| 4.29 | Desktop rail expanded | `264px`, content `264px` | PASS | |
| 4.30 | Desktop rail collapsed | `64px`, content `64px` | PASS | |
| 4.31 | Hamburger hidden on desktop | Not visible | PASS | |
| 4.32 | Rail toggle visible on desktop | Visible | PASS | |
| 4.33 | No drawer/scrim on desktop | None | PASS | |

---

## 5. Screenshots Captured

All under `Clients Review/` and the repo root.

| # | File | Viewport | Shows |
|---|------|----------|-------|
| 5.1 | `resp-1440-desktop.png` | 1440×900 | Desktop, rail expanded |
| 5.2 | `resp-1440-desktop-after.png` | 1440×900 | Desktop after rail round-trip |
| 5.3 | `resp-390-mobile-closed.png` | 390×844 | Drawer hidden, full-width content |
| 5.4 | `resp-390-mobile-drawer.png` | 390×844 | Drawer open with scrim |
| 5.5 | `resp-390-products-table.png` | 390×844 | Wide table on phone |
| 5.6 | `resp-820-tablet-closed.png` | 820×1180 | Tablet, drawer hidden |
| 5.7 | `resp-820-tablet-drawer.png` | 820×1180 | Tablet drawer open |

The 12 Stitch design exports are in `Clients Review/` as
`01 - Ella - …` through `12 - Ella - …`.

---

## 6. Known Gaps — Not Yet Tested

Recorded so nothing is silently assumed to pass.

| # | Gap | Why | Status |
|---|-----|-----|--------|
| 6.1 | Overview header (breadcrumbs polish, command-search modal, notifications dropdown) | Not built yet | TODO |
| 6.2 | Inventory Health arc gauge | Not built yet | TODO |
| 6.3 | Full recent-movements table | Only "Recent Activity" list exists | TODO |
| 6.4 | Toast / notification visuals | Never visually reviewed | TODO |
| 6.5 | Nine pending routes (`/inventory`, `/purchases`, `/orders`, `/customers`, `/returns`, `/analytics/*`) | Pages do not exist | TODO |
| 6.6 | `ella_users` screen | Stitch export missing (12 of 13 delivered) | TODO |
| 6.7 | Non-admin role | Only one admin account exists | Blocked |
| 6.8 | Real data states (tables with rows, charts with series) | DB holds 0 products by decision | Blocked |
| 6.9 | Cross-browser (Firefox, Safari, iOS Safari) | Only Chromium tested | TODO |
| 6.10 | Production build (`npm run build`) | Only dev server exercised | TODO |
---

## Run 7 — `/media` (2026-10-12)

Dev server `http://localhost:3001`, Chromium, 800×600. Admin session.

| # | Check | Result |
|---|---|---|
| 7.1 | `/media` loads | 200, title "Stockflow" |
| 7.2 | Empty library shows all products with an Add tile | Pass — was a dead end before the fix |
| 7.3 | Add media by URL (Storefront) | Pass — thumbnail renders, "Main" badge set |
| 7.4 | Add modal blocks submit until a URL is entered | Pass |
| 7.5 | `private` → `public` via API | **403**, message shown |
| 7.6 | `public` → `private` via API | **200** |
| 7.7 | Move to Internal from the UI | Pass — item moves, eye-off action disappears |
| 7.8 | No promote action exists on an internal item | Pass — only delete remains |
| 7.9 | Move to Trash | Pass — thumbnail still present, nothing erased |
| 7.10 | Trash tab shows "Deleted today" + both actions | Pass |
| 7.11 | Restore from Trash | Pass — item returns to Storefront |
| 7.12 | Foreign-key cascade (delete product → media gone) | Pass |
| 7.13 | Console errors on `/media` | 0 |
| 7.14 | Product name legibility | **Failed then fixed** — white-on-white, see Debug 010 |
| 7.15 | Delete-forever button visible | **Failed then fixed** — invalid icon name, see Debug 010 |
| 7.16 | Action bar overlapping filename | **Failed then fixed** — see Debug 010 |

**Not covered:** mobile/tablet breakpoints, Firefox/Safari, non-admin (viewer)
role, direct file upload, R2 purge.

⚠️ Note: 6.1 and 6.8 above are now stale — the header search modal and
notifications dropdown exist and were verified, and the DB holds 8 products.

---

## Run 8 — Icon audit (2026-10-12)

Triggered by: client asked whether icons exist for a modern look.

| # | Check | Result |
|---|---|---|
| 8.1 | Icon library installed | `@nuxt/icon` + `@iconify-json/lucide`, 1694 glyphs |
| 8.2 | Audit all `.vue` for invalid `lucide:*` | 16 files flagged |
| 8.3 | Audit **widened** to `.ts`/`.js` | **2 more files** the `.vue` pass missed |
| 8.4 | Replacement names verified to exist before use | 12/12 confirmed |
| 8.5 | Renames applied | 30 across 17 files |
| 8.6 | Final audit — all file types | **0 broken** of 180 distinct names |
| 8.7 | Icons render in the browser | 58/58 carry a real `mask-image` |
| 8.8 | Console errors after fix | 0 |
| 8.9 | Dashboard spot-check | shirt, warning triangle, truck, scissors, `heart-pulse`, calendar, grid all visible |

⚠️ **Process failure worth remembering:** the first audit scanned only `.vue` and
reported "clean" for two files that were actually broken. The `.vue`-only scope
was the bug, not the icons.

⚠️ `lucide:badge-naira` and `lucide:badge-naira-sign` both **do not exist** — Lucide
has no Naira glyph. NGN now uses `lucide:banknote`.

---

## Run 9 — Inventory / Orders / Customers / Analytics (2026-10-14)

Stitch designs used: `ella_inventory`, `ella_customers`, `ella_analytics`.
⚠️ **No Stitch design exists for Orders** — built on the same design system.

| # | Check | Result |
|---|---|---|
| 9.1 | `/inventory` loads | 200, breadcrumb auto-derives |
| 9.2 | Stats read real data | 867 units, ₦1,048,700, 8 products |
| 9.3 | Table rows + units | 8 rows, units render (`3 dozens`, `5 pieces`) |
| 9.4 | Rows sorted worst-stock first | Pass |
| 9.5 | Status/type filters hit the API | Pass |
| 9.6 | Product name links to `/products/[id]` | Pass |
| 9.7 | `/orders` loads | 200 |
| 9.8 | `/customers` loads | 200 |
| 9.9 | `/analytics` loads with 3 tabs | 200, Sales / Orders / Inventory |
| 9.10 | Inventory tab shows real figures | ₦1,048,700, 867 units |
| 9.11 | Sales + Orders tabs show honest empty state | Pass — no invented rows |
| 9.12 | Sidebar: no Purchases | `hasPurchases: false` |
| 9.13 | Sidebar: no Returns | `hasReturns: false` |
| 9.14 | Exactly one Analytics nav entry | `analyticsEntries: 1` |
| 9.15 | White-on-white text (the media-page trap) | **0 elements** on all 4 pages |
| 9.16 | Icon names valid | 29 referenced, 0 invalid |
| 9.17 | Theme tokens valid | 0 unknown |

**Not covered:** mobile/tablet breakpoints, non-admin role, non-Chromium browsers.

⚠️ Orders and Customers are UI shells. They read from an empty list because the
`orders` / `customers` tables do not exist yet (BACKEND-ROADMAP.md B4). No API is
called and no rows are fabricated.

---

## Run 10 — Drag-and-drop upload + compression (2026-10-15)

| # | Check | Result |
|---|---|---|
| 10.1 | Upload modal opens from a product card | Pass |
| 10.2 | Storefront / Internal choice present | Pass |
| 10.3 | Drop zone names the product | Pass |
| 10.4 | `compressImage` on 3000×3000 noise PNG | **29.53 MB → 1.263 MB** (-96%), WebP, 1600×1600 |
| 10.5 | EXIF orientation applied | `createImageBitmap({ imageOrientation: 'from-image' })` |
| 10.6 | Compression failure falls back to original | Pass — never blocks an upload |
| 10.7 | Server accepts compressed output (1.71 MB) | HTTP 200, created |
| 10.8 | Public file served with no session | 200, byte-identical to upload |
| 10.9 | **Private** file served with no session | **404** — never leaks |
| 10.10 | Public feed excludes raw materials | Pass — 4 finished goods only |
| 10.11 | Public feed leaks no cost / margin / supplier | Pass — all `false` |
| 10.12 | Toast system | Works in browser (`window.$toast` present, renders) |
| 10.13 | All pages still 200 | media, inventory, orders, customers, analytics, products |
| 10.14 | Build errors | 0 |
| 10.15 | Dead code / duplicate constants | None found |

⚠️ **The dev server was OOM-killed repeatedly** during this run (only ~67 Mi free;
`opencode` alone holds ~1.5 GB). Several test steps returned `fetch failed` from
infrastructure, not application faults. On a machine with more RAM this run is
uneventful.

⚠️ One early "compression failed" result was a **broken test fixture** — a
hand-assembled JPEG the browser could not decode. Verified by re-testing with a
real PIL-encoded JPEG before changing any code.

⚠️ **Not covered:** non-Chromium browsers, touch devices, very large multi-file
drops, HEIC from iPhone (Safari-only codec), and a compressed file between
1.5 MB and 2 MB end-to-end through the browser UI.

---

## Run 11 — Numeric validation, all four layers (2026-07-17)

Triggered by the client's `costPrice?.toFixed is not a function` 500.

| # | Check | Result |
|---|---|---|
| 11.1 | `/products` before fix | **500** — one text row killed the route |
| 11.2 | `/products` after fix | **200**, all 12 products render |
| 11.3 | `Razor` row type after repair | `''` (text) → `0.0` (real) |
| 11.4 | Bad numeric rows after migration | 0 across products, variants, movements |
| 11.5 | API `costPrice: ""` | 400 `Cost price must be a number (received "")` |
| 11.6 | API `costPrice: "abc"` | 400, clear message |
| 11.7 | API `costPrice: "1,000"` | 400 — thousands separator is not a number |
| 11.8 | API `costPrice: -5` | 400 `Cost price cannot be less than 0` |
| 11.9 | API numeric **string** `"1000"` | 200 accepted |
| 11.10 | Movement `quantity: ""` | 400 — **would have concatenated the ledger to a string** |
| 11.11 | Movement `quantity: "abc"` | 400 |
| 11.12 | `stock_quantity` type integrity | 0 text rows |
| 11.13 | Duplication audit | 1 `formatMoney`, 0 raw money `.toFixed`, 1 `assertProductNumbers` |
| 11.14 | Server error surfaced in UI | real message shown, not "Failed to save" |
| 11.15 | Compile errors | 0 |

⚠️ **Not covered yet:** Safari/Firefox rendering of the fallback dash, concurrent
writes, and i18n number grouping outside `en-NG`.

⚠️ During this fix two of my own mistakes surfaced — a stale module cache after
renaming exports, and Nitro not auto-importing the new util. Both logged in
`Debug/backend.md` 015. The lesson: **restart the server after changing module
exports**, and prefer explicit imports for critical validation.

---

## Run 12 — Demo → production cleanup (2026-10-17)

| # | Check | Result |
|---|---|---|
| 12.1 | `DATA-FLOW.md` written | Table map + screen status + demo list |
| 12.2 | Every nav page audited for a real data source | 10 LIVE, 3 shells found |
| 12.3 | `/analytics` had a data source | **FAIL → FIXED.** 0 `useFetch`; script ended at the interfaces |
| 12.4 | `/analytics` figures match the API | `101,498,700` / `913` ✅ |
| 12.5 | `/orders`, `/customers` in the nav | Hidden via `hiddenUntilData` |
| 12.6 | Nav links | 10 live, no shells |
| 12.7 | Login page shows demo credentials | **FAIL → FIXED.** `demo@demo.com / 12345678` was rendering to visitors |
| 12.8 | `NUXT_PUBLIC_DEMO` | Removed from `.env` + `.env.example` |
| 12.9 | `public.demo` in `nuxt.config.ts` | Removed |
| 12.10 | Settings seed/clear buttons | Already dev-only (`v-if="isDev"`) |
| 12.11 | All 13 routes | **200** |
| 12.12 | Production build | 0 errors, all deploy artifacts present |

⚠️ **Three pages 500'd** mid-work: `settings` is `Settings | null` until the
fetch resolves, and SSR renders first — so `settings.currency` threw
*"Cannot read properties of null"*. Fixed with a null-safe `currency` computed.

⚠️ Both failures were invisible in the demo because the layouts looked finished
while the numbers behind them were hardcoded zeros.

---

## Run 12 — Exact units, ledger truth, concurrency (2026-07-17)

| # | Check | Result |
|---|---|---|
| 12.1 | `costPrice 1234.56` → DB | `123456` kobo ✓ |
| 12.2 | `sellingPrice 2000.99` → DB | `200099` ✓ |
| 12.3 | `marginPercent 62.5` → DB | `6250` bp ✓ |
| 12.4 | `stockQuantity 39.5` → DB | `39500` milli ✓ |
| 12.5 | `stockMin 2.25` → DB | `2250` ✓ |
| 12.6 | Stored column types | all `integer` ✓ |
| 12.7 | Read back | `1234.56 / 2000.99 / 62.5 / 39.5 / 2.25` — exact ✓ |
| 12.8 | Fractional stock out | `3.5 − 1.25 = 2.25` ✓ |
| 12.9 | Edit product with `stockQuantity: 999` | **ignored** — balance unchanged ✓ |
| 12.10 | Opening stock written as a movement | ✓ `in 3500, 0 → 3500, "Opening balance"` |
| 12.11 | Ledger explains balance, all products | **12/12** after migration `0006` ✓ |
| 12.12 | Dashboard valuation vs raw SQL | `149,870,000 milli` == `₦1,498,700` ✓ |
| 12.13 | **2 parallel issues vs 2.25 balance** | one 200, one **409** ✓ |
| 12.14 | Final balance after the race | `0`, never negative ✓ |
| 12.15 | Race repeated | **5 rounds, 5 passed, 0 failed** ✓ |
| 12.16 | Negative balances anywhere | 0 ✓ |
| 12.17 | `manifest-lint --strict` | 0 errors, 0 warnings, **0 open questions** ✓ |
| 12.18 | Test probe rows | cleaned up ✓ |

⚠️ **The race test only proves one thing:** that the atomic guard refuses the
second write. It does not prove the guard is correct under every interleaving.
A proper test suite (52 invariants) is still unwritten — that is Run 12's
remaining work, and it is the next build.

⚠️ **The dev server was OOM-killed twice** during this run (3.8 GiB host, `java`
alone held 954 MB). Killing `java` and the duplicate Nuxt server freed enough to
finish. Worth knowing before the next long session.

⚠️ One earlier "0 rows inserted" result was **my test harness** breaking the
statement, not a broken migration. Verified the SQL standalone before changing
anything.
