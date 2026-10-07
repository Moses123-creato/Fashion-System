# 001 — Dark Re-skin & Collapsible Navigation

**Area:** front-end-visual · **Status:** complete · **Verified in browser:** yes
**Design source:** Stitch `assets/14132902875125589718` + exported `ella_overview_dashboard/code.html`

---

## 1. Scope

Convert the light-themed app to the approved dark fintech design system
**without touching backend, data, auth or page logic**, and restructure the left
panel into collapsible groups per the approved IA.

**Non-goals:** new pages, new API endpoints, database changes, demo data seeding.

---

## 2. Design decisions

### 2.1 How to darken 23 files with minimal risk

| Option | Approach | Verdict |
|---|---|---|
| A | Rewrite every class to semantic tokens (`bg-surface`, `text-muted`) | Cleanest long-term, ~460 edits across 23 files, high regression risk |
| B | Invert the neutral ramp in `tailwind.config.ts` so existing `bg-white` / `text-gray-900` / `border-gray-200` resolve to dark values | **CHOSEN** — flips every file at once, zero logic risk |

A cleanup pass follows to keep the code readable.

### 2.2 The inverted neutral ramp

Existing class usage maps 1:1 onto the new values, so no markup changes were needed:

| Token | Old (light) | New (dark) | Now used for |
|---|---|---|---|
| `gray-50` | `#FAFAFA` | `#0E0E0E` | page background |
| `gray-100` | `#F4F4F5` | `#131313` | surface-container-low |
| `gray-200` | `#E4E4E7` | `#1F1E1E` | hairline border |
| `gray-300` | `#D4D4D8` | `#2A2929` | strong divider |
| `gray-400` | `#A1A1AA` | `#777575` | faint text / outline |
| `gray-500` | `#71717A` | `#8E8C8C` | muted text |
| `gray-600` | `#52525B` | `#ADAAAA` | secondary text |
| `gray-700` | `#3F3F46` | `#D4D1D1` | strong text |
| `gray-800` | `#27272A` | `#E8E6E6` | near-white text |
| `gray-900` | `#18181B` | `#FFFFFF` | **primary text** |

Card surface `#111111` is exposed as the new `surface` token.

### 2.3 The `white` token — a bug that was caught and fixed

The first attempt set `white: '#111111'` so `bg-white` became the card colour.
**This broke 21 `text-white` usages** — brand name, "Overview" and button labels
rendered near-black on near-black and became invisible.

**Correction:** `white` stays real `#FFFFFF` so `text-white` keeps meaning
"primary text"; cards moved to a dedicated `surface` token. A mechanical pass
replaced `bg-white` → `bg-surface` (59 occurrences, 18 files) and
`ring-offset-white` → `ring-offset-background`.

**Rule for future work:** never hijack `white`. Surfaces use `surface` /
`surface-raised`; borders use `border`.

### 2.4 Elevation without shadows

Drop shadows are invisible on near-black.

**Decision:** the shadow scale became a 1px top inner highlight
(`inset 0 1px 0 rgba(255,255,255,0.05)`). Only floating overlays (`lg`, `xl`)
keep a real shadow.

### 2.5 Semantic colour tints darkened

`-50` / `-100` tints were light pastels, unusable on black. Each semantic colour
gained a dark muted variant (`success-muted`, `warning-muted`,
`destructive-muted`, `violet-muted`, `info-muted`) for pills and icon tiles.

### 2.6 Sidebar structure

Taxes was removed from navigation (client decision). The flat list became groups.

**Decision:** group open/close state lives in `localStorage` under
`ella-sidebar-groups` — client-side only, no server coupling, no schema.

**Decision:** the group containing the active route is *always* open regardless of
stored state, so a direct visit or refresh never hides the current page.

**Decision:** pages with no route yet (Inventory, Purchases, Orders, Customers,
Returns, Analytics ×3) render with identical styling but do not navigate. They are
listed in `PENDING_ROUTES` and render as `span` rather than `NuxtLink`.

Rationale: a real link to a missing route 404s in front of a client. Dimming at
60% opacity signals "not built yet" without hiding the information architecture.

### 2.7 Layout

The sidebar is `position: fixed`, so the content column uses a left margin rather
than a flex row. Content is capped at `max-w-[1400px]` with 20px gutters, per the
design.

---

## 3. Files touched

| File | Change |
|---|---|
| `tailwind.config.ts` | Rewrote colour scale, radius, shadows, keyframes (215 lines) |
| `app/assets/css/main.css` | Dark base, dark scrollbars, blue selection; added `.hairline-card`, `.micro-label`, `.icon-tile`, `.tabular` |
| `app/layouts/default.vue` | Fixed-rail offset, `max-w-[1400px]` content |
| `app/components/AppSidebar.vue` | Rebuilt: collapsible groups, brand **Ella / Inventory**, pending routes, user card |
| `app/components/ui/*.vue` | `Button`, `Input`, `Modal`, `DataTable`, `StatCard`, `Toast` — token swap |
| `app/pages/**/*.vue` | `index`, `products`, `products/[id]`, `categories`, `suppliers`, `settings`, `users`, `auth/login`, `auth/setup` — token swap |
| `app/components/charts/PriceEvolutionChart.vue` | token swap |

**21 modified files, +600 / −247.**

---

## 4. Verification

| Check | Result |
|---|---|
| Overview renders dark | ✅ |
| Products renders dark | ✅ |
| Group expand / collapse | ✅ chevron rotates, children toggle |
| Active group auto-expands on navigation | ✅ |
| Route navigation | ✅ `/` → `/products` |
| Breadcrumbs update | ✅ |
| `text-white` visibility | ✅ after the fix in §2.3 |
| Backend / API / auth untouched | ✅ no `server/` changes |

Environment note: `localhost` does not resolve from the Windows host; use the WSL
IP. Port 3000 is held by another MCP server, so the app runs on **:3001** bound to
`0.0.0.0`.

---

## 5. Outstanding

| # | Item | Notes |
|---|---|---|
| 1 | Header polish | Breadcrumb restyle, search modal, notifications dropdown |
| 2 | Chart dark styling | Grid, axis and legend colours not yet updated |
| 3 | Overview body | KPI tiles need coloured icon tiles; Inventory Health gauge + movements table not yet built |
| 4 | Modal / toast review | Dark surfaces applied but not visually checked |
| 5 | 9 pending routes | Need their pages before the nav items become clickable |