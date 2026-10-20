<script setup lang="ts">
import { useSidebar } from '~/composables/useSidebar';

const route = useRoute();
const router = useRouter();
const { user, isAdmin, logout } = useAuth();
const { unreadCount } = useNotifications();
const { railCollapsed, isMobileOpen, hydrate, setCollapsed, closeMobile, syncViewport } =
  useSidebar();

// Resolved once during setup so the dynamic <component :is> below can switch
// between a real link and a plain span. Calling resolveComponent inline in the
// template fails to resolve.
const NuxtLinkComponent = resolveComponent('NuxtLink');

interface NavChild {
  name: string;
  href: string;
  icon: string;
  adminOnly?: boolean;
  /**
   * Hides the entry from the nav.
   *
   * Used for screens that are built but have no data source yet — an empty
   * screen showing zeros reads as "no sales", when the truth is "sales were
   * never recorded". Re-enable when the backing table ships (see
   * DATA-FLOW.md, phase B4).
   */
  hiddenUntilData?: boolean;
}

interface NavGroup {
  key: string;
  label: string;
  /** Icon shown in the collapsed 64px rail. */
  icon: string;
  children: NavChild[];
}

// Collapsible group navigation. Structure follows the approved IA:
// OVERVIEW (leaf) · CATALOG · STOCK · SALES · ANALYTICS · SYSTEM
const groups: NavGroup[] = [
  {
    key: 'catalog',
    label: 'Catalog',
    icon: 'lucide:layers',
    children: [
      { name: 'Products', href: '/products', icon: 'lucide:package' },
      { name: 'Categories', href: '/categories', icon: 'lucide:folder-tree' },
      { name: 'Media', href: '/media', icon: 'lucide:images' },
    ],
  },
  {
    key: 'stock',
    label: 'Stock',
    icon: 'lucide:boxes',
    children: [
      { name: 'Inventory', href: '/inventory', icon: 'lucide:boxes' },
      { name: 'Movements', href: '/movements', icon: 'lucide:arrow-left-right' },
      { name: 'Suppliers', href: '/suppliers', icon: 'lucide:truck' },
    ],
  },
  {
    key: 'sales',
    label: 'Sales',
    icon: 'lucide:shopping-bag',
    children: [
      { name: 'Orders', href: '/orders', icon: 'lucide:shopping-bag', hiddenUntilData: true },
      { name: 'Customers', href: '/customers', icon: 'lucide:users', hiddenUntilData: true },
    ],
  },
  {
    key: 'analytics',
    label: 'Analytics',
    icon: 'lucide:chart-column',
    // One page with three tabs (Sales / Orders / Inventory) rather than three
    // separate routes. Keeps the nav to a single Analytics entry.
    children: [{ name: 'Analytics', href: '/analytics', icon: 'lucide:chart-column' }],
  },
  {
    key: 'system',
    label: 'System',
    icon: 'lucide:settings',
    children: [
      { name: 'Users', href: '/users', icon: 'lucide:users', adminOnly: true },
      { name: 'Settings', href: '/settings', icon: 'lucide:settings' },
    ],
  },
];

// Pages with no route in the Nuxt app yet (next build phase). They render with
// identical styling but do not navigate, so the client never hits a 404.
// ⚠️ `/purchases` and `/returns` were removed entirely by client decision
// (2026-10-13) — they had no route and no inbound links. Analytics is now a
// single `/analytics` page with tabs, so the three sub-routes are gone too.
const PENDING_ROUTES: string[] = [];

const GROUPS_KEY = 'ella-sidebar-groups';
const openGroups = ref<Record<string, boolean>>({});

/** Collapsed-rail avatar: first tap reveals the sign-out confirm button. */
const isConfirmingLogout = ref(false);

onMounted(() => {
  hydrate();
  syncViewport();
  try {
    const stored = localStorage.getItem(GROUPS_KEY);
    if (stored) openGroups.value = JSON.parse(stored);
  } catch {
    /* ignore malformed storage */
  }
});

// A tap that navigates should never leave the drawer covering the new page.
watch(() => route.path, closeMobile);

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isMobileOpen.value) closeMobile();
}

onMounted(() => {
  if (import.meta.client) window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  if (import.meta.client) window.removeEventListener('keydown', handleKeydown);
});

// Lock background scroll while the drawer is open so the page behind cannot be
// scrolled by touch on mobile.
watch(isMobileOpen, (open) => {
  if (!import.meta.client) return;
  document.documentElement.style.overflow = open ? 'hidden' : '';
});

onUnmounted(() => {
  if (import.meta.client) document.documentElement.style.overflow = '';
});

watch(
  openGroups,
  (value) => {
    if (import.meta.client) localStorage.setItem(GROUPS_KEY, JSON.stringify(value));
  },
  { deep: true }
);

const visibleGroups = computed(() =>
  groups
    .map((group) => ({
      ...group,
      // `hiddenUntilData` entries are built but feed nothing yet. Showing them
      // would look like real (empty) data rather than a missing feature.
      children: group.children.filter(
        (c) =>
          !c.hiddenUntilData && (!c.adminOnly || isAdmin.value)
      ),
    }))
    .filter((group) => group.children.length > 0)
);

/** Which group (if any) owns the current route. */
const activeGroupKey = computed(() => {
  for (const group of visibleGroups.value) {
    if (group.children.some((child) => isActive(child.href))) {
      return group.key;
    }
  }
  return null;
});

// The active group is always open, so a direct visit or refresh never hides
// the page you are on.
const isOpen = (key: string) => key === activeGroupKey.value || openGroups.value[key] === true;

function toggleGroup(key: string) {
  openGroups.value = { ...openGroups.value, [key]: !isOpen(key) };
}

/**
 * Collapsed-rail behaviour: a group icon click expands the rail AND opens that
 * group in a single action, so children are never hidden behind a collapsed rail.
 */
function activateGroupFromRail(key: string) {
  openGroups.value = { ...openGroups.value, [key]: true };
  setCollapsed(false);
}

function isActive(href: string): boolean {
  if (href === '/') return route.path === '/';
  return route.path === href || route.path.startsWith(`${href}/`);
}

function isPending(href: string): boolean {
  return PENDING_ROUTES.includes(href);
}

const initials = computed(() => {
  const name = user.value?.name || 'User';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
});

async function handleLogout() {
  await logout();
  await router.push('/auth/login');
}
</script>

<template>
  <!-- Drawer scrim (mobile/tablet only) -->
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="isMobileOpen"
        class="fixed inset-0 z-40 bg-black/70 lg:hidden"
        @click="closeMobile"
      />
    </Transition>
  </Teleport>

  <aside
    class="fixed top-0 left-0 z-50 flex h-screen w-[264px] flex-col border-r border-border bg-background transition-transform duration-200 ease-out lg:z-40 lg:translate-x-0 lg:transition-[width,transform] lg:duration-200"
    :class="[
      isMobileOpen ? 'translate-x-0' : '-translate-x-full',
      railCollapsed ? 'lg:w-16' : 'lg:w-[264px]',
    ]"
  >
    <!-- Brand -->
    <div
      class="flex h-16 shrink-0 items-center border-b border-border"
      :class="railCollapsed ? 'justify-center px-2' : 'gap-3 px-5'"
    >
      <div
        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface"
      >
        <Icon name="lucide:boxes" class="h-5 w-5 text-white" />
      </div>
      <div v-if="!railCollapsed" class="flex min-w-0 flex-col">
        <span class="truncate text-sm font-semibold tracking-tight text-white">Ella</span>
        <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">
          Inventory
        </span>
      </div>
      <button
        type="button"
        class="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 transition-colors duration-150 hover:bg-white/[0.06] hover:text-white lg:hidden"
        aria-label="Close menu"
        @click="closeMobile"
      >
        <Icon name="lucide:x" class="h-4 w-4" />
      </button>
    </div>

    <!-- Navigation -->
    <nav class="flex-1 overflow-y-auto overflow-x-hidden" :class="railCollapsed ? 'px-2 py-4' : 'px-3 py-4'">
      <!-- Overview leaf -->
      <NuxtLink
        to="/"
        :title="railCollapsed ? 'Overview' : undefined"
        class="group mb-1 flex items-center rounded-lg text-sm font-medium transition-colors duration-150"
        :class="[
          railCollapsed ? 'h-10 w-full justify-center' : 'gap-3 px-3 py-2',
          isActive('/')
            ? 'bg-surface-raised text-white'
            : 'text-gray-600 hover:bg-white/[0.04] hover:text-white',
        ]"
        @click="closeMobile"
      >
        <Icon
          name="lucide:layout-dashboard"
          class="h-4 w-4 shrink-0"
          :class="isActive('/') ? 'text-white' : 'text-gray-500 group-hover:text-white'"
        />
        <span v-if="!railCollapsed">Overview</span>
      </NuxtLink>

      <!-- Group icons — collapsed rail only -->
      <div v-if="railCollapsed" class="mt-3 space-y-1">
        <button
          v-for="group in visibleGroups"
          :key="group.key"
          type="button"
          :title="group.label"
          :aria-label="group.label"
          class="group flex h-10 w-full items-center justify-center rounded-lg transition-colors duration-150"
          :class="
            activeGroupKey === group.key
              ? 'bg-surface-raised text-white'
              : 'text-gray-500 hover:bg-white/[0.04] hover:text-white'
          "
          @click="activateGroupFromRail(group.key)"
        >
          <Icon :name="group.icon" class="h-4 w-4" />
        </button>
      </div>

      <!-- Collapsible groups — expanded rail only -->
      <template v-else>
        <div v-for="group in visibleGroups" :key="group.key" class="mt-6">
          <button
            type="button"
            class="flex w-full items-center justify-between px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-gray-500 transition-colors duration-150 hover:text-white"
            :aria-expanded="isOpen(group.key)"
            @click="toggleGroup(group.key)"
          >
            <span>{{ group.label }}</span>
            <Icon
              name="lucide:chevron-right"
              class="h-3.5 w-3.5 text-gray-500 transition-transform duration-200"
              :class="isOpen(group.key) ? 'rotate-90' : ''"
            />
          </button>

          <div v-show="isOpen(group.key)" class="mt-1 space-y-0.5">
            <component
              :is="isPending(child.href) ? 'span' : NuxtLinkComponent"
              v-for="child in group.children"
:to="isPending(child.href) ? undefined : child.href"
        :key="child.href"
        class="group ml-3 flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors duration-150"
        :class="[
          isActive(child.href)
            ? 'bg-white/[0.06] text-white'
            : 'text-gray-600 hover:bg-white/[0.04] hover:text-white',
          isPending(child.href) ? 'cursor-default opacity-60' : 'cursor-pointer',
        ]"
        @click="closeMobile"
            >
              <span
                class="h-1 w-1 shrink-0 rounded-full"
                :class="isActive(child.href) ? 'bg-primary-400' : 'bg-gray-600'"
              />
              <span class="truncate">{{ child.name }}</span>
            </component>
          </div>
        </div>
      </template>
    </nav>

    <!-- Bottom utility -->
    <div class="shrink-0 border-t border-border" :class="railCollapsed ? 'px-2 py-3' : 'px-3 py-3'">
      <NuxtLink
        to="/movements"
        :title="railCollapsed ? 'Notifications' : undefined"
        class="mb-1 flex items-center rounded-lg text-[13px] font-medium text-gray-600 transition-colors duration-150 hover:bg-white/[0.04] hover:text-white"
        :class="railCollapsed ? 'h-10 w-full justify-center' : 'gap-3 px-3 py-2'"
      >
        <Icon name="lucide:bell" class="h-4 w-4 shrink-0 text-gray-500" />
        <template v-if="!railCollapsed">
          <span class="flex-1">Notifications</span>
          <span
            v-if="unreadCount > 0"
            class="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-background"
          >
            {{ unreadCount > 9 ? '9+' : unreadCount }}
          </span>
        </template>
        <span
          v-else-if="unreadCount > 0"
          class="absolute right-2 mt-[-18px] h-2 w-2 rounded-full bg-primary-400"
        />
      </NuxtLink>

      <a
        href="#"
        :title="railCollapsed ? 'Help & Support' : undefined"
        class="flex items-center rounded-lg text-[13px] font-medium text-gray-600 transition-colors duration-150 hover:bg-white/[0.04] hover:text-white"
        :class="railCollapsed ? 'h-10 w-full justify-center' : 'gap-3 px-3 py-2'"
      >
        <Icon name="lucide:circle-question-mark" class="h-4 w-4 shrink-0 text-gray-500" />
        <span v-if="!railCollapsed">Help &amp; Support</span>
      </a>

      <!-- User: collapsed rail shows an avatar that must confirm before signing
           out, so a stray tap can never log the user out. -->
      <button
        v-if="railCollapsed && !isConfirmingLogout"
        type="button"
        :title="user?.name"
        :aria-label="`Account: ${user?.name}. Activate to sign out.`"
        class="mt-3 flex h-10 w-full items-center justify-center rounded-xl border border-border bg-surface transition-colors hover:border-gray-300"
        @click="isConfirmingLogout = true"
      >
        <span
          class="flex h-7 w-7 items-center justify-center rounded-full bg-primary-900 text-[10px] font-bold text-primary-200"
        >
          {{ initials }}
        </span>
      </button>
      <button
        v-else-if="railCollapsed"
        type="button"
        aria-label="Confirm sign out"
        class="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 text-[11px] font-semibold text-red-400 transition-colors hover:bg-red-500/20"
        @click="handleLogout"
      >
        <Icon name="lucide:log-out" class="h-3.5 w-3.5" />
        Sign out
      </button>
      <div v-else class="mt-3 rounded-xl border border-border bg-surface p-3">
        <div class="flex items-center gap-3">
          <div
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-900 text-[11px] font-bold text-primary-200"
          >
            {{ initials }}
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-[13px] font-semibold text-white">
              {{ user?.name || 'User' }}
            </p>
            <p class="truncate text-[11px] text-gray-500">{{ user?.email }}</p>
          </div>
          <button
            type="button"
            class="shrink-0 text-gray-500 transition-colors hover:text-white"
            title="Sign out"
            @click="handleLogout"
          >
            <Icon name="lucide:log-out" class="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  </aside>
</template>