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