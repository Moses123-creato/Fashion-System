<script setup lang="ts">
import type { StockMovement } from '~~/server/database/schema';

const toast = useToast();

// Fetch movements
const { data: movements, pending, refresh } = await useFetch('/api/movements');

// Modal state
const isModalOpen = ref(false);
const isSubmitting = ref(false);

// Form state
const form = reactive({
  productId: '',
  variantId: '',
  type: 'in' as 'in' | 'out' | 'adjustment',
  quantity: 1,
  reason: '',
  reference: '',
  supplierId: '',
});

// Fetch products and suppliers for dropdowns
const { data: products } = await useFetch('/api/products');
const { data: suppliers } = await useFetch('/api/suppliers');

const PURPOSES = [
  {
    value: 'sale' as const,
    label: 'Sale',
    hint: 'A finished garment was sold',
    borderColor: 'border-rose-500/30',
    bgColor: 'bg-rose-500/10',
  },
  {
    value: 'usage' as const,
    label: 'Usage — material consumed',
    hint: 'Raw material used while sewing',
    borderColor: 'border-amber-500/30',
    bgColor: 'bg-amber-500/10',
  },
];

// Two-stage stock (spec 005). Raw materials and finished goods both move IN, so
// grouping here is display-only — it tells a worker whether they are recording a
// supplier delivery or a production batch before they save.
function typeOfProduct(p: { productType?: string | null }): 'raw_material' | 'finished_good' {
  return p.productType === 'raw_material' ? 'raw_material' : 'finished_good';
}

const rawMaterials = computed(() =>
  (products.value ?? []).filter((p) => typeOfProduct(p) === 'raw_material')
);
const finishedGoods = computed(() =>
  (products.value ?? []).filter((p) => typeOfProduct(p) === 'finished_good')
);

const selectedProduct = computed(() =>
  (products.value ?? []).find((product: any) => product.id === form.productId)
);
const selectedVariants = computed(() => selectedProduct.value?.variants ?? []);

function stockForProduct(product: any): number {
  const variants = product?.variants ?? [];
  if (variants.length > 0) {
    return variants.reduce(
      (sum: number, variant: any) => sum + (variant.stockQuantity || 0),
      0
    );
  }
  return product?.stockQuantity || 0;
}

function onProductChange() {
  form.variantId = selectedVariants.value[0]?.id || '';
}

// Stock Out purpose (spec 005, decision #5). Raw materials are never sold — they
// leave stock when consumed during sewing, recorded manually by staff. Finished
// goods leave stock when sold. Both must stay visible or usage is unrecordable.
type Purpose = 'sale' | 'usage';
const purpose = ref<Purpose>('sale');

// Switching purpose must never leave a product that cannot be used for it.
  watch(purpose, () => {
    if (form.type !== 'out' || !form.productId) return;
    const allowed = purpose.value === 'usage' ? rawMaterials.value : finishedGoods.value;
    if (!allowed.some((p) => p.id === form.productId)) {
      form.productId = '';
      form.variantId = '';
    }
  });

// Filters
const filters = reactive({
  search: '',
  type: '' as '' | 'in' | 'out' | 'adjustment',
  productId: '',
});

const filteredMovements = computed(() => {
  if (!movements.value) return [];

  return movements.value.filter((movement) => {
    // Filter by type
    if (filters.type && movement.type !== filters.type) {
      return false;
    }

    // Filter by product
    if (filters.productId && movement.productId !== filters.productId) {
      return false;
    }

    // Filter by search (reference, reason, product name)
    if (filters.search) {
      const search = filters.search.toLowerCase();
      const matchesReference = movement.reference
        ?.toLowerCase()
        .includes(search);
      const matchesReason = movement.reason?.toLowerCase().includes(search);
      const matchesProduct = movement.product?.name
        ?.toLowerCase()
        .includes(search);
      const matchesSku = movement.product?.sku?.toLowerCase().includes(search);

      if (
        !matchesReference &&
        !matchesReason &&
        !matchesProduct &&
        !matchesSku
      ) {
        return false;
      }
    }

    return true;
  });
});

function clearFilters() {
  filters.search = '';
  filters.type = '';
  filters.productId = '';
}

const hasActiveFilters = computed(() => {
  return filters.search || filters.type || filters.productId;
});

// Table columns
const columns = [
  { key: 'date', label: 'Date' },
  { key: 'product', label: 'Product' },
  { key: 'type', label: 'Type' },
  { key: 'quantity', label: 'Qty', class: 'text-right' },
  { key: 'stock', label: 'After', class: 'text-right' },
  { key: 'reference', label: 'Reference' },
];

const movementTypes = [
  {
    value: 'in',
    label: 'In',
    description: 'Receive',
    icon: 'lucide:arrow-down',
    color: 'text-emerald-400',
    bgColor: 'bg-emerald-500/10',
    borderColor: 'border-emerald-500/30',
  },
  {
    value: 'out',
    label: 'Out',
    description: 'Sales',
    icon: 'lucide:arrow-up',
    color: 'text-red-600',
    bgColor: 'bg-rose-500/10',
    borderColor: 'border-rose-500/30',
  },
  {
    value: 'adjustment',
    label: 'Adjust',
    description: 'Correction',
    icon: 'lucide:settings-2',
    color: 'text-amber-600',
    bgColor: 'bg-amber-500/10',
    borderColor: 'border-amber-500/30',
  },
];

function openCreateModal() {
  resetForm();
  purpose.value = 'sale';
  isModalOpen.value = true;
}

function resetForm() {
  Object.assign(form, {
    productId: '',
    variantId: '',
    type: 'in',
    quantity: 1,
    reason: '',
    reference: '',
    supplierId: '',
  });
}

async function createMovement() {
  if (!form.productId) {
    toast.warning('Select a product');
    return;
  }

  if (selectedVariants.value.length > 0 && !form.variantId) {
    toast.warning('Select a variant');
    return;
  }

  isSubmitting.value = true;
  try {
    await $fetch('/api/movements', {
      method: 'POST',
      body: form,
    });
    toast.success('Movement recorded');
    isModalOpen.value = false;
    refresh();
  } catch (error) {
    toast.error('Failed to record');
    console.error('Failed to create movement:', error);
  } finally {
    isSubmitting.value = false;
  }
}

function getMovementType(type: string) {
  return movementTypes.find((t) => t.value === type) || movementTypes[0];
}

function formatDate(date: Date | string) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date));
}
</script>

<template>
  <div class="space-y-4">
    <!-- Header -->
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-lg font-semibold text-gray-900">Stock Movements</h1>
        <p class="text-xs text-gray-500">Track inventory changes</p>
      </div>
      <button class="btn-primary" @click="openCreateModal">
        <Icon name="lucide:plus" class="h-3.5 w-3.5" />
        New
      </button>
    </div>

    <!-- Quick action buttons -->
    <div class="flex gap-2">
      <button
        class="flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-400 transition-colors hover:bg-emerald-500/15"
        @click="
          openCreateModal();
          form.type = 'in';
        "
      >
        <Icon name="lucide:arrow-down" class="h-3.5 w-3.5" />
        Stock In
      </button>
      <button
        class="flex items-center gap-1.5 rounded border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-400 transition-colors hover:bg-rose-500/15"
        @click="
          openCreateModal();
          form.type = 'out';
        "
      >
        <Icon name="lucide:arrow-up" class="h-3.5 w-3.5" />
        Stock Out
      </button>
      <button
        class="flex items-center gap-1.5 rounded border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-400 transition-colors hover:bg-amber-500/15"
        @click="
          openCreateModal();
          form.type = 'adjustment';
        "
      >
        <Icon name="lucide:settings-2" class="h-3.5 w-3.5" />
        Adjust
      </button>
    </div>

    <!-- Filters -->
    <div class="card p-3">
      <div class="flex flex-wrap items-center gap-3">
        <!-- Search -->
        <div class="relative flex-1 min-w-[200px]">
          <Icon
            name="lucide:search"
            class="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400"
          />
          <input
            v-model="filters.search"
            type="text"
            placeholder="Search reference, product..."
            class="input pl-8 h-8 text-xs"
          />
        </div>

        <!-- Type filter -->
        <select
          v-model="filters.type"
          class="input h-8 text-xs w-auto min-w-[120px]"
        >
          <option value="">All types</option>
          <option value="in">Stock In</option>
          <option value="out">Stock Out</option>
          <option value="adjustment">Adjustment</option>
        </select>

        <!-- Product filter -->
        <select
          v-model="filters.productId"
          class="input h-8 text-xs w-auto min-w-[150px]"
        >
          <option value="">All products</option>
          <option
            v-for="product in products"
            :key="product.id"
            :value="product.id"
          >
            {{ product.name }}
          </option>
        </select>

        <!-- Clear filters -->
        <button
          v-if="hasActiveFilters"
          class="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700"
          @click="clearFilters"
        >
          <Icon name="lucide:x" class="h-3.5 w-3.5" />
          Clear
        </button>

        <!-- Results count -->
        <span v-if="movements" class="text-xs text-gray-400 ml-auto">
          {{ filteredMovements.length }} of {{ movements.length }} movements
        </span>
      </div>
    </div>

    <!-- Movements Table -->
    <div class="card overflow-hidden">
      <UiDataTable
        :columns="columns"
        :data="filteredMovements"
        :loading="pending"
        empty-title="No movements"
        empty-description="Record stock changes here."
        empty-icon="lucide:arrow-left-right"
      >
        <template #date="{ item }">
          <span class="text-xs text-gray-500 font-mono">{{
            formatDate(item.createdAt)
          }}</span>
        </template>

        <template #product="{ item }">
          <div class="flex items-center gap-2">
            <div
              class="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-gray-100"
            >
              <Icon name="lucide:package" class="h-3 w-3 text-gray-500" />
            </div>
            <div class="min-w-0">
              <p class="truncate text-xs font-medium text-gray-900">
                {{ item.product?.name || 'Unknown' }}
                <span v-if="item.variant" class="font-normal text-gray-500">
                  · {{ item.variant.name }}
                </span>
              </p>
              <p
                v-if="item.product?.sku"
                class="truncate text-xs text-gray-400 font-mono"
              >
                {{ item.product.sku }}
              </p>
            </div>
          </div>
        </template>

        <template #type="{ item }">
          <div class="flex items-center gap-1.5">
            <div
              class="flex h-5 w-5 items-center justify-center rounded"
              :class="getMovementType(item.type).bgColor"
            >
              <Icon
                :name="getMovementType(item.type).icon"
                class="h-3 w-3"
                :class="getMovementType(item.type).color"
              />
            </div>
            <span class="text-xs font-medium">{{
              getMovementType(item.type).label
            }}</span>
          </div>
        </template>

        <template #quantity="{ item }">
          <span
            class="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium font-mono tabular-nums"
            :class="
              item.type === 'in'
                ? 'bg-emerald-500/10 text-emerald-400'
                : item.type === 'out'
                ? 'bg-rose-500/10 text-rose-400'
                : 'bg-gray-100 text-gray-600'
            "
          >
            {{ item.type === 'in' ? '+' : item.type === 'out' ? '-' : ''
            }}{{ Math.abs(item.quantity) }}
          </span>
        </template>

        <template #stock="{ item }">
          <span class="font-mono text-xs tabular-nums text-gray-600">{{
            item.stockAfter
          }}</span>
        </template>

        <template #reference="{ item }">
          <div class="max-w-[150px]">
            <p
              v-if="item.reference"
              class="truncate text-xs font-medium text-gray-900"
            >
              {{ item.reference }}
            </p>
            <p v-if="item.reason" class="truncate text-xs text-gray-500">
              {{ item.reason }}
            </p>
            <span v-if="!item.reference && !item.reason" class="text-gray-400"
              >—</span
            >
          </div>
        </template>
      </UiDataTable>
    </div>

    <!-- Create Modal -->
    <UiModal v-model:open="isModalOpen" title="New Movement">
      <form
        id="movement-form"
        class="space-y-4"
        @submit.prevent="createMovement"
      >
        <div>
          <label class="label"
            >Product <span class="text-red-500">*</span></label
          >
          <select
            v-model="form.productId"
            class="input"
            required
            @change="onProductChange"
          >
            <option value="">Select product</option>
            <!-- Grouped by type so a worker always knows whether they are
                 recording a supplier delivery or a production batch. For stock
                 OUT the list narrows to the purpose chosen above. -->
            <optgroup
              v-if="form.type === 'out' && purpose === 'usage' && rawMaterials.length"
              label="Raw Materials — consumed while sewing"
            >
              <option
                v-for="product in rawMaterials"
                :key="product.id"
                :value="product.id"
              >
                {{ product.name }} ({{ stockForProduct(product) }} {{ product.unit }} in stock)
              </option>
            </optgroup>
            <optgroup
              v-if="form.type === 'out' && purpose === 'sale' && finishedGoods.length"
              label="Finished Goods — sold to a customer"
            >
              <option
                v-for="product in finishedGoods"
                :key="product.id"
                :value="product.id"
              >
                {{ product.name }} ({{ stockForProduct(product) }} {{ product.unit }} in stock)
              </option>
            </optgroup>
            <optgroup v-if="form.type !== 'out' && rawMaterials.length" label="Raw Materials — supplier delivery">
              <option
                v-for="product in rawMaterials"
                :key="product.id"
                :value="product.id"
              >
                {{ product.name }} ({{ stockForProduct(product) }} {{ product.unit }} in stock)
              </option>
            </optgroup>
            <optgroup v-if="form.type !== 'out' && finishedGoods.length" label="Finished Goods — production batch">
              <option
                v-for="product in finishedGoods"
                :key="product.id"
                :value="product.id"
              >
                {{ product.name }} ({{ stockForProduct(product) }} {{ product.unit }} in stock)
              </option>
            </optgroup>
          </select>
          <p
            v-if="rawMaterials.length && finishedGoods.length"
            class="mt-1 text-xs text-gray-400"
          >
            Raw materials are received from suppliers. Finished goods are stocked in
            once they are sewn.
          </p>
        </div>

        <div v-if="selectedVariants.length > 0">
          <label class="label"
            >Variant <span class="text-red-500">*</span></label
          >
          <select v-model="form.variantId" class="input" required>
            <option value="">Select variant</option>
            <option
              v-for="variant in selectedVariants"
              :key="variant.id"
              :value="variant.id"
            >
              {{ variant.name }} ({{ variant.stockQuantity || 0 }}
              {{ selectedProduct?.unit }} in stock)
            </option>
          </select>
        </div>

        <div>
          <label class="label">Type <span class="text-red-500">*</span></label>
          <div class="grid grid-cols-3 gap-2">
            <button
              v-for="type in movementTypes"
              :key="type.value"
              type="button"
              class="flex flex-col items-center gap-1.5 rounded border p-3 transition-all"
              :class="
                form.type === type.value
                  ? `${type.bgColor} ${type.borderColor}`
                  : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
              "
              @click="form.type = type.value as 'in' | 'out' | 'adjustment'"
            >
              <div
                class="flex h-7 w-7 items-center justify-center rounded"
                :class="form.type === type.value ? type.bgColor : 'bg-gray-100'"
              >
                <Icon :name="type.icon" class="h-4 w-4" :class="type.color" />
              </div>
              <span class="text-xs font-medium">{{ type.label }}</span>
            </button>
          </div>
        </div>

        <!-- Purpose: only meaningful when reducing stock. 'Sale' finishes goods,
             'Usage' records material consumed while sewing. -->
        <div v-if="form.type === 'out'">
          <label class="label">This stock out is a <span class="text-red-500">*</span></label>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="p in PURPOSES"
              :key="p.value"
              type="button"
              class="flex flex-col items-start gap-1 rounded border p-3 text-left transition-all"
              :class="
                purpose === p.value
                  ? p.borderColor + ' ' + p.bgColor
                  : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
              "
              :aria-pressed="purpose === p.value"
              @click="purpose = p.value"
            >
              <span class="text-xs font-medium text-gray-900">{{ p.label }}</span>
              <span class="text-[11px] leading-snug text-gray-500">{{ p.hint }}</span>
            </button>
          </div>
          <p class="mt-1.5 text-xs text-gray-400">
            {{
              purpose === 'usage'
                ? 'Only raw materials appear below. Finished garments are not consumed.'
                : 'Only finished goods appear below. Raw materials are never sold.'
            }}
          </p>
        </div>

        <div>
          <label class="label"
            >Quantity <span class="text-red-500">*</span></label
          >
          <!-- ⚠️ `min` is 0.001, not 1. Raw materials are sold in fractions —
               3.5 yards of fabric is a normal quantity. `step` allows
               thousandths because the storage is milli-units. -->
          <input
            v-model.number="form.quantity"
            type="number"
            min="0.001"
            step="0.001"
            class="input font-mono"
            required
          />
        </div>

        <div v-if="form.type === 'in'">
          <label class="label">Supplier</label>
          <select v-model="form.supplierId" class="input">
            <option value="">Select (optional)</option>
            <option
              v-for="supplier in suppliers"
              :key="supplier.id"
              :value="supplier.id"
            >
              {{ supplier.name }}
            </option>
          </select>
        </div>

        <div>
          <label class="label">Reference</label>
          <input
            v-model="form.reference"
            class="input"
            placeholder="Order #, Invoice #"
          />
        </div>

        <div>
          <label class="label">Notes</label>
          <textarea
            v-model="form.reason"
            class="input min-h-[60px] resize-none"
            placeholder="Optional notes..."
          />
        </div>
      </form>

      <template #footer>
        <button
          type="button"
          class="btn-secondary"
          @click="isModalOpen = false"
        >
          Cancel
        </button>
        <button
          type="submit"
          form="movement-form"
          class="btn-primary"
          :disabled="isSubmitting"
        >
          <Icon
            v-if="isSubmitting"
            name="lucide:loader-circle"
            class="h-3.5 w-3.5 animate-spin"
          />
          Record
        </button>
      </template>
    </UiModal>
  </div>
</template>
