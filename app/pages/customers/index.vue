<script setup lang="ts">
interface Customer {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  orderCount: number;
  totalSpent: number;
  lastOrderAt: string | null;
  segment: 'new' | 'returning' | 'vip' | 'at_risk';
}


const search = ref('');
const segment = ref<'all' | Customer['segment']>('all');

// ⚠️ The `customers` table does not exist yet (BACKEND-ROADMAP.md B4). Customers
// are created automatically from checkout, so there is genuinely nothing to list
// until orders exist. Honest empty state rather than invented rows.
const rows = computed<Customer[]>(() => []);


const SEGMENT_META = {
  vip: 'bg-violet-muted text-violet border-violet/25',
  returning: 'bg-success-muted text-success border-success/25',
  new: 'bg-primary-950 text-primary-400 border-primary-300/25',
  at_risk: 'bg-warning-muted text-warning border-warning/25',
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

      <UiButton variant="secondary" disabled title="Available once customers are connected">
        <Icon name="lucide:download" class="mr-1.5 h-4 w-4" />
        Export
      </UiButton>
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
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">0</p>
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
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">0</p>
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
        <p class="mt-3 text-3xl font-semibold tabular-nums text-gray-900">0</p>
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
        <p class="mt-3 text-3xl font-semibold tabular-nums text-warning">0</p>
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
          placeholder="Search name, email or phone…"
          aria-label="Search customers"
          disabled
        />
      </div>

      <select
        v-model="segment"
        aria-label="Filter by segment"
        disabled
        class="rounded-md border border-gray-300 bg-surface px-3 py-2 text-sm text-gray-500 hover:bg-gray-100 focus:border-primary-600 focus:outline-none"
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
        <p class="text-xs text-gray-500">0 customers</p>
      </div>

      <div v-if="rows.length === 0" class="px-5 py-16 text-center">
        <span class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
          <Icon name="lucide:users" class="h-5 w-5 text-gray-500" />
        </span>
        <p class="mt-4 text-sm font-medium text-gray-900">No customers yet</p>
        <p class="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-gray-500">
          Your customer list fills itself the moment someone checks out on your
          storefront.
        </p>
        <p
          class="mx-auto mt-4 max-w-sm rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-[11px] text-gray-500"
        >
          This screen is ready. It starts filling once order storage is connected.
        </p>
      </div>
    </div>
  </div>
</template>