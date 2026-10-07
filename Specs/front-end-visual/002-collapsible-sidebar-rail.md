# 002 — Collapsible Sidebar Rail

**Area:** front-end-visual · **Status:** complete · **Verified in browser:** yes (measured)
**Depends on:** 001 (dark tokens, collapsible groups)

---

## 1. Scope

Add a collapse/expand control for the left navigation so the shell can present as
a compact icon rail, and the page content expands to fill the freed width.

Reference pattern: ChatGPT web, Linear, Notion, VS Code — all use a
collapsible **icon rail**. This is an established pattern, not an invention.

---

## 2. Design decisions

### 2.1 Two states, not three

| Option | States | Verdict |
|---|---|---|
| A | Expanded 264px → rail 64px → hidden 0px | Three states; the 0px state leaves no way back without a floating button |
| B | Expanded 264px → rail 64px | **CHOSEN** — matches "collapses into the left side"; no dead state |

**Decision: B.** There is no fully-hidden 0px state.

### 2.2 Widths

| State | Width | Tailwind | Contents |
|---|---|---|---|
| Expanded | 264px | `w-[264px]` | Brand lockup, group labels, child pages, Notifications, Help & Support, user card |
| Collapsed | 64px | `w-16` | Brand icon, Overview, 5 group icons, bell, help, avatar |

Transitions over 200ms on `ease-out`.

### 2.3 What the rail shows — the key decision

| Option | Behaviour | Verdict |
|---|---|---|
| A | Rail shows a flat list of all 15 pages | Loses the group structure the client asked for |
| B | Rail shows Overview + the 5 group icons | **CHOSEN** — preserves the IA |
| C | Rail shows group icons, click expands rail but does not open the group | Leaves the user expanded with everything collapsed |

**Decision: B, plus the rule in §2.4.**

### 2.4 Rail activation rule

> Clicking a group icon in the collapsed rail expands the rail to 264px **and**
> opens that group, in a single action.

This prevents the ambiguous state where a group is open but its children are
invisible behind a collapsed rail. There is no way to reach a hidden state.

### 2.5 State ownership

`isCollapsed` lives in a composable, not in the component.

**Reason:** both `AppSidebar` (width, content) and `layouts/default.vue` (content
offset) must agree on the rail width. Local component state cannot do that without
prop drilling or a global store. A composable is lighter than Pinia here since
there is exactly one consumer concern.

Persisted in `localStorage` under `ella-sidebar-collapsed`.

**Decision:** separate storage keys — `ella-sidebar-collapsed` (rail) and
`ella-sidebar-groups` (open groups). They are independent concerns and should be
able to change independently.

### 2.6 Hydration

`hydrate()` runs in `onMounted` on both the composable consumer and the layout, so
the stored rail state is applied before the shell settles. Because the width is a
CSS transition rather than a render-blocking read, a brief width snap on first
paint is acceptable and preferred over a flash of the wrong width.

### 2.7 Toggle placement

The toggle button sits in the **header**, immediately left of the breadcrumbs
(`lucide:panel-left`), with `aria-label` and `title` flipping between
"Collapse sidebar" / "Expand sidebar".

**Decision:** header, not inside the sidebar. A toggle inside the rail would move
or disappear when the rail collapses — the control must always be reachable.

### 2.8 Collapsed user card

Expanded shows avatar, name, email and a logout icon. Collapsed shows a 40px
square holding a 28px circular avatar, `title`-tooltipped with the user's name and
clickable to sign out. Keeping sign-out reachable in the rail avoids a dead end.

---

## 3. Files touched

| File | Change |
|---|---|
| `app/composables/useSidebar.ts` | **new** — `isCollapsed`, `hydrate`, `toggle`, `setCollapsed`, `railOffsetClass`; localStorage persistence |
| `app/components/AppSidebar.vue` | Dual-state rendering; group `icon` field per group; `activateGroupFromRail()`; collapsed user card; collapsed notification dot |
| `app/layouts/default.vue` | Offset bound to `railOffsetClass` instead of hardcoded `ml-[264px]` |
| `app/components/AppHeader.vue` | Collapse toggle button + `useSidebar()` wiring |

---

## 4. Group icons used in the rail

| Group | Icon |
|---|---|
| Catalog | `lucide:layers` |
| Stock | `lucide:boxes` |
| Sales | `lucide:shopping-bag` |
| Analytics | `lucide:bar-chart-3` |
| System | `lucide:settings` |

Chosen to stay distinguishable at 16px and to not collide with the child-page
icons inside each group.

---

## 5. Verification

Confirmed in browser at 1440×900 via Playwright:

| Check | Measured result |
|---|---|
| No compile errors | ✅ dev log clean, 0 console errors |
| Toggle collapses rail | ✅ `264px → 64px` |
| Content expands to full width | ✅ `536px → 736px` — exactly the 200px released |
| Group icon expands rail **and** opens group | ✅ rail `64px → 264px` and `Movements` child visible in one click |
| Persistence across reload | ✅ `ella-sidebar-collapsed` and `ella-sidebar-groups` both restored |

Measured values from the live DOM, not assumed.

Note: after a rail activation the stored collapse flag flips to `false` because
the rail has expanded — that is the intended outcome of §2.4, not a bug.

---

## 6. Outstanding

| # | Item |
|---|---|
| 1 | Add a keyboard shortcut (e.g. `⌘\` / `Ctrl+\`) to toggle the rail |
| 2 | Add `aria-expanded` on the toggle for screen readers |
| 3 | Rail tooltips are native `title` only — consider a styled tooltip for client polish |
| 4 | Screenshot `002-rail-collapsed.png` kept at repo root as the reference capture |