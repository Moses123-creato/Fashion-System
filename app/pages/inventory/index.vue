<script setup lang="ts">
interface InventoryItem {
  id: string;
  sku: string | null;
  name: string;
  unit: string | null;
  productType: string | null;
  stockQuantity: number;
  stockMin: number;
  stockMax: number | null;
  costPrice: number;
  sellingPrice: number;
  categoryName: string | null;
  supplierName: string | null;
  stockStatus: 'out' | 'low' | 'healthy';
  stockValue: number;
  marginPercent: number | null;
}

interface InventoryResponse {
  stats: {
    totalUnits: number;
    inventoryValue: number;
    belowReorderPoint: number;
    outOfStock: number;
    productCount: number;
  };
  items: InventoryItem[];
}

const { settings } = useSettings();

// `settings` is null until the fetch resolves, and the first render
// happens on the server. Reading currency directly crashed
// SSR with "Cannot read properties of null".
const currency = computed(() => settings.value?.currency || 'NGN');

const status = ref<'all' | 'healthy' | 'low' | 'out'>('all');
const type = ref<'all' | 'finished_good' | 'raw_material'>('all');
const search = ref('');

const { data, pending } = await useFetch<InventoryResponse>('/api/inventory', {
  query: computed(() => ({
    status: status.value,
    type: type.value,
  })),
  watch: [status, type],
});

const stats = computed(
  () =>
    data.value?.stats ?? {
      totalUnits: 0,
      inventoryValue: 0,
      belowReorderPoint: 0,
      outOfStock: 0,
      productCount: 0,
    }
);

const rows = computed(() => {
  const q = search.value.trim().toLowerCase();
  const items = data.value?.items ?? [];
  if (!q) return items;
  return items.filter(
    (i) =>
      i.name.toLowerCase().includes(q) ||
      (i.sku ?? '').toLowerCase().includes(q)
  );
});

// Stock first: anything that needs attention floats to the top.
const sortedRows = computed(() =>
  [...rows.value].sort((a, b) => {
    const rank = { out: 0, low: 1, healthy: 2 } as const;
    if (rank[a.stockStatus] !== rank[b.stockStatus]) {
      return rank[a.stockStatus] - rank[b.stockStatus];
    }
    return (a.stockQuantity ?? 0) - (b.stockQuantity ?? 0);
  })
);


const STATUS_META = {
  out: {
    label: 'Out of stock',
    class: 'bg-destructive-muted text-destructive border-destructive/25',
    dot: 'bg-destructive',
  },
  low: {
    label: 'Below reorder point',
    class: 'bg-warning-muted text-warning border-warning/25',
    dot: 'bg-warning',
  },
  healthy: {
    label: 'In stock',
    class: 'bg-gray-100 text-gray-600 border-gray-300',
    dot: 'bg-success',
  },
} as const;
</script>

<template>
  <div class="space-y-6">
    <!-- Header -->
    <div>
      <h1 class="text-2xl font-semibold tracking-tight text-gray-900">Inventory</h1>
      <p class="mt-1 text-sm text-gray-500">
        Live stock position across every product and variant.
      </p>
    </div>

    <!-- Stats -->
    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <div class="flex items-start justify-between">
          <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
            Total units on hand
          </p>
          <span class="rounded-lg bg-primary-950 p-2 text-primary-400">
            <Icon name="lucide:layers" class="h-4 w-4" />
          </span>
        </div>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
          {{ stats.totalUnits.toLocaleString() }}
        </p>
        <p class="mt-1 text-xs text-gray-500">
          across {{ stats.productCount }} products
        </p>
      </div>

      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <div class="flex items-start justify-between">
          <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
            Inventory value
          </p>
          <span class="rounded-lg bg-success-muted p-2 text-success">
            <Icon name="lucide:trending-up" class="h-4 w-4" />
          </span>
        </div>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
          {{ formatMoney(stats.inventoryValue, { currency: currency }) }}
        </p>
        <p class="mt-1 text-xs text-gray-500">at cost price</p>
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
          {{ stats.belowReorderPoint }}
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
          {{ stats.outOfStock }}
        </p>
        <p class="mt-1 text-xs text-gray-500">cannot be sold</p>
      </div>
    </div>

    <!-- Filters -->
    <div class="flex flex-wrap items-center gap-3">
      <div class="min-w-52 flex-1">
        <UiInput
          v-model="search"
          type="search"
          placeholder="Search product or SKU…"
          aria-label="Search inventory"
        />
      </div>

      <select
        v-model="type"
        aria-label="Filter by product type"
        class="rounded-md border border-gray-300 bg-surface px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 focus:border-primary-600 focus:outline-none"
      >
        <option value="all">All types</option>
        <option value="finished_good">Finished goods</option>
        <option value="raw_material">Raw materials</option>
      </select>

      <select
        v-model="status"
        aria-label="Filter by stock status"
        class="rounded-md border border-gray-300 bg-surface px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 focus:border-primary-600 focus:outline-none"
      >
        <option value="all">All stock</option>
        <option value="healthy">In stock</option>
        <option value="low">Below reorder point</option>
        <option value="out">Out of stock</option>
      </select>
    </div>

    <!-- Table -->
    <div class="overflow-hidden rounded-xl border border-gray-200 bg-surface">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4">
        <div class="flex items-center gap-2">
          <h2 class="text-base font-semibold text-gray-900">Stock position</h2>
          <span
            v-if="stats.belowReorderPoint + stats.outOfStock > 0"
            class="rounded-full bg-warning-muted px-2 py-0.5 text-xs font-medium tabular-nums text-warning"
          >
            {{ stats.belowReorderPoint + stats.outOfStock }} need attention
          </span>
        </div>
        <p class="text-xs text-gray-500">
          {{ sortedRows.length }}
          {{ sortedRows.length === 1 ? 'product' : 'products' }}
        </p>
      </div>

      <div v-if="pending" class="px-5 py-12 text-center text-sm text-gray-500">
        Loading inventory…
      </div>

      <div v-else-if="sortedRows.length === 0" class="px-5 py-14 text-center">
        <Icon name="lucide:boxes" class="mx-auto h-8 w-8 text-gray-400" />
        <p class="mt-3 text-sm font-medium text-gray-700">No products match</p>
        <p class="mt-1 text-xs text-gray-500">
          Try a different filter or search term.
        </p>
      </div>

      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[52rem] text-left text-sm">
          <thead>
            <tr class="border-b border-gray-200 text-[11px] uppercase tracking-wider text-gray-500">
              <th scope="col" class="px-5 py-3 font-medium">Product</th>
              <th scope="col" class="px-5 py-3 font-medium">SKU</th>
              <th scope="col" class="px-5 py-3 font-medium">Category</th>
              <th scope="col" class="px-5 py-3 font-medium">Status</th>
              <th scope="col" class="px-5 py-3 text-right font-medium">On hand</th>
              <th scope="col" class="px-5 py-3 text-right font-medium">Reorder at</th>
              <th scope="col" class="px-5 py-3 text-right font-medium">Value</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in sortedRows"
              :key="item.id"
              class="border-b border-gray-200/60 transition-colors last:border-0 hover:bg-gray-100/40"
            >
              <td class="px-5 py-3">
                <NuxtLink
                  :to="`/products/${item.id}`"
                  class="font-medium text-gray-900 hover:text-primary-400"
                >
                  {{ item.name }}
                </NuxtLink>
                <p class="mt-0.5 text-xs text-gray-500">
                  {{ item.productType === 'raw_material' ? 'Raw material' : 'Finished good' }}
                </p>
              </td>

              <td class="px-5 py-3 font-mono text-xs text-gray-500">
                {{ item.sku ?? '—' }}
              </td>

              <td class="px-5 py-3 text-gray-600">{{ item.categoryName ?? '—' }}</td>

              <td class="px-5 py-3">
                <span
                  class="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium"
                  :class="STATUS_META[item.stockStatus].class"
                >
                  <span class="h-1.5 w-1.5 rounded-full" :class="STATUS_META[item.stockStatus].dot" />
                  {{ STATUS_META[item.stockStatus].label }}
                </span>
              </td>

              <td
                class="px-5 py-3 text-right tabular-nums"
                :class="
                  item.stockStatus === 'out'
                    ? 'font-semibold text-destructive'
                    : item.stockStatus === 'low'
                      ? 'font-semibold text-warning'
                      : 'text-gray-700'
                "
              >
                {{ item.stockQuantity ?? 0 }}
                <span class="text-xs font-normal text-gray-500">{{ item.unit ?? 'units' }}</span>
              </td>

              <td class="px-5 py-3 text-right tabular-nums text-gray-500">
                {{ item.stockMin ?? 0 }}
              </td>

              <td class="px-5 py-3 text-right tabular-nums text-gray-700">
                {{ formatMoney(item.stockValue, { currency: currency }) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>