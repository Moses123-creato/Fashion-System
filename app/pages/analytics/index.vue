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

const TABS: { key: Tab; label: string }[] = [
  { key: 'sales', label: 'Sales' },
  { key: 'orders', label: 'Orders' },
  { key: 'inventory', label: 'Inventory' },
];

const activeTab = ref<Tab>('sales');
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

interface DashboardStatsResponse {
  totalOrders: number;
  totalRevenue: number;
  averageOrderValue: number;
  awaitingFulfilment: number;
  totalCustomers: number;
}

interface ChartsResponse {
  salesChart: { labels: string[]; revenue: number[]; orders: number[] };
  salesMargin: { revenue: number; cost: number; profit: number; percent: number };
  topSellingProducts: {
    productName: string;
    quantity: number;
    revenue: number;
  }[];
  orderStatusSplit: { status: string; count: number }[];
  period: { key: string; label: string; start: string };
  periodUsage: { soldQuantity: number };
}

interface OrdersResponse {
  stats: { totalOrders: number };
  orders: { itemCount: number; status: string }[];
}

const { data: inventoryData } = await useFetch<InventoryResponse>('/api/inventory');
const { data: statsData } = await useFetch<DashboardStatsResponse>('/api/dashboard/stats');
const { data: ordersData } = await useFetch<OrdersResponse>('/api/orders');
const { data: chartData } = await useFetch<ChartsResponse>('/api/dashboard/charts', {
  query: { period: range },
  watch: [range],
});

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

const salesStats = computed(
  () =>
    statsData.value ?? {
      totalOrders: 0,
      totalRevenue: 0,
      averageOrderValue: 0,
      awaitingFulfilment: 0,
      totalCustomers: 0,
    }
);

const charts = computed(() => chartData.value);

const topProducts = computed(() => charts.value?.topSellingProducts ?? []);

const maxDailyRevenue = computed(() =>
  Math.max(...(charts.value?.salesChart.revenue ?? [0]), 1)
);

const statusCounts = computed(() => {
  const counts: Record<string, number> = {};
  for (const row of charts.value?.orderStatusSplit ?? []) {
    counts[row.status] = Number(row.count ?? 0);
  }
  return counts;
});

const totalTrackedOrders = computed(() =>
  Object.values(statusCounts.value).reduce((sum, count) => sum + count, 0)
);

const fulfilledCount = computed(
  () => (statusCounts.value.fulfilled ?? 0) + (statusCounts.value.closed ?? 0)
);

const fulfilmentRate = computed(() =>
  totalTrackedOrders.value > 0
    ? Math.round((fulfilledCount.value / totalTrackedOrders.value) * 100)
    : 0
);

const avgItemsPerOrder = computed(() => {
  const orders = ordersData.value?.orders ?? [];
  if (!orders.length) return 0;
  const items = orders.reduce((sum, order) => sum + order.itemCount, 0);
  return Math.round((items / orders.length) * 10) / 10;
});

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

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  confirmed: 'Confirmed',
  pending: 'Pending payment',
  paid: 'Paid',
  payment_review: 'Payment review',
  fulfilled: 'Fulfilled',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  closed: 'Closed',
};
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
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
          Sales analytics
        </p>
        <p class="text-xs text-gray-500">{{ charts?.period.label ?? 'This month' }}</p>
      </div>

      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div class="rounded-xl border border-gray-200 bg-surface p-5">
          <div class="flex items-start justify-between">
            <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
              Period revenue
            </p>
            <span class="rounded-lg bg-success-muted p-2 text-success">
              <Icon name="lucide:trending-up" class="h-4 w-4" />
            </span>
          </div>
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
            {{ formatMoney(charts?.salesMargin.revenue ?? 0, { currency: currency }) }}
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
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
            {{ Math.round(charts?.periodUsage.soldQuantity ?? 0).toLocaleString() }}
          </p>
          <p class="mt-1 text-xs text-gray-500">finished goods out</p>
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
            {{ formatMoney(salesStats.averageOrderValue, { currency: currency }) }}
          </p>
          <p class="mt-1 text-xs text-gray-500">per paid order</p>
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
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
            {{ charts?.salesMargin.percent ?? 0 }}%
          </p>
          <p class="mt-1 text-xs text-gray-500">selling price vs cost</p>
        </div>
      </div>

      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-base font-semibold text-gray-900">Revenue by day</h2>
            <p class="mt-1 text-xs text-gray-500">Last 14 days of paid orders.</p>
          </div>
          <p class="text-sm font-medium tabular-nums text-gray-900">
            {{ formatMoney(salesStats.totalRevenue, { currency: currency }) }}
            <span class="text-xs font-normal text-gray-500">all time</span>
          </p>
        </div>

        <div class="mt-6 flex h-40 items-end gap-2 overflow-x-auto">
          <div
            v-for="(label, index) in charts?.salesChart.labels ?? []"
            :key="label"
            class="flex min-w-8 flex-1 flex-col items-center gap-2"
          >
            <div class="flex h-32 w-full items-end">
              <div
                class="w-full rounded-t bg-primary-500/80 transition-all"
                :style="{
                  height: `${Math.max(
                    ((charts?.salesChart.revenue[index] ?? 0) / maxDailyRevenue) * 100,
                    2
                  )}%`,
                }"
                :title="`${label}: ${formatMoney(charts?.salesChart.revenue[index] ?? 0, { currency: currency })}`"
              />
            </div>
            <span class="whitespace-nowrap text-[10px] text-gray-500">{{ label }}</span>
          </div>
        </div>
      </div>

      <div class="overflow-hidden rounded-xl border border-gray-200 bg-surface">
        <div class="border-b border-gray-200 px-5 py-4">
          <h2 class="text-base font-semibold text-gray-900">Top products</h2>
          <p class="mt-1 text-xs text-gray-500">By revenue in the selected period.</p>
        </div>

        <div v-if="topProducts.length === 0" class="px-5 py-12 text-center">
          <p class="text-sm font-medium text-gray-900">No sales in this period</p>
          <p class="mt-1 text-xs text-gray-500">
            Mark an order paid to see product performance here.
          </p>
        </div>

        <table v-else class="w-full text-left text-sm">
          <thead class="border-b border-gray-200 bg-gray-50/80">
            <tr class="text-[11px] uppercase tracking-wider text-gray-500">
              <th class="px-5 py-3 font-medium">Product</th>
              <th class="px-5 py-3 font-medium">Units</th>
              <th class="px-5 py-3 font-medium">Revenue</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="product in topProducts" :key="product.productName">
              <td class="px-5 py-3.5 font-medium text-gray-900">
                {{ product.productName }}
              </td>
              <td class="px-5 py-3.5 tabular-nums text-gray-600">
                {{ Math.round(product.quantity).toLocaleString() }}
              </td>
              <td class="px-5 py-3.5 tabular-nums text-gray-900">
                {{ formatMoney(product.revenue, { currency: currency }) }}
              </td>
            </tr>
          </tbody>
        </table>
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
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
            {{ salesStats.totalOrders.toLocaleString() }}
          </p>
          <p class="mt-1 text-xs text-gray-500">all time</p>
        </div>

        <div class="rounded-xl border border-gray-200 bg-surface p-5">
          <div class="flex items-start justify-between">
            <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
              Fulfilled
            </p>
            <span class="rounded-lg bg-success-muted p-2 text-success">
              <Icon name="lucide:circle-check" class="h-4 w-4" />
            </span>
          </div>
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
            {{ fulfilledCount.toLocaleString() }}
          </p>
          <p class="mt-1 text-xs text-gray-500">
            {{ fulfilmentRate }}% of orders
          </p>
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
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
            {{ (statusCounts.cancelled ?? 0).toLocaleString() }}
          </p>
          <p class="mt-1 text-xs text-gray-500">all time</p>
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
          <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
            {{ avgItemsPerOrder }}
          </p>
          <p class="mt-1 text-xs text-gray-500">units</p>
        </div>
      </div>

      <div class="overflow-hidden rounded-xl border border-gray-200 bg-surface">
        <div class="border-b border-gray-200 px-5 py-4">
          <h2 class="text-base font-semibold text-gray-900">Order status</h2>
          <p class="mt-1 text-xs text-gray-500">Every order in the system right now.</p>
        </div>

        <div v-if="totalTrackedOrders === 0" class="px-5 py-12 text-center">
          <p class="text-sm font-medium text-gray-900">No orders yet</p>
          <p class="mt-1 text-xs text-gray-500">
            Status totals appear as soon as the first order is recorded.
          </p>
        </div>

        <div v-else class="divide-y divide-gray-100">
          <div
            v-for="(count, key) in statusCounts"
            :key="key"
            class="flex items-center justify-between px-5 py-3.5 text-sm"
          >
            <span class="text-gray-600">{{ STATUS_LABELS[key] ?? key }}</span>
            <span class="tabular-nums text-gray-900">{{ count }}</span>
          </div>
        </div>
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
