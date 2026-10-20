<script setup lang="ts">
interface OrderItem {
  id: string;
  orderNumber: string;
  customerName: string;
  createdAt: string | null;
  itemCount: number;
  total: number;
  status: 'draft' | 'confirmed' | 'paid' | 'fulfilled' | 'cancelled';
}

const { settings } = useSettings();

// `settings` is null until the fetch resolves, and the first render
// happens on the server. Reading currency directly crashed
// SSR with "Cannot read properties of null".
const currency = computed(() => settings.value?.currency || 'NGN');

const search = ref('');
const status = ref<'all' | OrderItem['status']>('all');

// ⚠️ The `orders` table does not exist yet (BACKEND-ROADMAP.md B4). Until it
// lands there is nothing to list, so this renders an honest empty state rather
// than fake rows. The moment B4 ships, replace this with a useFetch and the rest
// of the page works unchanged.
const rows = computed<OrderItem[]>(() => []);


const STATUSES = [
  { value: 'all', label: 'All orders' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'paid', label: 'Paid' },
  { value: 'fulfilled', label: 'Fulfilled' },
  { value: 'cancelled', label: 'Cancelled' },
] as const;
</script>

<template>
  <div class="space-y-6">
    <!-- Header -->
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-gray-900">Orders</h1>
        <p class="mt-1 text-sm text-gray-500">
          Orders placed on your storefront, from checkout to delivery.
        </p>
      </div>

      <UiButton variant="secondary" disabled title="Available once orders are enabled">
        <Icon name="lucide:download" class="mr-1.5 h-4 w-4" />
        Export
      </UiButton>
    </div>

    <!-- Stats -->
    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <div class="flex items-start justify-between">
          <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
            Total orders
          </p>
          <span class="rounded-lg bg-primary-950 p-2 text-primary-400">
            <Icon name="lucide:shopping-bag" class="h-4 w-4" />
          </span>
        </div>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">0</p>
        <p class="mt-1 text-xs text-gray-500">all time</p>
      </div>

      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <div class="flex items-start justify-between">
          <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
            Revenue
          </p>
          <span class="rounded-lg bg-success-muted p-2 text-success">
            <Icon name="lucide:trending-up" class="h-4 w-4" />
          </span>
        </div>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
          {{ formatMoney(0, { currency: currency }) }}
        </p>
        <p class="mt-1 text-xs text-gray-500">from paid orders</p>
      </div>

      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <div class="flex items-start justify-between">
          <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
            Average order value
          </p>
          <span class="rounded-lg bg-gray-100 p-2 text-gray-500">
            <Icon name="lucide:receipt" class="h-4 w-4" />
          </span>
        </div>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
          {{ formatMoney(0, { currency: currency }) }}
        </p>
        <p class="mt-1 text-xs text-gray-500">per order</p>
      </div>

      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <div class="flex items-start justify-between">
          <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
            Awaiting fulfilment
          </p>
          <span class="rounded-lg bg-warning-muted p-2 text-warning">
            <Icon name="lucide:clock" class="h-4 w-4" />
          </span>
        </div>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">0</p>
        <p class="mt-1 text-xs text-gray-500">paid but not shipped</p>
      </div>
    </div>

    <!-- Filters -->
    <div class="flex flex-wrap items-center gap-3">
      <div class="min-w-52 flex-1">
        <UiInput
          v-model="search"
          type="search"
          placeholder="Search order number or customer…"
          aria-label="Search orders"
          disabled
        />
      </div>

      <select
        v-model="status"
        aria-label="Filter by order status"
        disabled
        class="rounded-md border border-gray-300 bg-surface px-3 py-2 text-sm text-gray-500 hover:bg-gray-100 focus:border-primary-600 focus:outline-none"
      >
        <option v-for="s in STATUSES" :key="s.value" :value="s.value">
          {{ s.label }}
        </option>
      </select>
    </div>

    <!-- Table -->
    <div class="overflow-hidden rounded-xl border border-gray-200 bg-surface">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4">
        <h2 class="text-base font-semibold text-gray-900">All orders</h2>
        <p class="text-xs text-gray-500">0 orders</p>
      </div>

      <div v-if="rows.length === 0" class="px-5 py-16 text-center">
        <span class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
          <Icon name="lucide:shopping-bag" class="h-5 w-5 text-gray-500" />
        </span>
        <p class="mt-4 text-sm font-medium text-gray-900">No orders yet</p>
        <p class="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-gray-500">
          Orders appear here automatically when a customer checks out on your
          storefront. Nothing to add by hand.
        </p>
        <p
          class="mx-auto mt-4 max-w-sm rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-[11px] text-gray-500"
        >
          This screen is ready. It starts receiving orders once order storage is
          connected.
        </p>
      </div>
    </div>
  </div>
</template>