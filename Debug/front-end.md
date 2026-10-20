# 001 — Dev Server Boots But Every Page Hangs

**Area:** Server & Build Health
**Severity:** Blocking — whole app unusable
**Status:** RESOLVED

## Error

The dev server started, printed `Nitro server built`, and bound port `3001`. Auth
endpoints answered normally, but every page request timed out:

| Endpoint | Result |
|---|---|
| `/_tailwind/` | `200` in 0.11s |
| `/api/auth/check` | `200` in 0.43s |
| `/api/products` (no session) | `401` in 0.54s |
| `/auth/login` | `200` in 18.3s |
| `/` (no session) | **timeout, 60s+** |

So the socket was alive and the API layer was healthy, yet SSR of page routes hung.

## Debug

1. Confirmed the process was listening on `0.0.0.0:3001` — so this was not a bind failure.
2. `curl -v` showed `Connection timed out`, not `Connection refused`. The TCP accept
   succeeded but no HTTP response was produced.
3. A stale miniflare socket was the prime suspect, because authenticated endpoints
   were failing while unauthenticated ones were fast:

| Endpoint (valid session) | Result |
|---|---|
| `/api/categories` | `200` in 6.1s |
| `/api/dashboard/stats` | `200` in 8.1s |
| `/api/dashboard/charts` | **`500`** in 8.5s |
| `/api/settings` | **`500`** in 26.9s |

The 401s were fast because auth rejected *before* touching the database.

4. The dev log held the real cause:

```
Failed query: select "type", count(*), SUM(ABS("quantity"))
from "stock_movements" where "created_at" >= ? group by "type"
cause: SocketError
```

5. Verified the database file itself was healthy, ruling out corruption:

```
integrity: ok      15 tables
users 1 · products 0 · movements 0 · categories 0 · suppliers 0
```

## Solution

Killed the process by port PID and relaunched. No code change — it was a stale
local socket.

```bash
PID=$(ss -ltnp | grep ':3001' | grep -oP 'pid=\K[0-9]+' | head -1)
kill -9 "$PID"
setsid --fork bash -c 'exec npx nuxi dev --host 0.0.0.0 --port 3001 > /tmp/opencode/dev.log 2>&1' < /dev/null > /dev/null 2>&1
```

## State Now

| Endpoint | Before | After |
|---|---|---|
| login | `200` in 10.8s | `200` in 0.6s |
| `/api/dashboard/charts` | `500` | `200` in 0.77s |
| `/api/settings` | `500` | `200` in 0.18s |
| `/` Overview | hung 60s+ | `200` in 4.3s |
| `SocketError` count in log | 6+ | `0` |

**Lesson:** if the API returns fast but pages hang, check the dev log for
`SocketError` before touching application code. Restart first — the database file
is usually fine.

---

## Related: Port 3000 Conflict

**Area:** Server & Build Health · **Status:** RESOLVED by using 3001

Excalidraw occupied port `3000`, so Nuxt was moved to `3001`.

```bash
npx nuxi dev --host 0.0.0.0 --port 3001
```

## Related: `pkill -f nuxi` Killed Its Own Shell

**Area:** DevOps · **Status:** RESOLVED by PID targeting

`pkill -f nuxi` matches the *full command line*, including the `npx nuxi dev`
wrapper that issued the command — so it terminated itself mid-run.

Always kill by port PID instead:

```bash
PID=$(ss -ltnp | grep ':3001' | grep -oP 'pid=\K[0-9]+' | head -1)
kill -9 "$PID"
```

---

# 002 — Main CSS Was Not Loading At All

**Area:** Theming
**Severity:** Blocking — no Tailwind styles rendered
**Status:** RESOLVED

## Error

Dark theme and layout utilities were absent. `main.css` existed at
`app/assets/css/main.css` but the browser never received it.

## Debug

The `@nuxtjs/tailwindcss` module defaults to `~/assets/css/tailwind.css`. The
project's file is named `main.css`, so the module looked for a path that did not
exist and silently emitted nothing.

## Solution

Pointed the module at the real file in `nuxt.config.ts`:

```ts
tailwindcss: {
  cssPath: '~/assets/css/main.css',
}
```

## State Now

`/_nuxt/assets/css/main.css` serves ~85KB of compiled CSS containing the dark
theme tokens, the `hairline-card` and `micro-label` component classes, and all
utility classes. Verified by fetching the stylesheet and grepping for known
classes.

---

# 003 — Tailwind Emitted Zero Responsive Variants

**Area:** Theming / Build Config
**Severity:** Critical — app was not responsive at all
**Status:** RESOLVED

## Error

No `sm:`, `md:`, `lg:` or `xl:` classes existed anywhere in the generated CSS.
Only the handful of classes written directly in `main.css` were emitted. Every
responsive class in the entire application was dead.

## Debug

`tailwind.config.ts` line 4 had an empty content array, which overrode the Nuxt
module's own default globs:

```ts
export default {
  content: [],          // ← nothing is scanned
  darkMode: 'class',
```

Tailwind cannot know which class names exist unless it reads the source files. With
no files listed, it emits almost nothing.

Two dead ends worth recording:

1. **Wrong suspect.** `origin-top-right` and `shadow-2xl` *were* present, which
   proved Vue files were being scanned. This ruled out the whole scanning path and
   pointed specifically at variants.
2. **Broken measurement.** Vite serves CSS in dev as a JavaScript string with
   double-escaped backslashes, so `.lg\:ml-16` appears in the file as
   `lg\\:ml-16`. Searching for the single-escaped form reported `0` matches for
   classes that were in fact present, which briefly looked like a build failure.
   The correct check is a fixed-string search for the double-escaped text.

## Solution

Gave Tailwind explicit scan globs:

```ts
content: [
  './app/**/*.{vue,js,ts}',
  './app.vue',
  './error.vue',
  './node_modules/@nuxtjs/tailwindcss/dist/**/*.{js,mjs}',
],
```

A dev-server restart is required afterwards — the Tailwind watcher tracks content
files, not the config file. Touching `main.css` is not enough.

## State Now

Confirmed present in the compiled CSS (double-escaped, as Vite serves it):

```
lg:ml-16  ✅   lg:ml-[264px]  ✅   lg:translate-x-0  ✅
lg:hidden ✅   md:flex         ✅   sm:flex  ✅
```

All 33 responsiveness tests in `Test/front-end/test.md` §4 now pass.

---

# 004 — Stale WSL IP Address

**Area:** Environment / Access
**Severity:** Blocking — client could not reach the app
**Status:** RESOLVED

## Error

The dev server was healthy but unreachable in the browser. Every request to the
address in use returned nothing.

## Debug

```
old IP 172.20.236.108  ->  000   (dead)
current IP              ->  172.24.82.124   ->  200
```

WSL reassigns the host IP on restart. The previously shared URL had gone stale, so
the connection never reached the listening socket.

## Solution

Always read the current address instead of reusing an old one:

```bash
hostname -I | awk '{print $1}'
```

`localhost` is also unusable here because the browser runs on Windows while the app
runs inside WSL.

## State Now

```
http://172.24.82.124:3001
```

⚠️ **This address will change again on the next WSL restart.** Re-check it whenever
the app is unreachable, before assuming a server fault.

---

# 005 — Drawer Stayed Open After Navigation

**Area:** Responsive Navigation
**Severity:** Medium — trapped the user behind an overlay
**Status:** RESOLVED

## Error

Tapping a nav link inside the mobile drawer navigated to the new page but left the
drawer open over it. Expected `x: -264`, got `x: 0`.

## Debug

The close logic relied only on a route watcher:

```ts
watch(() => route.path, closeMobile);
```

Testing was inconsistent — the same tap sometimes closed correctly and sometimes
not. The closing links themselves were fine, which pointed at a **race**: the tap
and the router update were interleaved, so the watcher could run before the drawer
state it was meant to reset had settled.

Two other suspects were ruled out along the way:

- `window.$nuxt.$router` no longer exists in Nuxt 4, so a router push issued from
  the console was a silent no-op and looked like a broken watcher. It was a bad
  test, not a real fault.
- The collapsed-rail group buttons in `localStorage` meant a test click could open
  or close a group depending on prior runs, making results non-repeatable.

## Solution

Closed the drawer explicitly from the tap itself, keeping the watcher as a
backstop for programmatic navigation:

```vue
<NuxtLink to="/" @click="closeMobile">
<component :is="..." @click="closeMobile">
```

## State Now

Verified on `aside a[href="/"]`:

```
start:  path /,         x -264, scrim false
tapped: path /products, x   0, scrim true    ← before the fix
tapped: path /products, x -264, scrim false  ← after the fix
```

Test 4.10 in `Test/front-end/test.md` covers this.

---

# 006 — Icon-Only Rail Was Unusable On Touch

**Area:** Responsive Design Decision
**Severity:** Design defect
**Status:** RESOLVED by decision

## Error

Reusing the desktop collapsed rail on mobile would leave a `64px` column of ~28px
tap targets on every screen, permanently stealing width from content the user
actually wanted.

## Debug

No code was broken — this was a design conflict. The rail's collapsed state exists
to save space on a wide screen, which is the opposite of what a phone needs.

## Solution

Separated the two states with `railCollapsed`, which is only ever true on desktop:

```ts
const railCollapsed = computed(() => isDesktop.value && isCollapsed.value);
```

The mobile drawer always renders fully expanded at `264px`.

## State Now

Mobile drawer is always `264px` with text labels visible (tests 4.11, 4.13). Desktop
rail collapse is unchanged (tests 3.2, 4.30).

---

# 007 — Mobile Header Cramped At 390px

**Area:** Responsive Header
**Severity:** Low — cosmetic
**Status:** OPEN

## Error

At `390px` the Overview header row squeezes `Edit Dashboard` onto two lines and
`Last 30 Days` has no comfortable room, because the title, subtitle and both
buttons compete for one row.

## Debug

The header uses a single `justify-between` row with no mobile-specific wrapping or
hiding for the page-action buttons.

## Solution

Not yet applied. Options, cheapest first:

1. Stack the title block and the action buttons vertically below `sm`.
2. Hide the `Last 30 Days` control behind an icon button on mobile.
3. Let the action row wrap with `flex-wrap` and `gap-y-2`.

## State Now

Content is usable and nothing overflows — this is spacing polish, not a break.
Visible in `resp-390-mobile-closed.png`. Worth fixing before client review.
---

# 008 — Movement Page Failed To Compile (Missing `function` Keyword)

**Area:** Stock Structure — Step 4
**Severity:** High — whole `/movements` route returned 500
**Status:** RESOLVED

## Error

`GET /movements` returned `500` immediately after the Stock In grouping change.

## Debug

The dev server surfaced the exact fault:

```
code: 'VITE_ERROR',
stack: 'SyntaxError: [vue/compiler-sfc] Did not expect a type annotation here. (30:15)'
```

The helper had been written as a bare typed signature with no declaration keyword:

```ts
typeOfProduct(p: { productType?: string | null }): 'raw_material' | 'finished_good' {
```

A type annotation can only follow a declaration. Without `function`, the Vue SFC
compiler stopped at the colon.

## Solution

```ts
function typeOfProduct(p: { productType?: string | null }): 'raw_material' | 'finished_good' {
```

## Prevention

⚠️ When a route returns `500` straight after an edit, **read the `VITE_ERROR` stack in
the dev log first** — it names the file and line. This is a class of error that never
appears in normal operation; it is always a syntax slip in the edit just made.

**Note:** `500` from a `.vue` route almost always means compile failure, not a runtime
or database problem. A runtime fault produces a stack trace in the response body
instead.

## State Now

```
/movements -> 200
All 6 pages -> 200
```

Grouped dropdown verified against live data:

```
Raw Materials optgroup  -> ['Lining', 'Zipper']
Finished Goods optgroup -> ['Ankara Wrap Maxi']
```

⚠️ The dropdown sits inside `UiModal`, so it renders only when the dialog opens. It is
absent from SSR output by design — that is expected, not a missing feature.

---

# 009 — Overview 500: Duplicate `</div>` And Value On `v-else`

**Area:** Dashboard / Category Split Card
**Severity:** High — every page returned 500
**Status:** RESOLVED

## Error

While adding product-type colours and icons to the Overview, **every route** began
returning `500`:

```
/ /products /movements /categories /suppliers /settings  ->  500
Error parsing JavaScript expression: Unexpected token, expected "," (1:8)
```

## Debug

The reported position `(1:8)` was useless because the real fault was a structural
mismatch elsewhere in the file. Three compounding mistakes:

**1. Duplicate closing tag.** My replacement block for the category-split wrapper ended
with an extra `</div>`, unbalancing the whole template:

```html
            </div>
          </div>
          </div>      <!-- extra — introduced by the edit -->
```

**2. Value on `v-else`.** The replacement produced:

```html
<div v-else="h-full flex flex-col …">
```

`v-else` takes **no expression**. Vue parses the quoted value as JavaScript, hence
`Unexpected token, expected ","` at column 8 of `h-full flex…`. Correct form:

```html
<div v-else class="h-full flex flex-col …">
```

**3. Misleading fix attempt.** Rewriting a multi-line ternary in `:name` into a helper
changed nothing, because the ternary was valid. The error was upstream.

## How It Was Isolated

Stashing only `app/pages/index.vue` restored `200` immediately, confirming the fault was
in that file rather than the chart component or the API. `git diff` then showed both
structural mistakes directly.

## Solution

- Removed the duplicate `</div>`
- Changed `v-else="…"` to `v-else class="…"`
- Moved the ternary into `movementAccent()`, which also removed repeated calls in the
  template

## Prevention

⚠️ When a template returns `500` with a parse error, **the reported line is often not
the real fault.** The compiler fails at the first token it cannot interpret, which may be
several lines after the structural mistake.

Check in this order:
1. `git stash push <file>` — does the route recover? That names the file.
2. `git diff <file>` — look for an extra or missing closing tag.
3. Confirm `v-if` / `v-else-if` / `v-else` carry **no value** unless they are `v-if` or
   `v-else-if`.

## State Now

```
/  /products  /movements  /categories  /suppliers  /settings  ->  all 200
```

---

# 010 — `/media` page: invisible text, invisible icons, dead-end empty state

**Date:** 2026-10-12
**Route:** `/media` (new)
**State:** Fixed

## Error

Four separate defects, each of which looked like "the page renders fine":

1. **Product names were invisible.** `Toss neck Design` sat on a white card and could
   not be read.
2. **Video tiles would have been invisible.** Dark tile + white play icon.
3. **The "Main" badge was invisible.** White chip, white text.
4. **"Delete forever" was invisible.** Button collapsed to 8×8 px.

## Debug

⚠️ **Root cause for 1–3: the Tailwind gray ramp in this repo is INVERTED.**

`tailwind.config.ts` remaps `gray` so every page is dark without logic changes:

| Token | Value | Actually means |
|---|---|---|
| `gray-50` | `#0E0E0E` | page background |
| `gray-200` | `#1F1E1E` | hairline border |
| `gray-500` | `#8E8C8C` | muted text |
| `gray-900` | `#FFFFFF` | **primary text** |

`white` is deliberately NOT remapped — the config says
*"Cards use the `surface` token (#111111), NOT `bg-white`."*

So `bg-white` (= real white) + `text-gray-900` (= white) = **white on white**.
`bg-gray-900` is also white, which is why the video tile and Main badge vanished.

I had copied `bg-white` from the older light-mode pages. That is the trap: the
convention still looks correct in code review and is wrong at runtime.

Diagnosed with `getComputedStyle`, not by eye — the screenshot only showed
"blank space", not the cause.

⚠️ **Root cause for 4: invalid Lucide icon name.** `lucide:trash-x` does not exist in
the installed collection (only `trash` and `trash-2`). Nuxt Icon renders nothing for
an unknown name, so the button had padding but no icon.

`lucide:loader-2` was also invalid — renamed to `loader-circle` in Lucide v4.

## Solution

- Replaced all 5 `bg-white` uses with the `bg-surface` card token.
- Video tile → `bg-gray-100`. Main badge → `bg-gray-50/90` + `text-gray-900`.
- Inner dividers → `border-gray-200` (`gray-100` is invisible against a `#111111` card).
- `trash-x` → `flame`; `loader-2` → `loader-circle`.
- Added a script check comparing every `lucide:*` name against
  `node_modules/@iconify-json/lucide/icons.json`.

## Prevention

- **Never use `bg-white` for a card.** Use `bg-surface` / `bg-gray-50`.
- **Never use `bg-gray-900`.** In this ramp it is white.
- Run the icon-name audit before finishing any page that adds icons.

## State Now

```
/media -> 200, 0 console errors
Storefront / Internal / Trash tabs all verified
```

---

# 011 — Pre-existing: 17 files reference Lucide icons that do not exist

**Date:** 2026-10-12
**State:** ✅ RESOLVED — 30 renames applied and verified

## Error

Auditing icon names surfaced repo-wide Lucide v3 → v4 renames. Each renders as an
invisible blank gap where the icon should be.

| Invalid name | Correct name |
|---|---|
| `loader-2` | `loader-circle` |
| `alert-circle` | `circle-alert` |
| `alert-triangle` | `triangle-alert` |
| `check-circle` | `circle-check` |
| `bar-chart-2` | `chart-column` |
| `code-2` | `code-xml` |
| `home` | `house` |
| `circle-help` | `circle-question-mark` |
| `columns` / `rows` | `columns-3` / `rows-3` |

## Affected files (16)

`AppHeader.vue`, `AppSidebar.vue`, `PriceEvolutionChart.vue`, `ui/Button.vue`,
`ui/DataTable.vue`, `ui/Toast.vue`, `auth/login.vue`, `auth/setup.vue`,
`categories/index.vue`, `pages/index.vue`, `movements/index.vue`,
`products/[id].vue`, `products/index.vue`, `settings/index.vue`,
`suppliers/index.vue`

## Note

⚠️ `ui/Button.vue` and `ui/DataTable.vue` are shared components — the invisible
`loader-2` spinner appears on **every page** during load. Highest-value single fix.

Not changed here: this is pre-existing and unrelated to `/media`. Recommend a
dedicated pass, verified visually rather than by name substitution alone.

## Reproduction

```bash
python3 - <<'PY'
import json, re, pathlib
icons = json.load(open('node_modules/@iconify-json/lucide/icons.json'))['icons']
for p in pathlib.Path('app').rglob('*.vue'):
    for n in sorted(set(re.findall(r'lucide:([a-z0-9-]+)', p.read_text(errors='ignore')))):
        if n not in icons: print(f"  {p}: {n}")
PY
```

## Resolution

⚠️ **The first audit was wrong.** It only scanned `*.vue`, so it missed
`app/composables/useDashboardWidgets.ts` and `useSettings.ts`. Widening the scan to
`.vue/.ts/.js` surfaced **2 more broken files** (`monitor-heart`,
`badge-naira-sign`) that the `.vue`-only pass reported as clean.

Always audit every file type that can hold an icon name, not just `.vue`.

| Old name | New name | Reason |
|---|---|---|
| `loader-2` | `loader-circle` | renamed in Lucide v4 |
| `alert-circle` | `circle-alert` | renamed in Lucide v4 |
| `alert-triangle` | `triangle-alert` | renamed in Lucide v4 |
| `check-circle` | `circle-check` | renamed in Lucide v4 |
| `bar-chart-2` | `chart-column` | renamed in Lucide v4 |
| `circle-help` | `circle-question-mark` | renamed in Lucide v4 |
| `home` | `house` | renamed in Lucide v4 |
| `code-2` | `code-xml` | renamed in Lucide v4 |
| `columns` / `rows` | `columns-3` / `rows-3` | renamed in Lucide v4 |
| `monitor-heart` | `heart-pulse` | no such glyph |
| `badge-naira-sign` | `banknote` | **Lucide has no Naira glyph at all** |

⚠️ `badge-naira` was tried first and does **not** exist either — Lucide ships
dollar / euro / yen / rupee badges but no Naira. `banknote` is currency-neutral
and correct for both the NGN case and the default fallback.

**Result:** 30 renames across 17 files. `180` distinct icon names now resolve.
Verified in the browser: `58/58` icon spans carry a real `mask-image`; the single
zero-width one is the mobile hamburger, correctly `hidden` at desktop width.
0 console errors.

## Verification gotcha

⚠️ Checking for `svg` children gives **false positives** — `@nuxt/icon` here runs
in CSS mode and paints icons with `mask-image`, not inline SVG. Every icon looks
"empty" to an SVG-based check. Test `getComputedStyle(el).maskImage` instead.

## Reproduction (now passes)

```bash
python3 - <<'PY'
import json, re, pathlib
icons = json.load(open('node_modules/@iconify-json/lucide/icons.json'))['icons']
for p in pathlib.Path('app').rglob('*'):
    if p.suffix not in {'.vue','.ts','.js','.tsx','.jsx'}: continue
    for n in sorted(set(re.findall(r'lucide:([a-z0-9-]+)', p.read_text(errors='ignore')))):
        if n not in icons: print(f"  {p}: {n}")
PY
```
