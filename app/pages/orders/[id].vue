<script setup lang="ts">
import type { OrderStatus } from '~/utils/orders';

interface OrderItem {
  id: string;
  productName: string;
  variantName: string | null;
  sku: string | null;
  quantity: number;
  unitPrice: number;
  listUnitPrice: number | null;
  priceOverrideReason: string | null;
  lineTotal: number;
}

interface OrderCustomer {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
  address?: string | null;
  notes?: string | null;
}

interface OrderAddress {
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postcode: string | null;
  country: string;
}

interface OrderPayment {
  id: string;
  provider: string;
  reference: string;
  amount: number;
  currency: string;
  status: string;
  channel: string | null;
  paidAt: string | null;
}

interface OrderDetail {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  channel: string;
  paymentStatus: string;
  paymentProvider: string | null;
  currency: string;
  subtotal: number;
  discount: number;
  delivery: number;
  total: number;
  notes: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  fulfilledAt: string | null;
  cancelledAt: string | null;
  customer: OrderCustomer | null;
  deliveryAddress: OrderAddress | null;
  deliveryAddressJson: OrderAddress | null;
  fulfilment: 'delivery' | 'pickup';
  items: OrderItem[];
  payments: OrderPayment[];
}

interface OrderAction {
  status: OrderStatus;
  label: string;
  variant: 'primary' | 'secondary' | 'destructive' | 'outline';
  confirm?: string;
}

const route = useRoute();
const toast = useToast();
const { settings } = useSettings();
const { isAdmin, canEdit } = useAuth();

const orderId = computed(() => String(route.params.id));
const currency = computed(
  () => settings.value?.currency || order.value?.currency || 'NGN'
);

const { data: order, pending, error, refresh } = await useFetch<OrderDetail>(
  () => `/api/orders/${orderId.value}`,
  { key: `order-${orderId.value}` }
);

const loadError = computed(() => {
  const fetchError = error.value as any;
  return (
    fetchError?.data?.message ??
    fetchError?.message ??
    (fetchError ? 'The order could not be loaded' : '')
  );
});

const actionError = ref('');
const pendingAction = ref<OrderStatus | null>(null);

const address = computed(() => {
  if (!isAdmin.value) return null;
  return order.value?.deliveryAddress ?? order.value?.deliveryAddressJson ?? null;
});

const paymentStatusMeta = computed(() => {
  const status = order.value?.paymentStatus ?? 'pending';
  switch (status) {
    case 'paid':
      return { label: 'Paid', class: 'bg-success-muted text-success border-success/25' };
    case 'failed':
      return {
        label: 'Failed',
        class: 'bg-destructive-muted text-destructive border-destructive/25',
      };
    case 'refunded':
      return { label: 'Refunded', class: 'bg-violet-muted text-violet border-violet/25' };
    case 'partial':
      return {
        label: 'Partial',
        class: 'bg-warning-muted text-warning border-warning/25',
      };
    default:
      return { label: 'Pending', class: 'bg-gray-100 text-gray-500 border-gray-200' };
  }
});

const actions = computed<OrderAction[]>(() => {
  if (!canEdit.value || !order.value) return [];

  switch (order.value.status) {
    case 'draft':
      return [
        { status: 'paid', label: 'Mark paid', variant: 'primary' },
        {
          status: 'cancelled',
          label: 'Cancel order',
          variant: 'destructive',
          confirm: 'Cancel this order? No stock or payment has moved.',
        },
      ];
    case 'pending':
      return [
        { status: 'confirmed', label: 'Confirm order', variant: 'secondary' },
        { status: 'paid', label: 'Mark paid', variant: 'primary' },
        {
          status: 'cancelled',
          label: 'Cancel order',
          variant: 'destructive',
          confirm: 'Cancel this order?',
        },
      ];
    case 'confirmed':
      return [
        { status: 'paid', label: 'Mark paid', variant: 'primary' },
        {
          status: 'cancelled',
          label: 'Cancel order',
          variant: 'destructive',
          confirm: 'Cancel this order?',
        },
      ];
    case 'payment_review':
      return [
        { status: 'paid', label: 'Retry payment', variant: 'primary' },
        {
          status: 'cancelled',
          label: 'Cancel order',
          variant: 'destructive',
          confirm: 'Cancel this order? Stock will be restored.',
        },
      ];
    case 'unmatched':
      return [
        { status: 'confirmed', label: 'Mark confirmed', variant: 'secondary' },
        {
          status: 'cancelled',
          label: 'Cancel order',
          variant: 'destructive',
          confirm:
            'Cancel this unmatched order? No stock moved, so there is nothing to restore.',
        },
      ];
    case 'paid':
      return [
        { status: 'fulfilled', label: 'Mark fulfilled', variant: 'primary' },
        {
          status: 'cancelled',
          label: 'Cancel order',
          variant: 'destructive',
          confirm: 'Cancel this paid order? Stock will be restored and customer totals reversed.',
        },
      ];
    case 'fulfilled':
      return [{ status: 'closed', label: 'Close order', variant: 'secondary' }];
    default:
      return [];
  }
});

function itemListPrice(item: OrderItem) {
  return item.listUnitPrice ?? item.unitPrice;
}

function hasOverride(item: OrderItem) {
  return (
    Math.round(itemListPrice(item) * 100) !== Math.round(item.unitPrice * 100)
  );
}

function formatQuantity(value: number) {
  return formatDecimal(value, {
    decimals: Number.isInteger(value) ? 0 : 3,
  });
}

function channelLabel(channel: string) {
  if (channel === 'manual') return 'Manual';
  if (channel === 'storefront') return 'Storefront';
  return channel;
}

async function updateStatus(action: OrderAction) {
  if (action.confirm && !window.confirm(action.confirm)) return;

  actionError.value = '';
  pendingAction.value = action.status;

  try {
    await $fetch(`/api/orders/${orderId.value}`, {
      method: 'PUT',
      body: { status: action.status },
    });

    await refresh();
    clearNuxtData('orders-list');

    toast.success('Order updated', `Status changed to ${action.label.toLowerCase()}`);
  } catch (fetchError: any) {
    const unavailable =
      fetchError?.data?.unavailable ?? fetchError?.data?.data?.unavailable ?? [];
    const message =
      fetchError?.data?.message ??
      fetchError?.message ??
      'The order could not be updated';

    actionError.value = Array.isArray(unavailable) && unavailable.length
      ? `${message}: ${unavailable
          .map((item: any) => `${item.name} (${item.available} available)`)
          .join(', ')}`
      : message;

    toast.error('Order not updated', message);
  } finally {
    pendingAction.value = null;
  }
}
</script>

<template>
  <div class="mx-auto max-w-6xl space-y-6">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <NuxtLink
          to="/orders"
          class="inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-900"
        >
          <Icon name="lucide:arrow-left" class="h-3.5 w-3.5" />
          Orders
        </NuxtLink>

        <div v-if="order" class="mt-2 flex flex-wrap items-center gap-3">
          <h1 class="text-2xl font-semibold tracking-tight text-gray-900">
            {{ order.orderNumber }}
          </h1>
          <span
            class="inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
            :class="orderStatusMeta(order.status).class"
          >
            {{ orderStatusMeta(order.status).label }}
          </span>
        </div>
        <div v-else class="mt-2 h-8 w-48 animate-pulse rounded bg-gray-100" />

        <p v-if="order" class="mt-1 text-sm text-gray-500">
          {{ channelLabel(order.channel) }} order · Created
          {{ formatOrderDate(order.createdAt, true) }}
        </p>
      </div>

      <div v-if="order" class="flex flex-wrap items-center gap-2">
        <UiButton
          v-for="action in actions"
          :key="action.status"
          :variant="action.variant"
          :loading="pendingAction === action.status"
          :disabled="pendingAction !== null"
          @click="updateStatus(action)"
        >
          {{ action.label }}
        </UiButton>
      </div>
    </div>

    <div
      v-if="loadError"
      class="flex items-start gap-3 rounded-xl border border-destructive/25 bg-destructive-muted px-4 py-3"
    >
      <Icon name="lucide:triangle-alert" class="mt-0.5 h-4 w-4 text-destructive" />
      <div>
        <p class="text-sm font-medium text-destructive">Unable to load order</p>
        <p class="mt-0.5 text-sm text-gray-600">{{ loadError }}</p>
      </div>
    </div>

    <div
      v-if="actionError"
      class="flex items-start gap-3 rounded-xl border border-destructive/25 bg-destructive-muted px-4 py-3"
    >
      <Icon name="lucide:triangle-alert" class="mt-0.5 h-4 w-4 text-destructive" />
      <p class="text-sm text-destructive">{{ actionError }}</p>
    </div>

    <div v-if="pending" class="space-y-4">
      <div class="h-40 animate-pulse rounded-xl bg-gray-100" />
      <div class="h-64 animate-pulse rounded-xl bg-gray-100" />
    </div>

    <div v-else-if="order" class="grid gap-6 lg:grid-cols-3">
      <div class="space-y-6 lg:col-span-2">
        <section class="rounded-xl border border-gray-200 bg-surface">
          <div class="flex items-center justify-between border-b border-gray-200 px-5 py-4">
            <h2 class="text-base font-semibold text-gray-900">Items</h2>
            <span class="text-xs text-gray-500">
              {{ formatQuantity(order.items.reduce((sum, item) => sum + item.quantity, 0)) }}
              units
            </span>
          </div>

          <div class="divide-y divide-gray-100">
            <div
              v-for="item in order.items"
              :key="item.id"
              class="grid gap-3 px-5 py-4 sm:grid-cols-12 sm:items-start"
            >
              <div class="sm:col-span-5">
                <p class="text-sm font-medium text-gray-900">
                  {{ item.productName }}
                </p>
                <p class="mt-0.5 text-xs text-gray-500">
                  {{ item.variantName || 'No variant' }}
                  <span v-if="item.sku" class="mx-1.5 text-gray-300">·</span>
                  <span v-if="item.sku">{{ item.sku }}</span>
                </p>
                <p
                  v-if="hasOverride(item)"
                  class="mt-1.5 text-xs text-warning"
                >
                  {{ item.priceOverrideReason || 'No reason recorded' }}
                </p>
              </div>

              <div class="text-xs sm:col-span-2">
                <p class="text-gray-500">Qty</p>
                <p class="mt-0.5 font-medium tabular-nums text-gray-900">
                  {{ formatQuantity(item.quantity) }}
                </p>
              </div>

              <div class="text-xs sm:col-span-3">
                <p class="text-gray-500">Price</p>
                <p class="mt-0.5 tabular-nums text-gray-900">
                  {{ formatMoney(item.unitPrice, { currency, decimals: 2 }) }}
                  <span
                    v-if="hasOverride(item)"
                    class="ml-1 text-[11px] text-gray-400 line-through"
                  >
                    {{ formatMoney(itemListPrice(item), { currency, decimals: 2 }) }}
                  </span>
                </p>
              </div>

              <div class="text-xs sm:col-span-2 sm:text-right">
                <p class="text-gray-500">Line total</p>
                <p class="mt-0.5 font-medium tabular-nums text-gray-900">
                  {{ formatMoney(item.lineTotal, { currency, decimals: 2 }) }}
                </p>
              </div>
            </div>

            <div v-if="!order.items.length" class="px-5 py-8 text-center text-sm text-gray-500">
              No items on this order.
            </div>
          </div>

          <div class="border-t border-gray-200 px-5 py-4">
            <dl class="ml-auto max-w-xs space-y-1.5 text-sm">
              <div class="flex justify-between gap-4">
                <dt class="text-gray-500">Subtotal</dt>
                <dd class="tabular-nums text-gray-900">
                  {{ formatMoney(order.subtotal, { currency, decimals: 2 }) }}
                </dd>
              </div>
              <div v-if="order.discount" class="flex justify-between gap-4">
                <dt class="text-gray-500">Discount</dt>
                <dd class="tabular-nums text-gray-900">
                  −{{ formatMoney(order.discount, { currency, decimals: 2 }) }}
                </dd>
              </div>
              <div class="flex justify-between gap-4">
                <dt class="text-gray-500">Delivery</dt>
                <dd class="tabular-nums text-gray-900">
                  {{ formatMoney(order.delivery, { currency, decimals: 2 }) }}
                </dd>
              </div>
              <div class="flex justify-between gap-4 border-t border-gray-200 pt-2 text-base font-semibold">
                <dt class="text-gray-900">Total</dt>
                <dd class="tabular-nums text-gray-900">
                  {{ formatMoney(order.total, { currency, decimals: 2 }) }}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section class="rounded-xl border border-gray-200 bg-surface">
          <div class="border-b border-gray-200 px-5 py-4">
            <h2 class="text-base font-semibold text-gray-900">Payments</h2>
          </div>
          <div class="divide-y divide-gray-100">
            <div
              v-for="payment in order.payments"
              :key="payment.id"
              class="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
            >
              <div>
                <p class="text-sm font-medium capitalize text-gray-900">
                  {{ payment.provider }}
                </p>
                <p class="mt-0.5 font-mono text-[11px] text-gray-500">
                  {{ payment.reference }}
                </p>
                <p class="mt-0.5 text-xs text-gray-500">
                  {{ payment.paidAt ? formatOrderDate(payment.paidAt, true) : 'Not paid' }}
                </p>
              </div>
              <div class="text-right">
                <p class="text-sm font-medium tabular-nums text-gray-900">
                  {{ formatMoney(payment.amount, { currency, decimals: 2 }) }}
                </p>
                <p class="mt-0.5 text-[11px] capitalize text-gray-500">
                  {{ payment.status }}
                </p>
              </div>
            </div>
            <div v-if="!order.payments.length" class="px-5 py-8 text-center text-sm text-gray-500">
              No payment has been recorded.
            </div>
          </div>
        </section>

        <section v-if="order.notes" class="rounded-xl border border-gray-200 bg-surface">
          <div class="border-b border-gray-200 px-5 py-4">
            <h2 class="text-base font-semibold text-gray-900">Notes</h2>
          </div>
          <p class="whitespace-pre-wrap px-5 py-4 text-sm text-gray-700">
            {{ order.notes }}
          </p>
        </section>
      </div>

      <div class="space-y-6">
        <section class="rounded-xl border border-gray-200 bg-surface">
          <div class="border-b border-gray-200 px-5 py-4">
            <h2 class="text-base font-semibold text-gray-900">Customer</h2>
          </div>
          <div class="space-y-3 px-5 py-4">
            <p class="text-sm font-medium text-gray-900">
              {{ order.customer?.name || 'Guest customer' }}
            </p>

            <template v-if="isAdmin && order.customer">
              <div v-if="order.customer.phone" class="text-sm">
                <p class="text-[11px] uppercase tracking-wider text-gray-500">Phone</p>
                <p class="mt-0.5 text-gray-700">{{ order.customer.phone }}</p>
              </div>
              <div v-if="order.customer.email" class="text-sm">
                <p class="text-[11px] uppercase tracking-wider text-gray-500">Email</p>
                <p class="mt-0.5 break-all text-gray-700">{{ order.customer.email }}</p>
              </div>
              <div v-if="order.customer.notes" class="text-sm">
                <p class="text-[11px] uppercase tracking-wider text-gray-500">Customer notes</p>
                <p class="mt-0.5 whitespace-pre-wrap text-gray-700">
                  {{ order.customer.notes }}
                </p>
              </div>
            </template>

            <p v-else-if="!isAdmin" class="text-xs text-gray-500">
              Contact details are hidden for your role.
            </p>
          </div>
        </section>

        <section class="rounded-xl border border-gray-200 bg-surface">
          <div class="border-b border-gray-200 px-5 py-4">
            <h2 class="text-base font-semibold text-gray-900">Fulfilment</h2>
          </div>
          <div class="px-5 py-4">
            <span
              class="inline-flex rounded-full border border-gray-200 bg-gray-50 px-2.5 py-0.5 text-[11px] font-medium text-gray-600"
            >
              {{ order.fulfilment === 'delivery' ? 'Delivery' : 'Pickup' }}
            </span>

            <div v-if="order.fulfilment === 'delivery' && address" class="mt-3 text-sm text-gray-700">
              <p>{{ address.line1 }}</p>
              <p v-if="address.line2">{{ address.line2 }}</p>
              <p>{{ address.city }}, {{ address.state }}</p>
              <p v-if="address.postcode">{{ address.postcode }}</p>
              <p>{{ address.country }}</p>
            </div>
            <p
              v-else-if="order.fulfilment === 'delivery' && !isAdmin"
              class="mt-3 text-xs text-gray-500"
            >
              Delivery address is hidden for your role.
            </p>
            <p v-else-if="order.fulfilment === 'delivery'" class="mt-3 text-xs text-gray-500">
              No address is attached to this order.
            </p>
            <p v-else class="mt-3 text-xs text-gray-500">
              The customer collects this order.
            </p>
          </div>
        </section>

        <section class="rounded-xl border border-gray-200 bg-surface">
          <div class="border-b border-gray-200 px-5 py-4">
            <h2 class="text-base font-semibold text-gray-900">Payment status</h2>
          </div>
          <div class="space-y-3 px-5 py-4 text-sm">
            <div class="flex items-center justify-between gap-3">
              <span class="text-gray-500">Status</span>
              <span
                class="inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                :class="paymentStatusMeta.class"
              >
                {{ paymentStatusMeta.label }}
              </span>
            </div>
            <div v-if="order.paymentProvider" class="flex items-center justify-between gap-3">
              <span class="text-gray-500">Provider</span>
              <span class="capitalize text-gray-900">{{ order.paymentProvider }}</span>
            </div>
          </div>
        </section>

        <section class="rounded-xl border border-gray-200 bg-surface">
          <div class="border-b border-gray-200 px-5 py-4">
            <h2 class="text-base font-semibold text-gray-900">Timeline</h2>
          </div>
          <dl class="space-y-3 px-5 py-4 text-xs">
            <div class="flex justify-between gap-3">
              <dt class="text-gray-500">Created</dt>
              <dd class="text-right text-gray-700">
                {{ formatOrderDate(order.createdAt, true) }}
              </dd>
            </div>
            <div class="flex justify-between gap-3">
              <dt class="text-gray-500">Updated</dt>
              <dd class="text-right text-gray-700">
                {{ formatOrderDate(order.updatedAt, true) }}
              </dd>
            </div>
            <div v-if="order.fulfilledAt" class="flex justify-between gap-3">
              <dt class="text-gray-500">Fulfilled</dt>
              <dd class="text-right text-gray-700">
                {{ formatOrderDate(order.fulfilledAt, true) }}
              </dd>
            </div>
            <div v-if="order.cancelledAt" class="flex justify-between gap-3">
              <dt class="text-gray-500">Cancelled</dt>
              <dd class="text-right text-gray-700">
                {{ formatOrderDate(order.cancelledAt, true) }}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  </div>
</template>
