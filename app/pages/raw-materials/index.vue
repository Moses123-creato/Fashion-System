<script setup lang="ts">
import type { Product, ProductVariant } from '~~/server/database/schema';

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

type Mode = 'in' | 'out' | 'count';

const toast = useToast();
const { settings } = useSettings();
const currency = computed(() => settings.value?.currency || 'NGN');

const {
  data: inventory,
  pending,
  refresh: refreshInventory,
} = await useFetch<InventoryResponse>('/api/inventory', {
  query: { type: 'raw_material' },
});

const {
  data: products,
  refresh: refreshProducts,
} = await useFetch<
  (Product & { variants?: ProductVariant[] })[]
>('/api/products');

const {
  data: movements,
  refresh: refreshMovements,
} = await useFetch<any[]>('/api/movements');

const search = ref('');
const rows = computed(() => {
  const q = search.value.trim().toLowerCase();
  const items = inventory.value?.items ?? [];
  if (!q) return items;
  return items.filter(
    (item) =>
      item.name.toLowerCase().includes(q) ||
      (item.sku ?? '').toLowerCase().includes(q)
  );
});

const rawStats = computed(() => {
  const items = inventory.value?.items ?? [];
  let totalUnits = 0;
  let inventoryValue = 0;
  let belowReorderPoint = 0;
  let outOfStock = 0;

  for (const item of items) {
    totalUnits += item.stockQuantity ?? 0;
    inventoryValue += item.stockValue ?? 0;
    if (item.stockStatus === 'out') outOfStock++;
    else if (item.stockStatus === 'low') belowReorderPoint++;
  }

  return {
    totalUnits,
    inventoryValue,
    belowReorderPoint,
    outOfStock,
    productCount: items.length,
  };
});

const rawProducts = computed(() =>
  (products.value ?? []).filter(
    (product) => product.productType === 'raw_material'
  )
);

const isOpen = ref(false);
const mode = ref<Mode>('in');
const isSubmitting = ref(false);
const form = reactive({
  productId: '',
  variantId: '',
  quantity: 1,
  countedQuantity: 0,
  reason: '',
});

const selectedProduct = computed(() =>
  rawProducts.value.find((product) => product.id === form.productId)
);

const variants = computed(() => selectedProduct.value?.variants ?? []);
const hasVariants = computed(() => variants.value.length > 0);

const selectedVariant = computed(() =>
  variants.value.find((variant) => variant.id === form.variantId)
);

const selectedItem = computed(() =>
  (inventory.value?.items ?? []).find((item) => item.id === form.productId)
);

const currentStock = computed(() => {
  if (selectedVariant.value) return selectedVariant.value.stockQuantity ?? 0;
  return selectedItem.value?.stockQuantity ?? 0;
});

const modalTitle = computed(() => {
  if (mode.value === 'in') return 'Stock In';
  if (mode.value === 'out') return 'Use Raw Material';
  return 'Stock Count';
});

const recentMovements = computed(() =>
  (movements.value ?? [])
    .filter((movement) => movement.product?.productType === 'raw_material')
    .slice(0, 12)
);

function openModal(nextMode: Mode, productId?: string) {
  mode.value = nextMode;
  form.productId = productId || rawProducts.value[0]?.id || '';
  const product = rawProducts.value.find((item) => item.id === form.productId);
  form.variantId = product?.variants?.[0]?.id || '';
  form.quantity = 1;
  form.reason = '';
  form.countedQuantity = nextMode === 'count' ? currentStock.value : 0;
  isOpen.value = true;
}

function onProductChange() {
  const product = rawProducts.value.find((item) => item.id === form.productId);
  form.variantId = product?.variants?.[0]?.id || '';
  if (mode.value === 'count') form.countedQuantity = currentStock.value;
}

async function submit() {
  if (!form.productId) {
    toast.error('Choose a material', 'Select the raw material being updated.');
    return;
  }

  if (hasVariants.value && !form.variantId) {
    toast.error('Choose a variant', 'This material is tracked by variant.');
    return;
  }

  const variantId = hasVariants.value ? form.variantId : null;
  isSubmitting.value = true;

  try {
    if (mode.value === 'count') {
      if (form.countedQuantity == null || form.countedQuantity < 0) {
        toast.error('Invalid count', 'Counted quantity cannot be negative.');
        return;
      }

      const result = await $fetch<{ adjustment: number }>(
        '/api/movements/stock-count',
        {
          method: 'POST',
          body: {
            productId: form.productId,
            variantId,
            countedQuantity: form.countedQuantity,
            reason: form.reason || 'Stock count',
          },
        }
      );

      toast.success(
        'Stock counted',
        result.adjustment === 0
          ? 'The count matched the recorded stock.'
          : `Adjustment of ${formatDecimal(result.adjustment, {}, 3)} recorded.`
      );
    } else {
      if (!(form.quantity > 0)) {
        toast.error('Invalid quantity', 'Enter a quantity greater than zero.');
        return;
      }

      await $fetch('/api/movements', {
        method: 'POST',
        body: {
          productId: form.productId,
          variantId,
          type: mode.value,
          quantity: form.quantity,
          reason:
            form.reason ||
            (mode.value === 'in' ? 'Raw material received' : 'Material used'),
        },
      });

      toast.success(
        mode.value === 'in' ? 'Stock received' : 'Usage recorded',
        mode.value === 'in'
          ? 'The raw material stock has been increased.'
          : 'The raw material stock has been reduced.'
      );
    }

    isOpen.value = false;
    await Promise.all([refreshInventory(), refreshProducts(), refreshMovements()]);
  } catch (error: any) {
    toast.error(
      'Could not save',
      error?.data?.message || 'Something went wrong. Please try again.'
    );
  } finally {
    isSubmitting.value = false;
  }
}

function stockTone(item: InventoryItem) {
  if (item.stockStatus === 'out') {
    return 'bg-destructive-muted text-destructive border-destructive/25';
  }
  if (item.stockStatus === 'low') {
    return 'bg-warning-muted text-warning border-warning/25';
  }
  return 'bg-gray-100 text-gray-600 border-gray-300';
}

function movementLabel(type: string) {
  if (type === 'in') return 'Stock in';
  if (type === 'out') return 'Used';
  if (type === 'adjustment') return 'Count adjustment';
  return type;
}

function movementClass(type: string) {
  if (type === 'in') return 'bg-success-muted text-success';
  if (type === 'out') return 'bg-warning-muted text-warning';
  return 'bg-gray-100 text-gray-600';
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-gray-900">
          Raw Materials
        </h1>
        <p class="mt-1 text-sm text-gray-500">
          Stock, usage and physical counts for materials used in production.
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <UiButton variant="secondary" @click="openModal('count')">
          <Icon name="lucide:clipboard-check" class="mr-2 h-4 w-4" />
          Stock count
        </UiButton>
        <UiButton @click="openModal('in')">
          <Icon name="lucide:package-plus" class="mr-2 h-4 w-4" />
          Stock in
        </UiButton>
      </div>
    </div>

    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
          Materials
        </p>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
          {{ rawStats.productCount }}
        </p>
        <p class="mt-1 text-xs text-gray-500">active raw materials</p>
      </div>
      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
          Units on hand
        </p>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
          {{ formatDecimal(rawStats.totalUnits, { decimals: 3 }) }}
        </p>
        <p class="mt-1 text-xs text-gray-500">across all materials</p>
      </div>
      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
          Stock value
        </p>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
          {{ formatMoney(rawStats.inventoryValue, { currency: currency }) }}
        </p>
        <p class="mt-1 text-xs text-gray-500">at cost price</p>
      </div>
      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
          Needs attention
        </p>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-warning">
          {{ rawStats.belowReorderPoint + rawStats.outOfStock }}
        </p>
        <p class="mt-1 text-xs text-gray-500">
          {{ rawStats.outOfStock }} out of stock
        </p>
      </div>
    </div>

    <div class="rounded-xl border border-gray-200 bg-surface">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-4">
        <div class="min-w-52 flex-1">
          <UiInput
            v-model="search"
            type="search"
            placeholder="Search material or SKU…"
            aria-label="Search raw materials"
          />
        </div>
        <p class="text-xs text-gray-500">
          {{ rows.length }} material{{ rows.length === 1 ? '' : 's' }}
        </p>
      </div>

      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-gray-200">
          <thead class="bg-gray-50">
            <tr>
              <th class="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                Material
              </th>
              <th class="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                On hand
              </th>
              <th class="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                Low-stock level
              </th>
              <th class="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                Value
              </th>
              <th class="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                Status
              </th>
              <th class="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">
                Actions
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-200 bg-surface">
            <tr v-if="pending">
              <td colspan="6" class="px-4 py-10 text-center text-sm text-gray-500">
                Loading raw materials…
              </td>
            </tr>
            <tr v-else-if="rows.length === 0">
              <td colspan="6" class="px-4 py-10 text-center text-sm text-gray-500">
                No raw materials yet. Create one from Products and set its type to
                Raw Material.
              </td>
            </tr>
            <template v-else>
              <tr
                v-for="item in rows"
                :key="item.id"
                class="hover:bg-gray-50/70"
              >
              <td class="px-4 py-3">
                <p class="text-sm font-medium text-gray-900">{{ item.name }}</p>
                <p class="text-xs text-gray-500">
                  {{ item.sku || 'No SKU' }}
                  <span v-if="item.supplierName"> · {{ item.supplierName }}</span>
                </p>
              </td>
              <td class="px-4 py-3 text-sm tabular-nums text-gray-900">
                {{ formatDecimal(item.stockQuantity, { decimals: 3 }) }}
                <span class="text-xs text-gray-500">{{ item.unit || 'units' }}</span>
              </td>
              <td class="px-4 py-3 text-sm tabular-nums text-gray-600">
                {{ formatDecimal(item.stockMin, { decimals: 3 }) }}
              </td>
              <td class="px-4 py-3 text-sm tabular-nums text-gray-600">
                {{ formatMoney(item.stockValue, { currency: currency }) }}
              </td>
              <td class="px-4 py-3">
                <span
                  class="inline-flex rounded-full border px-2 py-0.5 text-xs font-medium capitalize"
                  :class="stockTone(item)"
                >
                  {{ item.stockStatus }}
                </span>
              </td>
              <td class="px-4 py-3">
                <div class="flex justify-end gap-1">
                  <button
                    type="button"
                    class="rounded-md px-2 py-1 text-xs font-medium text-primary-700 hover:bg-primary-50"
                    @click="openModal('in', item.id)"
                  >
                    Stock in
                  </button>
                  <button
                    type="button"
                    class="rounded-md px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100"
                    @click="openModal('out', item.id)"
                  >
                    Use
                  </button>
                  <button
                    type="button"
                    class="rounded-md px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100"
                    @click="openModal('count', item.id)"
                  >
                    Count
                  </button>
                </div>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </div>

    <div class="rounded-xl border border-gray-200 bg-surface">
      <div class="border-b border-gray-200 p-4">
        <h2 class="text-sm font-semibold text-gray-900">Recent material movements</h2>
        <p class="mt-0.5 text-xs text-gray-500">
          Every stock in, usage and count adjustment is recorded in the ledger.
        </p>
      </div>
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-gray-200">
          <thead class="bg-gray-50">
            <tr>
              <th class="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                Date
              </th>
              <th class="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                Material
              </th>
              <th class="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                Type
              </th>
              <th class="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">
                Change
              </th>
              <th class="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                Reason
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-200 bg-surface">
            <tr v-if="recentMovements.length === 0">
              <td colspan="5" class="px-4 py-8 text-center text-sm text-gray-500">
                No raw material movements yet.
              </td>
            </tr>
            <template v-else>
              <tr v-for="movement in recentMovements" :key="movement.id">
              <td class="whitespace-nowrap px-4 py-3 text-xs text-gray-500">
                {{ new Date(movement.createdAt).toLocaleString() }}
              </td>
              <td class="px-4 py-3 text-sm text-gray-900">
                {{ movement.product?.name || 'Material' }}
                <span v-if="movement.variant" class="text-xs text-gray-500">
                  · {{ movement.variant.name }}
                </span>
              </td>
              <td class="px-4 py-3">
                <span
                  class="inline-flex rounded-full px-2 py-0.5 text-xs font-medium"
                  :class="movementClass(movement.type)"
                >
                  {{ movementLabel(movement.type) }}
                </span>
              </td>
              <td class="px-4 py-3 text-right text-sm tabular-nums text-gray-900">
                {{ formatDecimal(movement.quantity, { decimals: 3 }) }}
              </td>
                <td class="px-4 py-3 text-sm text-gray-600">
                  {{ movement.reason || '—' }}
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </div>

    <UiModal v-model:open="isOpen" :title="modalTitle" size="md">
      <form id="raw-material-movement" class="space-y-4" @submit.prevent="submit">
        <div>
          <label class="mb-1.5 block text-sm font-medium text-gray-700">
            Raw material
          </label>
          <select
            v-model="form.productId"
            class="block h-9 w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
            @change="onProductChange"
          >
            <option v-for="product in rawProducts" :key="product.id" :value="product.id">
              {{ product.name }}
            </option>
          </select>
        </div>

        <div v-if="hasVariants">
          <label class="mb-1.5 block text-sm font-medium text-gray-700">
            Variant
          </label>
          <select
            v-model="form.variantId"
            class="block h-9 w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
          >
            <option v-for="variant in variants" :key="variant.id" :value="variant.id">
              {{ variant.name }}
            </option>
          </select>
        </div>

        <div
          v-if="mode === 'count'"
          class="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm"
        >
          <div class="flex items-center justify-between">
            <span class="text-gray-500">Recorded stock</span>
            <span class="font-medium tabular-nums text-gray-900">
              {{ formatDecimal(currentStock, { decimals: 3 }) }}
            </span>
          </div>
        </div>

        <div v-if="mode === 'count'">
          <UiInput
            v-model.number="form.countedQuantity"
            type="number"
            min="0"
            step="0.001"
            label="Counted quantity"
            placeholder="0"
          />
          <p class="mt-1 text-xs text-gray-500">
            Enter what you physically counted. The difference is posted as a count
            adjustment.
          </p>
        </div>

        <div v-else>
          <UiInput
            v-model.number="form.quantity"
            type="number"
            min="0"
            step="0.001"
            label="Quantity"
            placeholder="0"
          />
        </div>

        <div>
          <UiInput
            v-model="form.reason"
            label="Reason / reference"
            :placeholder="
              mode === 'in'
                ? 'e.g. Supplier delivery'
                : mode === 'out'
                  ? 'e.g. Sewing batch 14'
                  : 'e.g. Month-end count'
            "
          />
        </div>
      </form>

      <template #footer>
        <UiButton variant="secondary" @click="isOpen = false">Cancel</UiButton>
        <UiButton type="submit" form="raw-material-movement" :loading="isSubmitting">
          {{ mode === 'count' ? 'Save count' : mode === 'in' ? 'Receive stock' : 'Record usage' }}
        </UiButton>
      </template>
    </UiModal>
  </div>
</template>
