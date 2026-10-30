<script setup lang="ts">
type Segment = 'new' | 'returning' | 'vip' | 'at_risk';

interface CustomerRow {
  id: string;
  name: string;
  orderCount: number;
  totalSpent: number;
  firstOrderAt: string | null;
  lastOrderAt: string | null;
  segment: Segment;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
  address?: string | null;
}

interface CustomersResponse {
  stats: {
    totalCustomers: number;
    newThisMonth: number;
    repeatCustomers: number;
    atRisk: number;
  };
  customers: CustomerRow[];
}

const toast = useToast();
const { settings } = useSettings();
const { isAdmin, canEdit } = useAuth();

const isAddModalOpen = ref(false);
const customerFormError = ref('');
const isSavingCustomer = ref(false);
const customerErrors = reactive<Record<string, string>>({});

const newCustomer = reactive({
  name: '',
  phone: '',
  email: '',
  line1: '',
  city: '',
  state: '',
  notes: '',
});

function openAddModal() {
  newCustomer.name = '';
  newCustomer.phone = '';
  newCustomer.email = '';
  newCustomer.line1 = '';
  newCustomer.city = '';
  newCustomer.state = '';
  newCustomer.notes = '';
  customerFormError.value = '';
  Object.keys(customerErrors).forEach((k) => delete customerErrors[k]);
  isAddModalOpen.value = true;
}

async function handleAddCustomer() {
  Object.keys(customerErrors).forEach((k) => delete customerErrors[k]);
  customerFormError.value = '';

  if (!newCustomer.name.trim()) {
    customerErrors.name = 'Customer name is required';
    return;
  }

  isSavingCustomer.value = true;
  try {
    await $fetch('/api/customers', {
      method: 'POST',
      body: {
        name: newCustomer.name.trim(),
        phone: newCustomer.phone.trim() || undefined,
        email: newCustomer.email.trim() || undefined,
        notes: newCustomer.notes.trim() || undefined,
        address: (newCustomer.line1.trim() || newCustomer.city.trim() || newCustomer.state.trim())
          ? {
              line1: newCustomer.line1.trim(),
              city: newCustomer.city.trim(),
              state: newCustomer.state.trim(),
            }
          : undefined,
      },
    });

    toast.success('Customer added', `${newCustomer.name} was added successfully.`);
    isAddModalOpen.value = false;
    await refresh();
  } catch (err: any) {
    const msg = err?.data?.message || err?.message || 'Failed to add customer';
    customerFormError.value = msg;
    toast.error('Error', msg);
  } finally {
    isSavingCustomer.value = false;
  }
}

const currency = computed(() => settings.value?.currency || 'NGN');

const search = ref('');
const segment = ref<'all' | Segment>('all');

const { data, pending, refresh } = await useFetch<CustomersResponse>(
  '/api/customers',
  {
    query: { search, segment },
    watch: [search, segment],
  }
);

const stats = computed(
  () =>
    data.value?.stats ?? {
      totalCustomers: 0,
      newThisMonth: 0,
      repeatCustomers: 0,
      atRisk: 0,
    }
);

const rows = computed<CustomerRow[]>(() => data.value?.customers ?? []);

const SEGMENT_META = {
  vip: 'bg-violet-muted text-violet border-violet/25',
  returning: 'bg-success-muted text-success border-success/25',
  new: 'bg-primary-950 text-primary-400 border-primary-300/25',
  at_risk: 'bg-warning-muted text-warning border-warning/25',
} as const;

const SEGMENT_LABEL = {
  vip: 'VIP',
  returning: 'Returning',
  new: 'New',
  at_risk: 'At risk',
} as const;

const SEGMENTS = [
  { value: 'all', label: 'All segments' },
  { value: 'new', label: 'New' },
  { value: 'returning', label: 'Returning' },
  { value: 'vip', label: 'VIP' },
  { value: 'at_risk', label: 'At risk' },
] as const;

function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
}

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
</script>

<template>
  <div class="space-y-6">
    <!-- Header -->
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-gray-900">Customers</h1>
        <p class="mt-1 text-sm text-gray-500">
          Everyone who has ordered from your storefront.
        </p>
      </div>

      <div class="flex items-center gap-3">
        <UiButton
          variant="secondary"
          :disabled="pending"
          title="Reload customers"
          @click="refresh()"
        >
          <Icon name="lucide:refresh-cw" class="mr-1.5 h-4 w-4" />
          Refresh
        </UiButton>
        <UiButton
          v-if="canEdit"
          variant="primary"
          @click="openAddModal"
        >
          <Icon name="lucide:user-plus" class="mr-1.5 h-4 w-4" />
          Add customer
        </UiButton>
      </div>
    </div>

    <!-- Stats -->
    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <div class="flex items-start justify-between">
          <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
            Total customers
          </p>
          <span class="rounded-lg bg-primary-950 p-2 text-primary-400">
            <Icon name="lucide:users" class="h-4 w-4" />
          </span>
        </div>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
          {{ stats.totalCustomers.toLocaleString() }}
        </p>
        <p class="mt-1 text-xs text-gray-500">all time</p>
      </div>

      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <div class="flex items-start justify-between">
          <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
            New this month
          </p>
          <span class="rounded-lg bg-success-muted p-2 text-success">
            <Icon name="lucide:user-plus" class="h-4 w-4" />
          </span>
        </div>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
          {{ stats.newThisMonth.toLocaleString() }}
        </p>
        <p class="mt-1 text-xs text-gray-500">first-time buyers</p>
      </div>

      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <div class="flex items-start justify-between">
          <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
            Repeat customers
          </p>
          <span class="rounded-lg bg-violet-muted p-2 text-violet">
            <Icon name="lucide:award" class="h-4 w-4" />
          </span>
        </div>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">
          {{ stats.repeatCustomers.toLocaleString() }}
        </p>
        <p class="mt-1 text-xs text-gray-500">ordered more than once</p>
      </div>

      <div class="rounded-xl border border-gray-200 bg-surface p-5">
        <div class="flex items-start justify-between">
          <p class="text-[11px] font-medium uppercase tracking-wider text-gray-500">
            At risk
          </p>
          <span class="rounded-lg bg-warning-muted p-2 text-warning">
            <Icon name="lucide:triangle-alert" class="h-4 w-4" />
          </span>
        </div>
        <p class="mt-3 text-3xl font-semibold tabular-nums text-warning">
          {{ stats.atRisk.toLocaleString() }}
        </p>
        <p class="mt-1 text-xs text-gray-500">no order in 90 days</p>
      </div>
    </div>

    <!-- Notice -->
    <div
      class="flex items-start gap-3 rounded-xl border border-primary-200 bg-primary-950/40 px-4 py-3"
    >
      <Icon name="lucide:info" class="mt-0.5 h-4 w-4 shrink-0 text-primary-400" />
      <p class="text-sm text-gray-600">
        Customers are created and updated automatically from checkout. You do not
        need to add them by hand.
      </p>
    </div>

    <!-- Filters -->
    <div class="flex flex-wrap items-center gap-3">
      <div class="min-w-52 flex-1">
        <UiInput
          v-model="search"
          type="search"
          :placeholder="
            isAdmin ? 'Search name, email or phone…' : 'Search by customer name…'
          "
          aria-label="Search customers"
        />
      </div>

      <select
        v-model="segment"
        aria-label="Filter by segment"
        class="rounded-md border border-gray-300 bg-surface px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 focus:border-primary-600 focus:outline-none"
      >
        <option v-for="s in SEGMENTS" :key="s.value" :value="s.value">
          {{ s.label }}
        </option>
      </select>
    </div>

    <!-- Table -->
    <div class="overflow-hidden rounded-xl border border-gray-200 bg-surface">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4">
        <h2 class="text-base font-semibold text-gray-900">All customers</h2>
        <p class="text-xs text-gray-500">
          {{ pending ? 'Loading…' : `${rows.length} customers` }}
        </p>
      </div>

      <div v-if="pending && !rows.length" class="px-5 py-16 text-center">
        <Icon name="lucide:loader-circle" class="mx-auto h-5 w-5 animate-spin text-gray-400" />
        <p class="mt-3 text-sm text-gray-500">Loading customers…</p>
      </div>

      <div v-else-if="rows.length === 0" class="px-5 py-16 text-center">
        <span class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
          <Icon name="lucide:users" class="h-5 w-5 text-gray-500" />
        </span>
        <p class="mt-4 text-sm font-medium text-gray-900">No customers yet</p>
        <p class="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-gray-500">
          Your customer list fills itself the moment someone checks out or you
          record a manual sale.
        </p>
      </div>

      <div v-else class="overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead class="border-b border-gray-200 bg-gray-50/80">
            <tr class="text-[11px] uppercase tracking-wider text-gray-500">
              <th class="px-5 py-3 font-medium">Customer</th>
              <th v-if="isAdmin" class="px-5 py-3 font-medium">Contact</th>
              <th class="px-5 py-3 font-medium">Orders</th>
              <th class="px-5 py-3 font-medium">Total spent</th>
              <th class="px-5 py-3 font-medium">Last order</th>
              <th class="px-5 py-3 font-medium">Segment</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="customer in rows" :key="customer.id" class="hover:bg-gray-50">
              <td class="px-5 py-3.5">
                <div class="flex items-center gap-3">
                  <span
                    class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-950 text-xs font-semibold text-primary-400"
                  >
                    {{ initials(customer.name) }}
                  </span>
                  <div>
                    <p class="font-medium text-gray-900">{{ customer.name }}</p>
                    <p v-if="customer.city" class="text-xs text-gray-500">
                      {{ customer.city }}
                    </p>
                  </div>
                </div>
              </td>
              <td v-if="isAdmin" class="px-5 py-3.5 text-gray-600">
                <p>{{ customer.email || '—' }}</p>
                <p class="text-xs text-gray-500">{{ customer.phone || '—' }}</p>
              </td>
              <td class="px-5 py-3.5 tabular-nums text-gray-600">
                {{ customer.orderCount }}
              </td>
              <td class="whitespace-nowrap px-5 py-3.5 tabular-nums text-gray-900">
                {{ formatMoney(customer.totalSpent, { currency: currency }) }}
              </td>
              <td class="whitespace-nowrap px-5 py-3.5 text-gray-500">
                {{ formatDate(customer.lastOrderAt) }}
              </td>
              <td class="px-5 py-3.5">
                <span
                  class="inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-medium"
                  :class="SEGMENT_META[customer.segment]"
                >
                  {{ SEGMENT_LABEL[customer.segment] }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Add Customer Modal -->
    <UiModal
      v-model:open="isAddModalOpen"
      title="Add new customer"
      description="Create a customer record for walk-in or direct sales."
      size="lg"
    >
      <form class="space-y-4" @submit.prevent="handleAddCustomer">
        <div
          v-if="customerFormError"
          class="flex items-start gap-2.5 rounded-lg border border-destructive/25 bg-destructive-muted p-3 text-xs text-destructive"
        >
          <Icon name="lucide:triangle-alert" class="mt-0.5 h-4 w-4 shrink-0" />
          <span>{{ customerFormError }}</span>
        </div>

        <div class="grid gap-4 sm:grid-cols-2">
          <UiInput
            v-model="newCustomer.name"
            label="Name *"
            placeholder="e.g. Amaka Obi"
            :error="customerErrors.name"
            :disabled="isSavingCustomer"
          />
          <UiInput
            v-model="newCustomer.phone"
            label="Phone"
            placeholder="0803 123 4567"
            :disabled="isSavingCustomer"
          />
          <UiInput
            v-model="newCustomer.email"
            type="email"
            label="Email"
            placeholder="amaka@example.com"
            :disabled="isSavingCustomer"
          />
          <UiInput
            v-model="newCustomer.city"
            label="City"
            placeholder="Ikeja"
            :disabled="isSavingCustomer"
          />
        </div>

        <UiInput
          v-model="newCustomer.line1"
          label="Street address"
          placeholder="12 Allen Avenue"
          :disabled="isSavingCustomer"
        />

        <div class="grid gap-4 sm:grid-cols-2">
          <UiInput
            v-model="newCustomer.state"
            label="State"
            placeholder="Lagos"
            :disabled="isSavingCustomer"
          />
          <UiInput
            v-model="newCustomer.notes"
            label="Notes"
            placeholder="Prefers weekend delivery"
            :disabled="isSavingCustomer"
          />
        </div>
      </form>

      <template #footer>
        <UiButton
          variant="secondary"
          :disabled="isSavingCustomer"
          @click="isAddModalOpen = false"
        >
          Cancel
        </UiButton>
        <UiButton
          variant="primary"
          :loading="isSavingCustomer"
          @click="handleAddCustomer"
        >
          Save customer
        </UiButton>
      </template>
    </UiModal>
  </div>
</template>
