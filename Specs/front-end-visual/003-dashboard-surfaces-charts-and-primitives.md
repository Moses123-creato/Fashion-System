# 003 — Dashboard Surfaces, Charts & Dark Primitives

**Area:** front-end-visual · **Status:** complete · **Verified in browser:** yes (measured)
**Depends on:** 001 (tokens, collapsible nav), 002 (rail)

---

## 1. Scope

Close out the remaining front-end visual gaps: the stylesheet was never loading,
KPI tiles needed coloured accents, light pastel chips had to be re-tinted for
dark, charts needed dark defaults, and several primitives were rendering with
light-theme assumptions.

**Non-goals:** no backend, data, auth or page-logic changes. Widget drag / resize /
visibility behaviour untouched.

---

## 2. The blocking bug — the stylesheet was never loaded

**Symptom:** every custom class (`.micro-label`, `.hairline-card`, `.scrollbar-hide`)
had zero matching CSS rules in the document, and `.micro-label` computed to
`rgb(0,0,0)` at 16px — i.e. it was not styling anything.

**Cause:** `@nuxtjs/tailwindcss` defaults to its *own* Tailwind CSS file. The dev
log confirmed it: `[nuxt:tailwindcss] Using default Tailwind CSS file`. Everything
in `app/assets/css/main.css` — including the `@layer base` body styles and all
custom component classes — was silently dropped.

**Why it looked partially working:** utility classes such as `bg-surface` *did*
work, because Tailwind generates those from scanned markup classes. Only the
hand-written layers were missing, which made it look like a colour problem rather
than a wiring problem.

**Fix:** point the module at our stylesheet.

```ts
tailwindcss: { cssPath: '~/assets/css/main.css' }
```

Confirmed by log: `Using Tailwind CSS from ~/assets/css/main.css`.

**Lesson:** verify a custom class has a real rule before debugging its colour.

---

## 3. Design decisions

### 3.1 KPI tile accents — a data field, not a class name

Coloured icon tiles need a per-widget accent. Options:

| Option | Verdict |
|---|---|
| Hardcode a colour map in `pages/index.vue` keyed by widget id | Couples the page to the widget list; adding a widget means editing two files |
| **Add an `accent` field to the widget definition** | **CHOSEN** — the page stays generic, the widget owns its own colour |

**Decision:** `DashboardWidget` gained an optional
`accent?: 'blue' | 'amber' | 'emerald' | 'rose' | 'cyan' | 'violet'`.

**No migration needed:** `loadWidgets()` merges with
`{ ...defaultWidget, ...storedWidget }`. A stored config without an `accent` key
does not override the default, so existing `localStorage` users pick up accents
automatically. This was the deciding factor.

### 3.2 Static accent class map

Tailwind cannot resolve class names constructed at runtime, so `ACCENT` is a
literal map in the page (not generated from the accent string).

**Reason to keep it literal:** JIT scans source text; `bg-${accent}-500/10` is
never generated and silently renders nothing.

### 3.3 Pastel chips → dark tints

77 lines used light-theme pastel fills (`bg-emerald-50`, `bg-amber-100`,
`bg-red-50`, `bg-blue-100` …). These are near-white on near-black — they glared.

**Decision:** migrate to a colour at low alpha over the dark surface:

| Light (removed) | Dark (applied) |
|---|---|
| `bg-<c>-50` | `bg-<c>-500/10` |
| `bg-<c>-100` | `bg-<c>-500/15` |
| `bg-<c>-200` | `bg-<c>-500/20` |
| `border-<c>-(100\|200)` | `border-<c>-500/30` |
| `text-<c>-700` / `text-green-600` | `text-<c>-400` |

Colour vocabulary also normalised: `green` → `emerald`, `red` → `rose`, to match
the design system's accent set.

Applied as an ordered `sed` pass (opacity variants before base classes) across all
`.vue` files, then verified **0** pastel `-50/-100/-200` usages remain.

### 3.4 Chart theming — one place, not five

Tick, legend and tooltip colours were repeated (or absent) across five chart
components.

**Decision:** set `ChartJS.defaults` centrally in the existing
`app/plugins/chartjs.client.ts` rather than adding a second plugin or editing
every component. Chart.js merges defaults *under* per-chart options, so an
explicit value in a component still wins.

**Rejected:** creating a second `chart-theme.client.ts`. Two plugins writing the
same globals is order-dependent and confusing; plugin names load alphabetically,
so the second file would have been silently overridden.

**Also required:** two charts hardcoded `grid.color: 'rgba(0,0,0,0.05)'`, which is
invisible on near-black and *overrides* the default. Migrated to
`rgba(255,255,255,0.06)`.

### 3.5 Elements that deliberately used dark greys as surfaces

Inverting the ramp means `bg-gray-900` became white. Five places relied on it being
dark. One was severe:

| File | Was | Now | Why |
|---|---|---|---|
| `ui/Modal.vue` | `bg-gray-900/50` | `bg-black/70` | **Would have rendered a white scrim behind every modal** |
| `pages/settings/index.vue` | `bg-gray-900 text-white` | `bg-white text-background` | White button with white text — invisible |
| `pages/settings/index.vue` | `switchActive: bg-gray-900` | `bg-primary-600` | Active toggle read as "off" |
| `pages/products/index.vue` | `bg-gray-900` toggle | `bg-primary-600` | same |
| `ui/Toast.vue` | `progress: bg-gray-900` | `bg-white` | progress fill needs to be light on dark |

**Decision:** a white-filled primary button uses `text-background` (near-black) —
this is the design system's "solid white on near-black" primary.

**Lesson:** after inverting a ramp, audit every use of the *darkest* tokens as
backgrounds, not just the lightest.

### 3.6 Native `<select>` and date inputs

Native selects render an opaque light control and do not inherit utility classes.

**Decision:** style them in the `@layer base` block of `main.css`
(`#1a1919` background, white text, hairline border) rather than adding classes to
each of the ~30 selects in the codebase. `select option` is styled too, otherwise
the native dropdown list is white on some platforms. `color-scheme: dark` is set
on `html` and on date/time inputs.

### 3.7 DevTools disabled

`WARN Slow module @nuxt/devtools took 24355.16ms to setup.` — this blocked the dev
server from binding for over 24 seconds, which looked like a crash.

**Decision:** `devtools: { enabled: false }` during UI work. Re-enable with
`Shift+Alt+D` afterwards.

---

## 4. Files touched

| File | Change |
|---|---|
| `nuxt.config.ts` | `tailwindcss.cssPath`; `devtools.enabled = false` |
| `app/assets/css/main.css` | `@layer base` select/date-input styling |
| `app/composables/useDashboardWidgets.ts` | `accent` field + per-widget accents, new `shirt`/`wallet` icons |
| `app/pages/index.vue` | `ACCENT` map + tinted icon tiles on stat and list widgets |
| `app/plugins/chartjs.client.ts` | Dark chart defaults (ticks, legend, tooltip, border) |
| `app/components/charts/StockMovementsChart.vue` | Light grid colour → `rgba(255,255,255,0.06)` |
| `app/components/charts/TopProductsChart.vue` | Light grid colour → `rgba(255,255,255,0.06)` |
| `app/components/ui/Modal.vue` | Backdrop `bg-gray-900/50` → `bg-black/70` |
| `app/components/ui/Toast.vue` | Progress fill → `bg-white` |
| `app/pages/settings/index.vue` | Save button, switch active colour |
| `app/pages/products/index.vue` | Variant toggle colour |
| 18 `.vue` files | Pastel → dark tint migration (77 lines) |

---

## 5. Verification

Measured from the live DOM, not assumed:

| Check | Measured |
|---|---|
| `main.css` now loaded | ✅ `Using Tailwind CSS from ~/assets/css/main.css` |
| `.micro-label` rule exists | ✅ 1 rule found |
| `.micro-label` computed | ✅ `rgb(142,140,140)`, `11px`, `0.88px` tracking |
| Pastel usages remaining | ✅ 0 |
| Chart ticks muted | ✅ `#8E8C8C`; legend `#ADAAAA` |
| Light grid colours remaining | ✅ 0 |
| Modal backdrop | ✅ `rgba(0,0,0,0.7)` |
| `<select>` computed | ✅ `rgb(26,25,25)` bg, white text, hairline border |
| Save Changes button | ✅ white bg + dark text (was white-on-white) |
| `bg-gray-900` remaining | ✅ 0 |
| Pages render dark | ✅ `/products`, `/categories`, `/suppliers`, `/movements`, `/settings` |
| Auto-expand active group | ✅ SYSTEM expanded on `/settings` |
| Console errors | ✅ 0 |

Screenshots kept at repo root: `003-micro-labels-fixed.png`,
`003-tints-fixed.png`, `003-charts-dark.png`, `003-settings-fixed.png`,
`003-modal-final.png`.

---

## 6. Environment gotchas (cost real time — do not repeat)

| Gotcha | Detail |
|---|---|
| `pkill -f 'nuxi'` killed its own shell | The command line also contained the later `npx nuxi dev` text, so the pattern matched the wrapper. **Kill by port PID instead.** This masqueraded as a hung dev server for many restarts. |
| Detached launches need `--host 0.0.0.0` | Otherwise Nuxt binds `127.0.0.1` and the WSL IP is unreachable |
| Port 3000 is occupied | An MCP server (Excalidraw) holds it and opencode respawns it. **App runs on 3001.** |
| Tailwind config changes need a dev restart | HMR does not recompile `tailwind.config.ts` or `main.css` layer output |
| `/tmp` gets cleaned | Logs and temp scripts disappear between long waits — re-create as needed |

---

## 7. Outstanding

| # | Item | Notes |
|---|---|---|
| 1 | Header polish | Breadcrumb restyle, ⌘K search modal, notifications dropdown still light-flavoured |
| 2 | Overview body | Inventory Health arc gauge and movements table not yet built |
| 3 | Chart colour audit | Other four charts rely on the new defaults; worth a visual pass on products/categories |
| 4 | Toast / notification visuals | Not yet opened in the browser |
| 5 | `ella_users` Stitch export | Still missing; 12 of 13 screens exported |