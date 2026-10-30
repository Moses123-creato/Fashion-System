/**
 * Sidebar shell state — shared between AppSidebar and the app layout so both
 * agree on the rail width.
 *
 * Decision (see Specs/front-end-visual/002):
 * The rail has two states, not three:
 *   - expanded  264px — brand, group labels, child pages, utility rows, user card
 *   - collapsed  64px  — icon-only rail (brand icon, Overview, 5 group icons)
 * There is no fully-hidden (0px) state: the client brief asked for a rail that
 * collapses "into the left side", not a hide toggle.
 *
 * Collapsed navigation rule: the rail shows Overview plus the five group icons.
 * Clicking a group icon expands the rail to 264px AND opens that group in one
 * action, so the user never lands on an ambiguous state where a group is open
 * but its children are invisible.
 *
 * State persists in localStorage (client-side only, no server coupling).
 *
 * Responsive rule (see Specs/front-end-visual/004):
 * Desktop (>=1024px) keeps the two-state rail exactly as designed above.
 * Mobile and tablet (<1024px) have no rail: the sidebar is an off-canvas
 * drawer, hidden by default and opened by the header menu button. The drawer is
 * always shown fully expanded — a collapsed icon rail is not a usable touch
 * target — and the content column takes the full viewport width with no offset.
 */

const COLLAPSED_KEY = 'ella-sidebar-collapsed';
const DESKTOP_QUERY = '(min-width: 1024px)';

const isCollapsed = ref(false);
const hydrated = ref(false);
/** True only after onMounted has read localStorage. SSR always false. */
const sidebarReady = ref(false);

/** Drawer visibility on mobile/tablet. */
const isMobileOpen = ref(false);
/** Matches the `lg` breakpoint. Defaults to true so SSR markup matches desktop. */
const isDesktop = ref(true);

export function useSidebar() {
  function hydrate() {
    if (hydrated.value || !import.meta.client) return;
    try {
      isCollapsed.value = localStorage.getItem(COLLAPSED_KEY) === 'true';
    } catch {
      /* ignore unavailable storage */
    }
    hydrated.value = true;
    sidebarReady.value = true;
  }

  function setCollapsed(value: boolean) {
    isCollapsed.value = value;
    if (import.meta.client) {
      try {
        localStorage.setItem(COLLAPSED_KEY, String(value));
      } catch {
        /* ignore quota / privacy errors */
      }
    }
  }

  function toggle() {
    setCollapsed(!isCollapsed.value);
  }

  /** Track the `lg` breakpoint so the drawer and rail never both drive layout. */
  function syncViewport() {
    if (!import.meta.client) return;
    const mql = window.matchMedia(DESKTOP_QUERY);
    isDesktop.value = mql.matches;
    mql.addEventListener('change', (e) => {
      isDesktop.value = e.matches;
      // Leaving the mobile breakpoint must never strand an open drawer, and the
      // desktop rail has no "open" state to preserve.
      if (e.matches) isMobileOpen.value = false;
    });
  }

  function openMobile() {
    isMobileOpen.value = true;
  }

  function closeMobile() {
    isMobileOpen.value = false;
  }

  function toggleMobile() {
    isMobileOpen.value = !isMobileOpen.value;
  }

  /**
   * The rail is only ever collapsed on desktop. On mobile/tablet the drawer is
   * always fully expanded, so every label-visibility check reads this instead of
   * the raw persisted preference.
   */
  const railCollapsed = computed(() => sidebarReady.value && isDesktop.value && isCollapsed.value);

  /**
   * Content column offset. No margin below `lg` (full width); the rail offset
   * only applies from `lg` up, which leaves the desktop appearance untouched.
   */
  const railOffsetClass = computed(() =>
    sidebarReady.value && isCollapsed.value ? 'ml-0 lg:ml-16' : 'ml-0 lg:ml-[264px]'
  );

  return {
    isCollapsed,
    railCollapsed,
    isMobileOpen,
    isDesktop,
    railOffsetClass,
    sidebarReady,
    hydrate,
    toggle,
    setCollapsed,
    openMobile,
    closeMobile,
    toggleMobile,
    syncViewport,
  };
}
