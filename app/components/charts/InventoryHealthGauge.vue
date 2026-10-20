<script setup lang="ts">
/**
 * Inventory Health arc gauge (spec 004 §3).
 *
 * Geometry is copied verbatim from the approved design export. Do not re-derive:
 *   viewBox 0 0 160 90 · path M 20 80 A 60 60 0 0 1 140 80 · stroke-width 10
 *   full circumference 188.5 · reference fill 78% → dashoffset 41.5
 *
 * `score` is null when there is no data. The five sub-metrics are null until the
 * sales history they depend on exists — they render as placeholders rather than
 * invented percentages.
 */
import { computed } from 'vue';

interface Meter {
  key: string;
  label: string;
  icon: string;
  value: number | null;
  bar: string;
  strong: string;
  tile: string;
}

// Fixed order and colours, per spec §3.4.
const METERS: Meter[] = [
  {
    key: 'stockCoverage',
    label: 'Stock Coverage',
    icon: 'lucide:landmark',
    value: null,
    bar: 'bg-emerald-400',
    strong: 'text-emerald-400',
    tile: 'bg-emerald-500/10',
  },
  {
    key: 'sellThroughRate',
    label: 'Sell-Through Rate',
    icon: 'lucide:shopping-cart',
    value: null,
    bar: 'bg-blue-400',
    strong: 'text-blue-400',
    tile: 'bg-blue-500/10',
  },
  {
    key: 'sizeRangeCoverage',
    label: 'Size Range Coverage',
    icon: 'lucide:ruler',
    value: null,
    bar: 'bg-violet-400',
    strong: 'text-violet-400',
    tile: 'bg-violet-500/10',
  },
  {
    key: 'stockoutRisk',
    label: 'Stockout Risk',
    icon: 'lucide:shield',
    value: null,
    bar: 'bg-amber-400',
    strong: 'text-amber-400',
    tile: 'bg-amber-500/10',
  },
  {
    key: 'supplierReliability',
    label: 'Supplier Reliability',
    icon: 'lucide:clipboard-list',
    value: null,
    bar: 'bg-cyan-400',
    strong: 'text-cyan-400',
    tile: 'bg-cyan-500/10',
  },
];

const props = defineProps<{
  score: number | null;
  label: string | null;
  metrics: Record<string, number | null> | null | undefined;
}>();

// Unique id so two gauges can never collide on the same gradient definition.
const uid = `gauge-${Math.random().toString(36).slice(2, 9)}`;

const safeScore = computed(() =>
  props.score === null ? null : Math.max(0, Math.min(100, props.score))
);

/** circumference 188.5; offset = 188.5 × (1 − score/100) */
const dashOffset = computed(() =>
  safeScore.value === null ? 188.5 : 188.5 * (1 - safeScore.value / 100)
);

const meters = computed(() =>
  METERS.map((m) => ({ ...m, value: props.metrics?.[m.key] ?? null }))
);

const displayScore = computed(() => (safeScore.value === null ? '—' : String(safeScore.value)));

const ariaLabel = computed(() =>
  safeScore.value === null
    ? 'Inventory health: no data yet'
    : `Inventory health: ${safeScore.value} out of 100`
);
</script>

<template>
  <div class="flex flex-col">
    <!-- Hero arc -->
    <!-- Arc raised 10px (-mt) to sit higher in the card. -->
    <div class="relative -mt-[10px] flex flex-col items-center justify-center my-1">
      <svg
        class="w-48 h-28 overflow-visible"
        viewBox="0 0 160 90"
        role="img"
        :aria-label="ariaLabel"
      >
        <defs>
          <linearGradient :id="`${uid}-grad`" x1="0%" x2="100%" y1="0%" y2="0%">
            <stop offset="0%" stop-color="#3B82F6" />
            <stop offset="100%" stop-color="#06B6D4" />
          </linearGradient>
          <filter :id="`${uid}-glow`" height="140%" width="140%" x="-20%" y="-20%">
            <feGaussianBlur result="blur" stdDeviation="3" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        <!-- track -->
        <path
          d="M 20 80 A 60 60 0 0 1 140 80"
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          stroke-linecap="round"
          stroke-width="10"
        />

        <!-- progress -->
        <path
          d="M 20 80 A 60 60 0 0 1 140 80"
          fill="none"
          :filter="safeScore === null ? undefined : `url(#${uid}-glow)`"
          :stroke="safeScore === null ? 'transparent' : `url(#${uid}-grad)`"
          stroke-dasharray="188.5"
          :stroke-dashoffset="dashOffset"
          stroke-linecap="round"
          stroke-width="10"
        />
      </svg>

      <!-- scale labels -->
      <div
        class="absolute inset-x-8 bottom-3 flex justify-between text-[10px] text-gray-500 tabular pointer-events-none"
      >
        <span>0</span>
        <span>100</span>
      </div>

      <!-- centre metric -->
      <!-- Number sits low in the arc, below its centre, so the arc has headroom. -->
      <div class="absolute bottom-0 flex flex-col items-center">
        <span class="text-[38px] font-bold text-white tabular tracking-tight leading-none">
          {{ displayScore }}
        </span>
        <span class="text-[12px] text-gray-500 font-medium mt-0.5">
          {{ safeScore === null ? 'Needs sales data' : label }}
        </span>
      </div>
    </div>

    <!-- meter rows -->
    <div class="space-y-0.5 mt-2">
      <div
        v-for="m in meters"
        :key="m.key"
        class="h-10 border-t border-border flex items-center justify-between text-[13px] gap-2"
      >
        <div class="w-6 h-6 rounded-md flex items-center justify-center shrink-0" :class="m.tile">
          <Icon :name="m.icon" class="h-3.5 w-3.5" :class="m.strong" />
        </div>
        <span class="text-white text-[12px] w-28 truncate">{{ m.label }}</span>
        <div
          v-if="m.value !== null"
          class="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden mx-1"
          role="progressbar"
          :aria-valuenow="m.value"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div class="h-full rounded-full" :class="m.bar" :style="{ width: `${m.value}%` }" />
        </div>
        <span v-else class="flex-1 text-[11px] text-gray-500 truncate mx-1">
          Pending data
        </span>
        <div class="flex items-center gap-1 tabular font-bold text-[12px] shrink-0">
          <span :class="m.value === null ? 'text-gray-500' : 'text-white'">
            {{ m.value === null ? '—' : m.value }}
          </span>
          <Icon name="lucide:chevron-right" class="h-3 w-3 text-gray-600" />
        </div>
      </div>
    </div>
  </div>
</template>