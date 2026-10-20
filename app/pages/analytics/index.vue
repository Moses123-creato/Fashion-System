<script setup lang="ts">
  const { settings } = useSettings();
  
  // `settings` is null until the fetch resolves, and the first render
  // happens on the server. Reading currency directly crashed
  // SSR with "Cannot read properties of null".
  const currency = computed(() => settings.value?.currency || 'NGN');

  // One page, tabbed. The previous shape was three separate routes
  // (/analytics/sales, /inventory, /products) which meant three nav entries for
  // one idea. Client decision 2026-10-13: single entry, tabbed.
  type Tab = 'sales' | 'orders' | 'inventory';

  /**
   * Only Inventory has a data source today — it reads products and the stock
   * ledger, which already exist. Sales and Orders need the `orders` tables
   * (DATA-FLOW.md, phase B4), so they are hidden rather than shown as zeros.
   */
  const TABS: { key: Tab; label: string }[] = [
    { key: 'inventory', label: 'Inventory' },
  ];

  const activeTab = ref<Tab>('inventory');

  const range = ref<'30d' | '90d' | '12m'>('30d');

  const RANGE_OPTIONS = [
    { value: '30d', label: 'Last 30 days' },
    { value: '90d', label: 'Last 90 days' },
    { value: '12m', label: 'Last 12 months' },
  ] as const;

  interface InventoryResponse {
    stats: {
      totalUnits: number;
      inventoryValue: number;
      belowReorderPoint: number;
      outOfStock: number;
      productCount: number;
    };
  }

  // The only live data source on this page. Same endpoint the /inventory screen
  // uses, so both always agree.
  const { data: inventoryData } = await useFetch<InventoryResponse>('/api/inventory');

  const inventoryStats = computed(
    () =>
      inventoryData.value?.stats ?? {
        totalUnits: 0,
        inventoryValue: 0,
        belowReorderPoint: 0,
        outOfStock: 0,
        productCount: 0,
      }
  );

  // Healthy = every product that is neither low nor out.
  const healthyProducts = computed(
    () =>
      Math.max(
        inventoryStats.value.productCount -
          inventoryStats.value.belowReorderPoint -
          inventoryStats.value.outOfStock,
        0
      )
  );

  /**
   * Copy for a section with no data source yet. Used by the Sales and Orders
   * tabs, which stay hidden until phase B4 lands.
   */
  const awaitingTable = (what: string) => ({
    title: `No ${what} data yet`,
    description: `${what.charAt(0).toUpperCase()}${what.slice(1)} analytics start filling in once your storefront takes its first order.`,
  });
</script>

<template>
  <div class="space-y-6">
    <!-- Header -->
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-gray-900">Analytics</h1>
        <p class="mt-1 text-sm text-gray-500">
          Sales, order and inventory performance on one screen.
        </p>
      </div>

      <select
        v-model="range"
        aria-label="Reporting period"
        class="rounded-md border border-gray-300 bg-surface px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 focus:border-primary-600 focus:outline-none"
      >
        <option v-for="r in RANGE_OPTIONS" :key="r.value" :value="r.value">
          {{ r.label }}
        </option>
      </select>
    </div>

    <!-- Tabs -->
    <div class="border-b border-gray-200">
      <nav class="-mb-px flex gap-1 overflow-x-auto" role="tablist">
        <button
          v-for="tab in TABS"
          :key="tab.key"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.key"
          class="whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors"
          :class="
            activeTab === tab.key
              ? 'border-primary-600 text-primary-400'
              : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
          "
          @click="activeTab = tab.key"
        >
          {{ tab.label }}
        </button>
      </nav>
    </div>

    <!-- ============ SALES ============ -->
    <div v-if="activeTab === 'sales'" class="space-y-6">
      <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
        Sales analytics
      </p>

      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div class="rounded-xl border border-gray-200 bg-surface p-5">
          <div class="flex items-start justify-between">
            <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
              Total revenue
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
              Units sold
            </p>
            <span class="rounded-lg bg-primary-950 p-2 text-primary-400">
              <Icon name="lucide:package" class="h-4 w-4" />
            </span>
          </div>
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">0</p>
          <p class="mt-1 text-xs text-gray-500">across all orders</p>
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
              Gross margin
            </p>
            <span class="rounded-lg bg-violet-muted p-2 text-violet">
              <Icon name="lucide:percent" class="h-4 w-4" />
            </span>
          </div>
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">0%</p>
          <p class="mt-1 text-xs text-gray-500">selling price vs cost</p>
        </div>
      </div>

      <div class="rounded-xl border border-gray-200 bg-surface px-5 py-16 text-center">
        <span class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
          <Icon name="lucide:chart-column" class="h-5 w-5 text-gray-500" />
        </span>
        <p class="mt-4 text-sm font-medium text-gray-900">{{ awaitingTable('sales').title }}</p>
        <p class="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-gray-500">
          {{ awaitingTable('sales').description }}
        </p>
      </div>
    </div>

    <!-- ============ ORDERS ============ -->
    <div v-else-if="activeTab === 'orders'" class="space-y-6">
      <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
        Order analytics
      </p>

      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div class="rounded-xl border border-gray-200 bg-surface p-5">
          <div class="flex items-start justify-between">
            <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
              Orders placed
            </p>
            <span class="rounded-lg bg-primary-950 p-2 text-primary-400">
              <Icon name="lucide:shopping-bag" class="h-4 w-4" />
            </span>
          </div>
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">0</p>
          <p class="mt-1 text-xs text-gray-500">this period</p>
        </div>

        <div class="rounded-xl border border-gray-200 bg-surface p-5">
          <div class="flex items-start justify-between">
            <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
              Fulfilment rate
            </p>
            <span class="rounded-lg bg-success-muted p-2 text-success">
              <Icon name="lucide:circle-check" class="h-4 w-4" />
            </span>
          </div>
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">0%</p>
          <p class="mt-1 text-xs text-gray-500">shipped on time</p>
        </div>

        <div class="rounded-xl border border-gray-200 bg-surface p-5">
          <div class="flex items-start justify-between">
            <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
              Cancelled
            </p>
            <span class="rounded-lg bg-destructive-muted p-2 text-destructive">
              <Icon name="lucide:circle-x" class="h-4 w-4" />
            </span>
          </div>
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">0</p>
          <p class="mt-1 text-xs text-gray-500">this period</p>
        </div>

        <div class="rounded-xl border border-gray-200 bg-surface p-5">
          <div class="flex items-start justify-between">
            <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
              Avg. items per order
            </p>
            <span class="rounded-lg bg-gray-100 p-2 text-gray-500">
              <Icon name="lucide:layers" class="h-4 w-4" />
            </span>
          </div>
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">0</p>
          <p class="mt-1 text-xs text-gray-500">units</p>
        </div>
      </div>

      <div class="rounded-xl border border-gray-200 bg-surface px-5 py-16 text-center">
        <span class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
          <Icon name="lucide:chart-column" class="h-5 w-5 text-gray-500" />
        </span>
        <p class="mt-4 text-sm font-medium text-gray-900">{{ awaitingTable('order').title }}</p>
        <p class="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-gray-500">
          {{ awaitingTable('order').description }}
        </p>
      </div>
    </div>

    <!-- ============ INVENTORY ============ -->
    <div v-else class="space-y-6">
      <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
        Inventory analytics
      </p>

      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div class="rounded-xl border border-gray-200 bg-surface p-5">
          <div class="flex items-start justify-between">
            <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
              Inventory value
            </p>
            <span class="rounded-lg bg-primary-950 p-2 text-primary-400">
              <Icon name="lucide:layers" class="h-4 w-4" />
            </span>
          </div>
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
            {{ formatMoney(inventoryStats.inventoryValue, { currency: currency }) }}
          </p>
          <p class="mt-1 text-xs text-gray-500">at cost price</p>
        </div>

        <div class="rounded-xl border border-gray-200 bg-surface p-5">
          <div class="flex items-start justify-between">
            <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
              Units on hand
            </p>
            <span class="rounded-lg bg-success-muted p-2 text-success">
              <Icon name="lucide:boxes" class="h-4 w-4" />
            </span>
          </div>
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
            {{ inventoryStats.totalUnits.toLocaleString() }}
          </p>
          <p class="mt-1 text-xs text-gray-500">
            across {{ inventoryStats.productCount }} products
          </p>
        </div>

        <div class="rounded-xl border border-gray-200 bg-surface p-5">
          <div class="flex items-start justify-between">
            <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
              Below reorder point
            </p>
            <span class="rounded-lg bg-warning-muted p-2 text-warning">
              <Icon name="lucide:triangle-alert" class="h-4 w-4" />
            </span>
          </div>
          <p class="mt-3 text-3xl font-semibold tabular-nums text-warning">
            {{ inventoryStats.belowReorderPoint }}
          </p>
          <p class="mt-1 text-xs text-gray-500">need restocking</p>
        </div>

        <div class="rounded-xl border border-gray-200 bg-surface p-5">
          <div class="flex items-start justify-between">
            <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
              Out of stock
            </p>
            <span class="rounded-lg bg-destructive-muted p-2 text-destructive">
              <Icon name="lucide:circle-slash" class="h-4 w-4" />
            </span>
          </div>
          <p class="mt-3 text-3xl font-semibold tabular-nums text-destructive">
            {{ inventoryStats.outOfStock }}
          </p>
          <p class="mt-1 text-xs text-gray-500">cannot be sold</p>
        </div>
      </div>

      <!-- Health split -->
      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <h2 class="text-base font-semibold text-gray-900">Inventory health</h2>
        <p class="mt-1 text-xs text-gray-500">
          How your catalogue splits between healthy stock and stock that needs
          attention.
        </p>

        <div class="mt-5 space-y-3">
          <div>
            <div class="flex items-center justify-between text-xs">
              <span class="text-gray-600">In stock</span>
              <span class="tabular-nums text-gray-500">{{ healthyProducts }}</span>
            </div>
            <div class="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-100">
              <div
                class="h-full rounded-full bg-success"
                :style="{
                  width: `${inventoryStats.productCount ? (healthyProducts / inventoryStats.productCount) * 100 : 0}%`,
                }"
              />
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between text-xs">
              <span class="text-gray-600">Below reorder point</span>
              <span class="tabular-nums text-gray-500">
                {{ inventoryStats.belowReorderPoint }}
              </span>
            </div>
            <div class="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-100">
              <div
                class="h-full rounded-full bg-warning"
                :style="{
                  width: `${inventoryStats.productCount ? (inventoryStats.belowReorderPoint / inventoryStats.productCount) * 100 : 0}%`,
                }"
              />
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between text-xs">
              <span class="text-gray-600">Out of stock</span>
              <span class="tabular-nums text-gray-500">
                {{ inventoryStats.outOfStock }}
              </span>
            </div>
            <div class="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-100">
              <div
                class="h-full rounded-full bg-destructive"
                :style="{
                  width: `${inventoryStats.productCount ? (inventoryStats.outOfStock / inventoryStats.productCount) * 100 : 0}%`,
                }"
              />
            </div>
          </div>
        </div>
      </div>

      <div>
        <NuxtLink
          to="/inventory"
          class="inline-flex items-center gap-1.5 text-sm font-medium text-primary-400 hover:text-primary-300"
        >
          Open full inventory
          <Icon name="lucide:arrow-right" class="h-4 w-4" />
        </NuxtLink>
      </div>
    </div>
  </div>
</template>