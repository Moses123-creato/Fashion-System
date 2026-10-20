<script setup lang="ts">
import { VueDraggable } from 'vue-draggable-plus';

const { data: stats, pending } = await useFetch('/api/dashboard/stats');
const { settings } = useSettings();
const { isAdmin } = useAuth();

// Review period. 'month' = calendar month to date, '30d' = rolling, 'quarter' =
// last 3 months. Drives the "what was used" figures — those are a flow over time,
// unlike the valuation cards which are a snapshot of what is on the shelf now.
const PERIODS = [
  { value: 'month', label: 'This month' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'quarter', label: 'Last 3 months' },
] as const;
type PeriodKey = (typeof PERIODS)[number]['value'];
const period = ref<PeriodKey>('month');
const { data: chartData, pending: chartsPending, refresh: refreshCharts } =
  await useFetch('/api/dashboard/charts', { query: { period } });

watch(period, () => refreshCharts());
const {
  widgets,
  visibleWidgets,
  isEditMode,
  updateWidgetOrder,
  toggleWidgetVisibility,
  cycleWidgetWidth,
  cycleWidgetHeight,
  resetToDefault,
} = useDashboardWidgets();

function formatCurrency(value: number): string {
  // 'en-NG' rather than the previous 'fr-FR', which spaced thousands
  // ("528 000 €") and placed the symbol after the number.
  const currency = settings.value?.currency || 'NGN';
  const locale = currency === 'NGN' ? 'en-NG' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(date: Date | string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date));
}

const statCards = computed(() => [
  { id: 'total-products', value: stats.value?.totalProducts ?? 0, alert: false },
  { id: 'low-stock', value: stats.value?.lowStockCount ?? 0, alert: (stats.value?.lowStockCount ?? 0) > 0 },
  { id: 'active-suppliers', value: stats.value?.totalSuppliers ?? 0, alert: false },
  { id: 'valuation-finished', value: formatCurrency(stats.value?.finishedStockValue ?? 0), alert: false },
  { id: 'valuation-raw', value: formatCurrency(stats.value?.rawMaterialStockValue ?? 0), alert: false },
  { id: 'material-used', value: formatCurrency(chartData.value?.periodUsage?.materialValue ?? 0), alert: false },
  { id: 'sold-value', value: formatCurrency(chartData.value?.periodUsage?.soldValue ?? 0), alert: false },
]);

function getStatValue(id: string) {
  return statCards.value.find((s) => s.id === id);
}

const ROW_HEIGHT = 140;

// Static accent map — Tailwind cannot resolve class names built at runtime.
const ACCENT = {
  blue: { tile: 'bg-blue-500/10 text-blue-400', strong: 'text-blue-400' },
  amber: { tile: 'bg-amber-500/10 text-amber-400', strong: 'text-amber-400' },
  emerald: { tile: 'bg-emerald-500/10 text-emerald-400', strong: 'text-emerald-400' },
  rose: { tile: 'bg-rose-500/10 text-rose-400', strong: 'text-rose-400' },
  cyan: { tile: 'bg-cyan-500/10 text-cyan-400', strong: 'text-cyan-400' },
  violet: { tile: 'bg-violet-500/10 text-violet-400', strong: 'text-violet-400' },
} as const;

/**
 * Recent Activity entries carry a product icon so the list reads like the
 * Recent Stock Movements table in the approved design. Colour comes from the
 * product type: raw materials amber (components), finished goods emerald
 * (sellable garments).
 */
function movementAccent(m: { product?: { productType?: string | null } | null }) {
  const isMaterial = m.product?.productType === 'raw_material';
  return isMaterial
    ? {
        tile: 'bg-amber-500/10 text-amber-400',
        strong: 'text-amber-400',
        chip: 'bg-amber-500/10 text-amber-400',
        label: 'Material',
        icon: 'lucide:scissors',
      }
    : {
        tile: 'bg-emerald-500/10 text-emerald-400',
        strong: 'text-emerald-400',
        chip: 'bg-emerald-500/10 text-emerald-400',
        label: 'Finished',
        icon: 'lucide:shirt',
      };
}

/** Day only — the movements table reads as a log, not a timestamp. */
function formatDay(date: Date | string | number): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(
    new Date(date)
  );
}

function accent(widget: { accent?: keyof typeof ACCENT }) {
  return ACCENT[widget.accent ?? 'blue'];
}
</script>

<template>
  <div class="space-y-6">
<!-- Stacks below sm: the title and the period control together are wider than a
         390px viewport, which forced the Edit Dashboard button to wrap onto two
         lines (Debug/front-end.md entry 007). -->
      <div class="flex flex-col items-start gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div class="min-w-0">
          <h1 class="text-2xl font-semibold tracking-tight text-gray-900">
          Overview
        </h1>
        <p class="mt-1 text-sm text-gray-500">
          Business intelligence and inventory metrics.
        </p>
      </div>
<div class="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
            <div
              class="flex w-full items-center gap-2 overflow-x-auto rounded-lg border border-gray-200 bg-surface px-3 py-1.5 sm:w-auto sm:flex-none sm:shrink-0"
            >
          <Icon name="lucide:calendar-range" class="h-4 w-4 text-gray-400" />
          <button
            v-for="p in PERIODS"
            :key="p.value"
            type="button"
            class="whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium transition-colors sm:text-xs"
            :class="
              period === p.value
                ? 'bg-primary-500/15 text-primary-700'
                : 'text-gray-500 hover:text-gray-900'
            "
            :aria-pressed="period === p.value"
            @click="period = p.value"
          >
            {{ p.label }}
          </button>
        </div>
        <UiButton
          v-if="isAdmin"
          @click="isEditMode = !isEditMode"
class="w-full shrink-0 sm:w-auto"
            :class="isEditMode ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700' : ''"
        >
          <Icon :name="isEditMode ? 'lucide:check' : 'lucide:layout-grid'" class="mr-2 h-4 w-4" />
          {{ isEditMode ? 'Done' : 'Edit Dashboard' }}
        </UiButton>
      </div>
    </div>

    <div v-if="isEditMode" class="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4">
      <div class="flex items-center justify-between mb-3">
        <h3 class="text-sm font-semibold text-blue-900">Widget Settings</h3>
        <button
          @click="resetToDefault()"
          class="text-xs font-medium text-blue-600 hover:text-blue-800 transition-colors"
        >
          Reset to default
        </button>
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="widget in widgets"
          :key="widget.id"
          @click="toggleWidgetVisibility(widget.id)"
          class="px-3 py-1.5 text-xs font-medium rounded-lg border transition-all"
          :class="widget.visible 
            ? 'bg-surface border-blue-300 text-blue-700 shadow-sm' 
            : 'bg-surface/50 border-gray-200 text-gray-400 hover:text-gray-600 hover:border-gray-300'"
        >
          <Icon :name="widget.icon" class="h-3 w-3 inline mr-1" />
          {{ widget.title }}
        </button>
      </div>
    </div>

    <VueDraggable
      v-model="visibleWidgets"
      :disabled="!isEditMode"
      :animation="200"
      ghost-class="opacity-50"
      class="grid gap-4 grid-cols-2 lg:grid-cols-4"
      :style="{ gridAutoRows: `${ROW_HEIGHT}px` }"
      @update:model-value="updateWidgetOrder"
    >
      <div
        v-for="widget in visibleWidgets"
        :key="widget.id"
        :style="{
          '--w': widget.width,
          gridRow: `span ${widget.height}`,
        }"
        class="dash-cell transition-all"
      >
        <NuxtLink
          v-if="widget.type === 'stat'"
          :to="isEditMode ? undefined : widget.href"
          :class="[
            'group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-surface transition-colors duration-150',
            isEditMode ? 'cursor-grab' : 'hover:border-gray-300',
            getStatValue(widget.id)?.alert ? 'hover:border-amber-500/40' : '',
          ]"
        >
          <div class="flex flex-1 flex-col p-5 min-h-0">
            <div class="flex items-start justify-between">
              <p class="micro-label">
                {{ widget.title }}
              </p>
              <div class="icon-tile h-10 w-10" :class="accent(widget).tile">
                <Icon :name="widget.icon" class="h-5 w-5" />
              </div>
            </div>
            <div class="mt-4 flex items-baseline gap-2">
              <span
                class="tabular text-3xl font-semibold tracking-tight text-white"
                :class="getStatValue(widget.id)?.alert ? accent(widget).strong : ''"
              >
                {{ getStatValue(widget.id)?.value }}
              </span>
            </div>
            <div class="mt-auto pt-3">
              <span
                v-if="widget.id === 'low-stock' && (stats?.lowStockCount ?? 0) > 0"
                class="inline-flex items-center gap-1.5 rounded-md bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-400"
              >
                <Icon name="lucide:triangle-alert" class="h-3 w-3" />
                Action needed
              </span>
              <span
                v-if="isEditMode"
                class="text-xs text-blue-400 opacity-0 transition-opacity group-hover:opacity-100"
              >
                Drag to reorder
              </span>
            </div>
          </div>
        </NuxtLink>

        <div
          v-else
          :class="[
            'flex h-full flex-col overflow-hidden rounded-xl border border-border bg-surface transition-colors duration-150',
            isEditMode ? 'cursor-grab' : 'hover:border-gray-300',
          ]"
        >
          <div class="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
            <div class="micro-label flex items-center gap-2">
              <span class="icon-tile h-6 w-6" :class="accent(widget).tile">
                <Icon :name="widget.icon" class="h-3.5 w-3.5" />
              </span>
              <span>{{ widget.title }}</span>
            </div>
            <NuxtLink
              v-if="widget.href && !isEditMode"
              :to="widget.href"
              class="text-xs font-medium text-gray-500 transition-colors hover:text-white"
            >
              View All
            </NuxtLink>
          </div>

          <div v-if="widget.id === 'stock-velocity'" class="p-5 flex-1 min-h-0">
            <div v-if="chartsPending" class="flex h-full items-center justify-center">
              <Icon name="lucide:loader-circle" class="h-6 w-6 animate-spin text-gray-300" />
            </div>
            <ChartsStockMovementsChart
              v-else-if="chartData?.movementsChart"
              :labels="chartData.movementsChart.labels"
              :stock-in="chartData.movementsChart.stockIn"
              :stock-out="chartData.movementsChart.stockOut"
              height="100%"
            />
            <div v-else class="h-full flex flex-col items-center justify-center text-gray-400 border border-dashed border-gray-200 rounded-lg">
              <Icon name="lucide:chart-column" class="h-8 w-8 mb-2 opacity-30" />
              <span class="text-xs">No movement data yet</span>
            </div>
          </div>

<!-- flex-col, not items-center: the chart must fill the grid cell height and
               scroll internally rather than overflow into the neighbouring card. -->
          <div v-if="widget.id === 'category-split'" class="p-5 flex-1 min-h-0 flex flex-col overflow-hidden">
            <div v-if="chartsPending" class="skeleton h-32 w-32 rounded-full mx-auto" />
            <ChartsCategoryDistributionChart
              v-else-if="chartData?.productsByCategory?.length"
              :data="chartData.productsByCategory"
              class="flex-1 min-h-0"
            />
            <div v-else class="h-full flex flex-col items-center justify-center text-gray-400 border border-dashed border-gray-200 rounded-lg w-full">
              <span class="text-xs">No categories defined</span>
            </div>
          </div>

          <!-- Inventory Health — hybrid. One real composite score from data that exists
               today, plus the design's five sub-metrics shown as honest
               placeholders until the sales history they need is built. -->
          <div v-if="widget.id === 'inventory-health'" class="p-5 flex-1 min-h-0 overflow-auto">
            <div v-if="pending" class="skeleton h-40 w-full rounded" />
            <ChartsInventoryHealthGauge
              v-else
              :score="stats?.inventoryHealthScore ?? null"
              :label="stats?.inventoryHealthLabel ?? null"
              :metrics="stats?.inventoryHealthMetrics"
            />
          </div>

          <!-- Recent Stock Movements — full-width table (spec 004 §4). Six columns,
               real data from the ledger. Replaces the narrow Recent Activity
               list as the primary movements view. -->
          <div v-if="widget.id === 'recent-movements-table'" class="flex-1 min-h-0 overflow-auto">
            <div v-if="pending" class="p-5 space-y-3">
              <div v-for="i in 5" :key="i" class="skeleton h-10 w-full rounded" />
            </div>
            <div v-else class="overflow-x-auto">
              <table class="w-full text-left text-sm whitespace-nowrap">
                <thead class="border-b border-border">
                  <tr>
                    <th class="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">Product</th>
                    <th class="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">SKU</th>
                    <th class="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">Type</th>
                    <th class="px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-gray-500">Qty</th>
                    <th class="px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-gray-500">Value</th>
                    <th class="px-5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-gray-500">Date</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="m in stats?.recentMovements ?? []"
                    :key="m.id"
                    class="h-[52px] hover:bg-white/[0.02] transition-colors"
                  >
                    <td class="px-5 py-2.5">
                      <div class="flex items-center gap-3">
                        <div
                          class="w-8 h-8 shrink-0 rounded-lg flex items-center justify-center"
                          :class="movementAccent(m).tile"
                        >
                          <Icon :name="movementAccent(m).icon" class="h-4 w-4" />
                        </div>
                        <div class="min-w-0">
                          <p class="text-[13px] font-semibold text-white truncate max-w-[180px]">
                            {{ m.product?.name ?? 'Deleted product' }}
                          </p>
                          <span
                            v-if="m.product?.category"
                            class="mt-0.5 inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                            :class="movementAccent(m).chip"
                          >
                            {{ m.product.category.name }}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td class="px-3 py-2.5 font-mono text-[12px] text-gray-400">
                      {{ m.product?.sku || '—' }}
                    </td>
                    <td class="px-3 py-2.5">
                      <span
                        class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        :class="m.type === 'in' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'"
                      >
                        {{ m.type === 'in' ? 'Stock In' : m.type === 'out' ? 'Stock Out' : 'Adjust' }}
                      </span>
                    </td>
                    <td
                      class="px-3 py-2.5 text-right font-mono text-[13px] font-bold tabular"
                      :class="m.type === 'in' ? 'text-emerald-400' : 'text-rose-400'"
                    >
                      {{ m.type === 'in' ? '+' : '−' }}{{ Math.abs(m.quantity) }}
                    </td>
                    <td class="px-3 py-2.5 text-right font-mono text-[13px] font-medium text-white tabular">
                      {{ formatCurrency(Math.abs(m.quantity) * (m.unitCost ?? 0)) }}
                    </td>
                    <td class="px-5 py-2.5 text-right text-[12px] text-gray-400">
                      {{ formatDay(m.createdAt) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- Materials Used — what was consumed in the review period, not what is on
               the shelf. This is the flow figure; the valuation cards above are
               the snapshot. -->
          <div v-if="widget.id === 'material-used-detail'" class="flex-1 min-h-0 overflow-auto">
            <div v-if="chartsPending" class="p-5 space-y-3">
              <div v-for="i in 3" :key="i" class="skeleton h-10 w-full rounded" />
            </div>
            <template v-else-if="chartData?.materialUsage?.length">
              <NuxtLink
                v-for="m in chartData.materialUsage"
                :key="m.productId"
                to="/movements"
                class="flex items-center justify-between gap-3 px-5 py-3 hover:bg-white/[0.02] transition-colors"
              >
                <div class="min-w-0">
                  <p class="text-sm font-medium text-gray-900 truncate">{{ m.name }}</p>
                  <p class="text-[11px] text-gray-400 mt-0.5 font-mono">
                    {{ formatCurrency(m.value) }} used
                  </p>
                </div>
                <span class="shrink-0 text-xs font-semibold tabular-nums text-amber-400">
                  {{ m.quantity }} {{ m.unit }}
                </span>
              </NuxtLink>
            </template>
            <div v-else class="h-full flex flex-col items-center justify-center p-5 text-gray-400">
              <Icon name="lucide:scissors" class="h-8 w-8 mb-2 opacity-30" />
              <p class="text-sm">No materials used in this period.</p>
            </div>
          </div>

          <div v-if="widget.id === 'low-stock-alerts'" class="flex-1 min-h-0 overflow-auto">
            <div v-if="pending" class="p-5 space-y-3">
              <div v-for="i in 3" :key="i" class="skeleton h-10 w-full rounded" />
            </div>
            <template v-else-if="stats?.lowStockProducts?.length">
              <NuxtLink
                v-for="product in stats.lowStockProducts"
                :key="product.id"
                :to="`/products/${product.id}`"
                class="flex items-center justify-between px-5 py-3 hover:bg-gray-50 transition-colors"
              >
                <div class="min-w-0">
                  <p class="text-sm font-medium text-gray-900 truncate">{{ product.name }}</p>
                  <p class="text-[11px] text-gray-400 mt-0.5 font-mono">{{ product.sku || 'NO-SKU' }}</p>
                </div>
                <div class="text-right flex items-center gap-3">
                  <div class="flex flex-col items-end">
                    <span class="text-sm font-semibold tabular-nums text-red-600">{{ product.stockQuantity }}</span>
                    <span class="text-[10px] text-gray-400">Min: {{ product.stockMin }}</span>
                  </div>
                  <Icon name="lucide:chevron-right" class="h-4 w-4 text-gray-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </NuxtLink>
            </template>
            <div v-else class="h-full flex flex-col items-center justify-center p-5">
              <div class="inline-flex items-center justify-center w-12 h-12 rounded-full bg-emerald-500/10 mb-3">
                <Icon name="lucide:check" class="h-6 w-6 text-emerald-500" />
              </div>
              <p class="text-sm font-medium text-gray-900">All stocked up</p>
              <p class="text-xs text-gray-400 text-center mt-1">No products below minimum.</p>
            </div>
          </div>

          <div v-if="widget.id === 'recent-activity'" class="flex-1 min-h-0 overflow-auto">
            <div v-if="pending" class="p-5 space-y-3">
              <div v-for="i in 3" :key="i" class="skeleton h-10 w-full rounded" />
            </div>
            <template v-else-if="stats?.recentMovements?.length">
              <NuxtLink
                v-for="movement in stats.recentMovements"
                :key="movement.id"
                :to="`/movements`"
                class="flex items-center justify-between px-5 py-3 hover:bg-gray-50 transition-colors"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <div
                    class="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center"
                    :class="movementAccent(movement).tile"
                  >
                    <Icon :name="movementAccent(movement).icon" class="h-4 w-4" />
                  </div>
                  <div class="min-w-0">
                    <p class="text-sm font-medium text-gray-900 truncate">{{ movement.product?.name }}</p>
                    <p class="text-[11px] text-gray-400 mt-0.5 flex items-center gap-1.5">
                      <span
                        class="font-semibold"
                        :class="movementAccent(movement).strong"
                      >
                        {{ movementAccent(movement).label }}
                      </span>
                      <span>·</span>
                      <span>{{ formatDate(movement.createdAt) }}</span>
                    </p>
                  </div>
                </div>
                <span
                  class="text-xs font-semibold tabular-nums px-2.5 py-1 rounded-md"
                  :class="movement.type === 'in' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-gray-100 text-gray-600'"
                >
                  {{ movement.type === 'in' ? '+' : '-' }}{{ Math.abs(movement.quantity) }}
                </span>
              </NuxtLink>
            </template>
            <div v-else class="h-full flex flex-col items-center justify-center p-5 text-gray-400">
              <Icon name="lucide:activity" class="h-8 w-8 mb-2 opacity-30" />
              <p class="text-sm">No recent movements.</p>
            </div>
          </div>

          <div
            v-if="isEditMode"
            class="px-5 py-3 text-xs text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 flex items-center justify-between bg-gray-50 border-t border-gray-100"
          >
            <span class="font-medium">Drag to reorder</span>
            <div class="flex items-center gap-2">
              <button
                @click.prevent.stop="cycleWidgetWidth(widget.id)"
                class="flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-500/15 hover:bg-blue-500/20 text-blue-700 font-medium transition-colors"
                title="Width"
              >
                <Icon name="lucide:columns-3" class="h-3 w-3" />
                {{ widget.width }}
              </button>
              <button
                @click.prevent.stop="cycleWidgetHeight(widget.id)"
                class="flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-500/15 hover:bg-blue-500/20 text-blue-700 font-medium transition-colors"
                title="Height"
              >
                <Icon name="lucide:rows-3" class="h-3 w-3" />
                {{ widget.height }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </VueDraggable>
  </div>
</template>
