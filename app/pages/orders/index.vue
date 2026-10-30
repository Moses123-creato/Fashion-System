<script setup lang="ts">
import type { OrderStatus } from '~/utils/orders';

interface OrderRow {
  id: string;
  orderNumber: string;
  customerName: string;
  createdAt: string | null;
  itemCount: number;
  total: number;
  status: OrderStatus;
  paymentStatus: string;
  channel: string;
}

interface OrdersResponse {
  stats: {
    totalOrders: number;
    revenue: number;
    averageOrderValue: number;
    awaitingFulfilment: number;
  };
  orders: OrderRow[];
}

const { settings } = useSettings();
const { canEdit } = useAuth();

const currency = computed(() => settings.value?.currency || 'NGN');

const search = ref('');
const status = ref<'all' | OrderStatus>('all');

const { data, pending, refresh } = await useFetch<OrdersResponse>('/api/orders', {
  key: 'orders-list',
  query: { search, status },
  watch: [search, status],
});

const stats = computed(
  () =>
    data.value?.stats ?? {
      totalOrders: 0,
      revenue: 0,
      averageOrderValue: 0,
      awaitingFulfilment: 0,
    }
);

const rows = computed<OrderRow[]>(() => data.value?.orders ?? []);

</script>

<template>
  <div class="space-y-6">
    <!-- Header -->
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-gray-900">Orders</h1>
        <p class="mt-1 text-sm text-gray-500">
          Storefront and manual orders, from checkout to delivery.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <UiButton
          v-if="canEdit"
          variant="primary"
          @click="navigateTo('/orders/new')"
        >
          <Icon name="lucide:plus" class="mr-1.5 h-4 w-4" />
          New order
        </UiButton>

        <UiButton
          variant="secondary"
          :disabled="pending"
          title="Reload orders"
          @click="refresh()"
        >
          <Icon name="lucide:refresh-cw" class="mr-1.5 h-4 w-4" />
          Refresh
        </UiButton>
      </div>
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
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
          {{ stats.totalOrders.toLocaleString() }}
        </p>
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
          {{ formatMoney(stats.revenue, { currency: currency }) }}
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
          {{ formatMoney(stats.averageOrderValue, { currency: currency }) }}
        </p>
        <p class="mt-1 text-xs text-gray-500">per paid order</p>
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
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
          {{ stats.awaitingFulfilment.toLocaleString() }}
        </p>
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
        />
      </div>

      <select
        v-model="status"
        aria-label="Filter by order status"
        class="rounded-md border border-gray-300 bg-surface px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 focus:border-primary-600 focus:outline-none"
      >
        <option v-for="s in ORDER_STATUS_OPTIONS" :key="s.value" :value="s.value">
          {{ s.label }}
        </option>
      </select>
    </div>

    <!-- Table -->
    <div class="overflow-hidden rounded-xl border border-gray-200 bg-surface">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4">
        <h2 class="text-base font-semibold text-gray-900">All orders</h2>
        <p class="text-xs text-gray-500">
          {{ pending ? 'Loading…' : `${rows.length} orders` }}
        </p>
      </div>

      <div v-if="pending && !rows.length" class="px-5 py-16 text-center">
        <Icon name="lucide:loader-circle" class="mx-auto h-5 w-5 animate-spin text-gray-400" />
        <p class="mt-3 text-sm text-gray-500">Loading orders…</p>
      </div>

      <div v-else-if="rows.length === 0" class="px-5 py-16 text-center">
        <span class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
          <Icon name="lucide:shopping-bag" class="h-5 w-5 text-gray-500" />
        </span>
        <p class="mt-4 text-sm font-medium text-gray-900">No orders yet</p>
        <p class="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-gray-500">
          Orders appear here automatically when a customer checks out, or when you
          record a manual sale.
        </p>
      </div>

      <div v-else class="overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead class="border-b border-gray-200 bg-gray-50/80">
            <tr class="text-[11px] uppercase tracking-wider text-gray-500">
              <th class="px-5 py-3 font-medium">Order</th>
              <th class="px-5 py-3 font-medium">Customer</th>
              <th class="px-5 py-3 font-medium">Items</th>
              <th class="px-5 py-3 font-medium">Total</th>
              <th class="px-5 py-3 font-medium">Status</th>
              <th class="px-5 py-3 font-medium">Date</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr
              v-for="order in rows"
              :key="order.id"
              class="cursor-pointer hover:bg-gray-50"
              @click="navigateTo(`/orders/${order.id}`)"
            >
              <td class="whitespace-nowrap px-5 py-3.5 font-medium">
                <NuxtLink
                  :to="`/orders/${order.id}`"
                  class="text-gray-900 hover:text-primary-600"
                >
                  {{ order.orderNumber }}
                </NuxtLink>
              </td>
              <td class="px-5 py-3.5 text-gray-600">{{ order.customerName }}</td>
              <td class="px-5 py-3.5 tabular-nums text-gray-600">
                {{ order.itemCount }}
              </td>
              <td class="whitespace-nowrap px-5 py-3.5 tabular-nums text-gray-900">
                {{ formatMoney(order.total, { currency: currency }) }}
              </td>
              <td class="px-5 py-3.5">
                <span
                  class="inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-medium"
                  :class="orderStatusMeta(order.status).class"
                >
                  {{ orderStatusMeta(order.status).label }}
                </span>
              </td>
              <td class="whitespace-nowrap px-5 py-3.5 text-gray-500">
                {{ formatOrderDate(order.createdAt) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
