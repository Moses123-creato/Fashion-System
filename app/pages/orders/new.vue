<script setup lang="ts">
import type { OrderStatus } from '~/utils/orders';

interface ProductVariantOption {
  id: string;
  name: string;
  sku: string | null;
  price: number;
  stockQuantity: number | null;
}

interface ProductOption {
  id: string;
  name: string;
  sku: string | null;
  sellingPrice: number;
  stockQuantity: number | null;
  productType: string | null;
  isActive: boolean | null;
  variants: ProductVariantOption[];
}

interface CustomerRow {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
}

interface OrderLine {
  key: string;
  productId: string;
  variantId: string;
  quantity: number;
  price: string | number;
  reason: string;
}

const toast = useToast();
const { settings } = useSettings();
const { isAdmin, canEdit } = useAuth();

const currency = computed(() => settings.value?.currency || 'NGN');

const { data: productsData, pending: productsPending } = await useFetch<
  ProductOption[]
>('/api/products');

const products = computed(() =>
  (productsData.value ?? []).filter(
    (product) =>
      product.productType !== 'raw_material' && product.isActive !== false
  )
);

const productsById = computed(
  () => new Map(products.value.map((product) => [product.id, product]))
);

let lineSequence = 0;

function createLine(): OrderLine {
  lineSequence += 1;
  return {
    key: `line-${lineSequence}`,
    productId: '',
    variantId: '',
    quantity: 1,
    price: '',
    reason: '',
  };
}

const lines = ref<OrderLine[]>([createLine()]);

const customerMode = ref<'new' | 'existing'>('new');
const customerSearch = ref('');
const customerResults = ref<CustomerRow[]>([]);
const searchingCustomers = ref(false);
const searchError = ref('');
const selectedCustomer = ref<CustomerRow | null>(null);

const customer = reactive({
  name: '',
  phone: '',
  email: '',
  notes: '',
});

const fulfilment = ref<'pickup' | 'delivery'>('pickup');

const address = reactive({
  line1: '',
  line2: '',
  city: '',
  state: '',
  postcode: '',
  country: 'NG',
});

const paymentMode = ref<'draft' | 'paid'>('paid');
const paymentReference = ref('');
const orderNotes = ref('');

const errors = reactive<Record<string, string>>({});
const formError = ref('');
const isSubmitting = ref(false);
const externalId = ref('');

let searchTimer: ReturnType<typeof setTimeout> | undefined;

onMounted(() => {
  externalId.value = `manual-${crypto.randomUUID()}`;
});

onUnmounted(() => {
  if (searchTimer) clearTimeout(searchTimer);
});

watch(customerSearch, (value) => {
  if (searchTimer) clearTimeout(searchTimer);
  searchError.value = '';

  if (customerMode.value !== 'existing' || value.trim().length < 2) {
    customerResults.value = [];
    return;
  }

  searchTimer = setTimeout(() => {
    searchCustomers(value.trim());
  }, 250);
});

async function searchCustomers(query: string) {
  searchingCustomers.value = true;
  try {
    const result = await $fetch<{ customers: CustomerRow[] }>('/api/customers', {
      query: { search: query },
    });
    customerResults.value = result.customers ?? [];
  } catch (error: any) {
    searchError.value =
      error?.data?.message ?? error?.message ?? 'Could not search customers';
    customerResults.value = [];
  } finally {
    searchingCustomers.value = false;
  }
}

function selectCustomer(customerRow: CustomerRow) {
  selectedCustomer.value = customerRow;
  customerResults.value = [];
  customerSearch.value = '';
}

function clearSelectedCustomer() {
  selectedCustomer.value = null;
}

function setCustomerMode(mode: 'new' | 'existing') {
  customerMode.value = mode;
  clearSelectedCustomer();
  customerResults.value = [];
  customerSearch.value = '';
  searchError.value = '';
}

function productFor(line: OrderLine) {
  return productsById.value.get(line.productId);
}

function variantFor(line: OrderLine) {
  return productFor(line)?.variants.find(
    (variant) => variant.id === line.variantId
  );
}

function cataloguePrice(line: OrderLine) {
  const variant = variantFor(line);
  if (variant) return Number(variant.price) || 0;

  const product = productFor(line);
  return Number(product?.sellingPrice) || 0;
}

function effectivePrice(line: OrderLine) {
  const entered = toNumber(line.price);
  return entered === null ? cataloguePrice(line) : entered;
}

function hasPriceOverride(line: OrderLine) {
  const entered = toNumber(line.price);
  if (entered === null) return false;
  return Math.round(entered * 100) !== Math.round(cataloguePrice(line) * 100);
}

function stockFor(line: OrderLine) {
  const variant = variantFor(line);
  if (variant) return variant.stockQuantity ?? 0;

  const product = productFor(line);
  return product?.stockQuantity ?? 0;
}

function lineTotal(line: OrderLine) {
  return Math.round(effectivePrice(line) * line.quantity * 100) / 100;
}

const subtotal = computed(() =>
  Math.round(
    lines.value.reduce((sum, line) => sum + lineTotal(line), 0) * 100
  ) / 100
);

const total = computed(() => subtotal.value);

function onProductChange(line: OrderLine) {
  const product = productFor(line);
  line.variantId = product?.variants.length ? product.variants[0].id : '';
  line.price = cataloguePrice(line);
  line.reason = '';
  delete errors[`${line.key}-product`];
  delete errors[`${line.key}-reason`];
}

function onVariantChange(line: OrderLine) {
  line.price = cataloguePrice(line);
  line.reason = '';
  delete errors[`${line.key}-product`];
  delete errors[`${line.key}-reason`];
}

function addLine() {
  lines.value.push(createLine());
}

function removeLine(index: number) {
  if (lines.value.length === 1) {
    lines.value[0] = createLine();
    return;
  }
  lines.value.splice(index, 1);
}

function validate() {
  Object.keys(errors).forEach((key) => delete errors[key]);
  formError.value = '';

  if (customerMode.value === 'existing') {
    if (!selectedCustomer.value) {
      errors.customer = 'Choose an existing customer or switch to a new customer';
    }
  } else {
    if (!customer.name.trim()) errors.customerName = 'Customer name is required';
    if (!customer.phone.trim()) errors.customerPhone = 'Phone number is required';
    if (!customer.email.trim()) errors.customerEmail = 'Email address is required';
  }

  if (fulfilment.value === 'delivery') {
    if (!address.line1.trim()) errors.addressLine1 = 'Line 1 is required';
    if (!address.city.trim()) errors.addressCity = 'City is required';
    if (!address.state.trim()) errors.addressState = 'State is required';
  }

  if (!lines.value.length) {
    errors.items = 'Add at least one item';
  }

  for (const line of lines.value) {
    const product = productFor(line);
    if (!product) {
      errors[`${line.key}-product`] = 'Choose a product';
      continue;
    }
    if (product.variants.length && !line.variantId) {
      errors[`${line.key}-product`] = 'Choose a variant';
    }
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
      errors[`${line.key}-quantity`] = 'Quantity must be greater than zero';
    }
    if (hasPriceOverride(line) && !line.reason.trim()) {
      errors[`${line.key}-reason`] = 'Explain why the price is different';
    }
    if (line.reason.trim().length > 200) {
      errors[`${line.key}-reason`] = 'Keep the reason under 200 characters';
    }
  }

  return Object.keys(errors).length === 0;
}

function buildPayload() {
  const items = lines.value.map((line) => {
    const override = hasPriceOverride(line);
    return {
      productId: line.productId,
      variantId: line.variantId || null,
      quantity: Number(line.quantity),
      ...(override
        ? {
            unitPrice: effectivePrice(line),
            priceOverrideReason: line.reason.trim(),
          }
        : {}),
    };
  });

  const payload: Record<string, unknown> = {
    channel: 'manual',
    status: (paymentMode.value === 'paid' ? 'paid' : 'draft') as OrderStatus,
    externalId: externalId.value || `manual-${crypto.randomUUID()}`,
    items,
    delivery: 0,
    notes: orderNotes.value.trim() || null,
    address:
      fulfilment.value === 'delivery'
        ? {
            line1: address.line1.trim(),
            line2: address.line2.trim() || null,
            city: address.city.trim(),
            state: address.state.trim(),
            postcode: address.postcode.trim() || null,
            country: address.country.trim() || 'NG',
          }
        : null,
  };

  if (customerMode.value === 'existing' && selectedCustomer.value) {
    payload.customerId = selectedCustomer.value.id;
  } else {
    payload.customer = {
      name: customer.name.trim(),
      phone: customer.phone.trim(),
      email: customer.email.trim(),
      notes: customer.notes.trim() || null,
    };
  }

  if (paymentMode.value === 'paid' && paymentReference.value.trim()) {
    payload.payment = {
      provider: 'manual',
      reference: paymentReference.value.trim(),
    };
  }

  return payload;
}

async function saveOrder() {
  if (!canEdit.value || isSubmitting.value) return;
  if (!validate()) {
    formError.value = 'Check the highlighted fields and price override reasons, then try again.';
    toast.error('Check required fields', formError.value);
    if (import.meta.client) {
      setTimeout(() => {
        const errorEl = document.querySelector('.border-destructive, .text-destructive, [data-error]');
        errorEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 50);
    }
    return;
  }

  if (!externalId.value) {
    externalId.value = `manual-${crypto.randomUUID()}`;
  }

  isSubmitting.value = true;
  formError.value = '';

  try {
    const result = await $fetch<{ orderId: string; orderNumber: string }>(
      '/api/orders',
      {
        method: 'POST',
        body: buildPayload(),
      }
    );

    toast.success(
      'Order saved',
      `${result.orderNumber} was created as ${paymentMode.value === 'paid' ? 'paid' : 'draft'}`
    );
    await navigateTo(`/orders/${result.orderId}`);
  } catch (error: any) {
    const unavailable =
      error?.data?.unavailable ?? error?.data?.data?.unavailable ?? [];
    const baseMessage =
      error?.data?.message ?? error?.message ?? 'The order could not be saved';
    const stockNote = Array.isArray(unavailable) && unavailable.length
      ? ` ${unavailable
          .map((item: any) => `${item.name}: ${item.available} available`)
          .join(', ')}`
      : '';

    formError.value = `${baseMessage}.${stockNote}`;
    toast.error('Order not saved', baseMessage);
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <div class="mx-auto max-w-5xl space-y-6">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <NuxtLink
          to="/orders"
          class="inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-900"
        >
          <Icon name="lucide:arrow-left" class="h-3.5 w-3.5" />
          Orders
        </NuxtLink>
        <h1 class="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
          New manual order
        </h1>
        <p class="mt-1 text-sm text-gray-500">
          Record a walk-in sale using the same order, payment and stock pipeline.
        </p>
      </div>

      <div class="rounded-xl border border-gray-200 bg-surface px-4 py-3 text-right">
        <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
          Order total
        </p>
        <p class="mt-1 text-xl font-semibold tabular-nums text-gray-900">
          {{ formatMoney(total, { currency, decimals: 2 }) }}
        </p>
      </div>
    </div>

    <div
      v-if="!canEdit"
      class="flex items-start gap-3 rounded-xl border border-warning/25 bg-warning-muted px-4 py-3"
    >
      <Icon name="lucide:lock" class="mt-0.5 h-4 w-4 text-warning" />
      <p class="text-sm text-gray-700">
        Your role can view orders but cannot create manual sales.
      </p>
    </div>

    <div
      v-if="formError"
      class="flex items-start gap-3 rounded-xl border border-destructive/25 bg-destructive-muted px-4 py-3"
    >
      <Icon name="lucide:triangle-alert" class="mt-0.5 h-4 w-4 text-destructive" />
      <p class="text-sm text-destructive">{{ formError }}</p>
    </div>

    <div class="space-y-6">
      <section class="rounded-xl border border-gray-200 bg-surface">
        <div class="border-b border-gray-200 px-5 py-4">
          <h2 class="text-base font-semibold text-gray-900">Customer</h2>
          <p class="mt-1 text-xs text-gray-500">
            Search for a returning customer or add a new walk-in customer.
          </p>
        </div>

        <div class="space-y-5 px-5 py-5">
          <div class="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1">
            <button
              type="button"
              class="rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              :class="
                customerMode === 'new'
                  ? 'bg-surface text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-900'
              "
              @click="setCustomerMode('new')"
            >
              New customer
            </button>
            <button
              type="button"
              class="rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              :class="
                customerMode === 'existing'
                  ? 'bg-surface text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-900'
              "
              @click="setCustomerMode('existing')"
            >
              Existing customer
            </button>
          </div>

          <div v-if="customerMode === 'existing'" class="space-y-3">
            <div v-if="selectedCustomer" class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary-200 bg-primary-950/40 px-4 py-3">
              <div>
                <p class="text-sm font-medium text-gray-900">
                  {{ selectedCustomer.name }}
                </p>
                <p v-if="isAdmin" class="mt-0.5 text-xs text-gray-500">
                  {{ selectedCustomer.phone || 'No phone' }}
                  <span class="mx-1.5 text-gray-300">·</span>
                  {{ selectedCustomer.email || 'No email' }}
                </p>
              </div>
              <UiButton variant="ghost" size="sm" @click="clearSelectedCustomer">
                Change
              </UiButton>
            </div>

            <template v-else>
              <UiInput
                v-model="customerSearch"
                type="search"
                placeholder="Search customer by name…"
                aria-label="Search existing customers"
              />
              <p v-if="searchError" class="text-xs text-destructive">
                {{ searchError }}
              </p>
              <div
                v-else-if="searchingCustomers"
                class="flex items-center gap-2 text-xs text-gray-500"
              >
                <Icon name="lucide:loader-circle" class="h-3.5 w-3.5 animate-spin" />
                Searching…
              </div>
              <div
                v-else-if="customerSearch.trim().length >= 2 && !customerResults.length"
                class="rounded-lg border border-gray-200 px-4 py-6 text-center text-xs text-gray-500"
              >
                No customers match that search.
              </div>
              <div
                v-else-if="customerResults.length"
                class="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200"
              >
                <button
                  v-for="result in customerResults"
                  :key="result.id"
                  type="button"
                  class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50"
                  @click="selectCustomer(result)"
                >
                  <span class="text-sm font-medium text-gray-900">
                    {{ result.name }}
                  </span>
                  <span v-if="isAdmin" class="text-xs text-gray-500">
                    {{ result.phone || result.email || result.city || 'No contact' }}
                  </span>
                </button>
              </div>
              <p v-else class="text-xs text-gray-500">
                Type at least two characters to search.
              </p>
              <p v-if="errors.customer" class="text-xs text-destructive">
                {{ errors.customer }}
              </p>
            </template>
          </div>

          <div v-else class="grid gap-4 sm:grid-cols-2">
            <UiInput
              v-model="customer.name"
              label="Name *"
              placeholder="Amaka Obi"
              :error="errors.customerName"
            />
            <UiInput
              v-model="customer.phone"
              label="Phone *"
              placeholder="0803 123 4567"
              :error="errors.customerPhone"
            />
            <UiInput
              v-model="customer.email"
              type="email"
              label="Email *"
              placeholder="amaka@example.com"
              :error="errors.customerEmail"
            />
            <UiInput
              v-model="customer.notes"
              label="Customer notes"
              placeholder="Prefers Saturday pickup"
            />
          </div>
        </div>
      </section>

      <section class="rounded-xl border border-gray-200 bg-surface">
        <div class="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <div>
            <h2 class="text-base font-semibold text-gray-900">Items</h2>
            <p class="mt-1 text-xs text-gray-500">
              Finished goods only. Catalogue price is the default.
            </p>
          </div>
          <UiButton variant="secondary" size="sm" @click="addLine">
            <Icon name="lucide:plus" class="mr-1 h-3.5 w-3.5" />
            Add line
          </UiButton>
        </div>

        <div class="space-y-3 px-5 py-5">
          <p v-if="productsPending" class="text-xs text-gray-500">
            Loading products…
          </p>
          <p v-else-if="!products.length" class="text-xs text-gray-500">
            No sellable products are available.
          </p>

          <div
            v-for="(line, index) in lines"
            :key="line.key"
            class="rounded-lg border border-gray-200 p-4"
          >
            <div class="grid gap-3 lg:grid-cols-12 lg:items-start">
              <div class="lg:col-span-4">
                <label class="text-xs font-medium text-gray-700">Product</label>
                <select
                  v-model="line.productId"
                  class="mt-1 h-9 w-full rounded-md border border-gray-200 bg-surface px-3 text-sm text-gray-700 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
                  @change="onProductChange(line)"
                >
                  <option value="">Choose a product</option>
                  <option
                    v-for="product in products"
                    :key="product.id"
                    :value="product.id"
                  >
                    {{ product.name }}
                  </option>
                </select>
                <p v-if="errors[`${line.key}-product`]" class="mt-1 text-xs text-destructive">
                  {{ errors[`${line.key}-product`] }}
                </p>
              </div>

              <div v-if="productFor(line)" class="lg:col-span-3">
                <label class="text-xs font-medium text-gray-700">Variant</label>
                <select
                  v-if="productFor(line)!.variants.length"
                  v-model="line.variantId"
                  class="mt-1 h-9 w-full rounded-md border border-gray-200 bg-surface px-3 text-sm text-gray-700 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
                  @change="onVariantChange(line)"
                >
                  <option
                    v-for="variant in productFor(line)!.variants"
                    :key="variant.id"
                    :value="variant.id"
                  >
                    {{ variant.name }}
                  </option>
                </select>
                <div
                  v-else
                  class="mt-1 flex h-9 items-center rounded-md border border-dashed border-gray-200 px-3 text-xs text-gray-500"
                >
                  No variants
                </div>
                <p class="mt-1 text-[11px] text-gray-500">
                  {{ formatDecimal(stockFor(line), { decimals: 0 }) }} in stock
                </p>
              </div>

              <div class="lg:col-span-1">
                <label class="text-xs font-medium text-gray-700">Qty</label>
                <input
                  v-model.number="line.quantity"
                  type="number"
                  min="0.001"
                  step="0.001"
                  class="mt-1 h-9 w-full rounded-md border border-gray-200 bg-surface px-3 text-sm tabular-nums text-gray-700 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
                />
                <p v-if="errors[`${line.key}-quantity`]" class="mt-1 text-xs text-destructive">
                  {{ errors[`${line.key}-quantity`] }}
                </p>
              </div>

              <div class="lg:col-span-2">
                <label class="text-xs font-medium text-gray-700">Charged price</label>
                <input
                  v-model="line.price"
                  type="number"
                  min="0"
                  step="0.01"
                  class="mt-1 h-9 w-full rounded-md border border-gray-200 bg-surface px-3 text-sm tabular-nums text-gray-700 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
                />
                <p class="mt-1 text-[11px] text-gray-500">
                  List {{ formatMoney(cataloguePrice(line), { currency, decimals: 2 }) }}
                </p>
              </div>

              <div class="lg:col-span-2">
                <label class="text-xs font-medium text-gray-700">Line total</label>
                <div class="mt-1 flex h-9 items-center rounded-md bg-gray-50 px-3 text-sm font-medium tabular-nums text-gray-900">
                  {{ formatMoney(lineTotal(line), { currency, decimals: 2 }) }}
                </div>
                <button
                  v-if="lines.length > 1"
                  type="button"
                  class="mt-1 text-[11px] font-medium text-destructive hover:underline"
                  @click="removeLine(index)"
                >
                  Remove
                </button>
              </div>
            </div>

            <div v-if="hasPriceOverride(line)" class="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
              <div class="flex items-center justify-between">
                <label class="text-xs font-semibold text-amber-500 flex items-center gap-1.5">
                  <Icon name="lucide:info" class="h-3.5 w-3.5" />
                  Override reason *
                </label>
                <span class="text-[11px] text-amber-500/90 font-medium">
                  Catalogue: {{ formatMoney(cataloguePrice(line), { currency, decimals: 2 }) }}
                </span>
              </div>
              <input
                v-model="line.reason"
                type="text"
                maxlength="200"
                placeholder="Why is the charged price different? (e.g. VIP client, bulk discount)"
                class="mt-1.5 h-9 w-full rounded-md border bg-surface px-3 text-sm text-gray-900 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
                :class="errors[`${line.key}-reason`] ? 'border-destructive focus-visible:ring-destructive' : 'border-amber-500/40'"
              />
              <p v-if="errors[`${line.key}-reason`]" class="mt-1 text-xs text-destructive font-medium">
                {{ errors[`${line.key}-reason`] }}
              </p>
            </div>
          </div>

          <p v-if="errors.items" class="text-xs text-destructive">
            {{ errors.items }}
          </p>
        </div>
      </section>

      <section class="rounded-xl border border-gray-200 bg-surface">
        <div class="border-b border-gray-200 px-5 py-4">
          <h2 class="text-base font-semibold text-gray-900">Fulfilment</h2>
        </div>
        <div class="space-y-4 px-5 py-5">
          <div class="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1">
            <button
              type="button"
              class="flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              :class="
                fulfilment === 'pickup'
                  ? 'bg-surface text-gray-900 shadow-sm font-semibold'
                  : 'text-gray-500 hover:text-gray-900'
              "
              @click="fulfilment = 'pickup'"
            >
              <Icon name="lucide:store" class="h-3.5 w-3.5" />
              Pickup
            </button>
            <button
              type="button"
              class="flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              :class="
                fulfilment === 'delivery'
                  ? 'bg-surface text-gray-900 shadow-sm font-semibold'
                  : 'text-gray-500 hover:text-gray-900'
              "
              @click="fulfilment = 'delivery'"
            >
              <Icon name="lucide:truck" class="h-3.5 w-3.5" />
              Delivery
            </button>
          </div>

          <div v-if="fulfilment === 'delivery'" class="grid gap-4 sm:grid-cols-2">
            <UiInput
              v-model="address.line1"
              label="Line 1 *"
              placeholder="12 Allen Avenue"
              :error="errors.addressLine1"
            />
            <UiInput v-model="address.line2" label="Line 2" placeholder="Flat 3" />
            <UiInput
              v-model="address.city"
              label="City *"
              placeholder="Ikeja"
              :error="errors.addressCity"
            />
            <UiInput
              v-model="address.state"
              label="State *"
              placeholder="Lagos"
              :error="errors.addressState"
            />
            <UiInput v-model="address.postcode" label="Postcode" placeholder="100281" />
            <UiInput v-model="address.country" label="Country" placeholder="NG" />
          </div>
          <p v-else class="text-xs text-gray-500">
            The customer collects the order. No delivery address is attached.
          </p>
        </div>
      </section>

      <section class="rounded-xl border border-gray-200 bg-surface">
        <div class="border-b border-gray-200 px-5 py-4">
          <h2 class="text-base font-semibold text-gray-900">Payment</h2>
        </div>
        <div class="space-y-4 px-5 py-5">
          <div class="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1">
            <button
              type="button"
              class="flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              :class="
                paymentMode === 'paid'
                  ? 'bg-surface text-gray-900 shadow-sm font-semibold'
                  : 'text-gray-500 hover:text-gray-900'
              "
              @click="paymentMode = 'paid'"
            >
              <Icon name="lucide:check-circle" class="h-3.5 w-3.5 text-success" />
              Paid — cash or manual
            </button>
            <button
              type="button"
              class="flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              :class="
                paymentMode === 'draft'
                  ? 'bg-surface text-gray-900 shadow-sm font-semibold'
                  : 'text-gray-500 hover:text-gray-900'
              "
              @click="paymentMode = 'draft'"
            >
              <Icon name="lucide:file-text" class="h-3.5 w-3.5 text-gray-400" />
              Save as draft
            </button>
          </div>

          <div v-if="paymentMode === 'paid'" class="max-w-sm">
            <UiInput
              v-model="paymentReference"
              label="Payment reference (optional)"
              placeholder="Leave blank to generate one"
            />
          </div>
          <p v-else class="text-xs text-gray-500">
            Draft orders do not move stock or record a payment until marked paid.
          </p>
        </div>
      </section>

      <section class="rounded-xl border border-gray-200 bg-surface">
        <div class="border-b border-gray-200 px-5 py-4">
          <h2 class="text-base font-semibold text-gray-900">Order notes</h2>
        </div>
        <div class="px-5 py-5">
          <textarea
            v-model="orderNotes"
            rows="3"
            placeholder="Pickup on Saturday, gift wrap, etc."
            class="w-full rounded-md border border-gray-200 bg-surface px-3 py-2 text-sm text-gray-700 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
          />
        </div>
      </section>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <NuxtLink
          to="/orders"
          class="text-sm font-medium text-gray-500 hover:text-gray-900"
        >
          Cancel
        </NuxtLink>

        <div class="flex items-center gap-4">
          <p v-if="formError" class="text-xs font-medium text-destructive max-w-xs text-right">
            {{ formError }}
          </p>
          <div class="text-right">
            <p class="text-[11px] uppercase tracking-wider text-gray-500">Total</p>
            <p class="text-lg font-semibold tabular-nums text-gray-900">
              {{ formatMoney(total, { currency, decimals: 2 }) }}
            </p>
          </div>
          <UiButton
            variant="primary"
            size="lg"
            :loading="isSubmitting"
            :disabled="!canEdit || productsPending"
            @click="saveOrder"
          >
            Save order
          </UiButton>
        </div>
      </div>
    </div>
  </div>
</template>
