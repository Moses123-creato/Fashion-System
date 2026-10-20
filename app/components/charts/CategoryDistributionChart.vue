<script setup lang="ts">
import { Doughnut } from 'vue-chartjs';
import type { ChartData, ChartOptions } from 'chart.js';

const props = defineProps<{
  data: {
    categoryName: string | null;
    categoryColor: string | null;
    count: number;
  }[];
}>();

const defaultColors = [
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#EC4899',
  '#06B6D4',
  '#84CC16',
];

// `categories.color` defaults to '#6B7280' in the schema. Treating that as a real
// colour made every slice grey, so it is treated as "unset" and the palette is
// used instead. Distinct colours matter here: Raw Materials and Finished Goods
// must never render identically.
const UNSET_COLOR = '#6B7280';

const chartData = computed<ChartData<'doughnut'>>(() => ({
  labels: props.data.map((d) => d.categoryName || 'Uncategorized'),
  datasets: [
    {
      data: props.data.map((d) => d.count),
      backgroundColor: props.data.map(
        (d, i) =>
          d.categoryColor && d.categoryColor !== UNSET_COLOR
            ? d.categoryColor
            : defaultColors[i % defaultColors.length]
      ),
      borderColor: 'transparent',
      borderWidth: 0,
      hoverOffset: 4,
    },
  ],
}));

const chartOptions: ChartOptions<'doughnut'> = {
  responsive: true,
  maintainAspectRatio: false,
  cutout: '65%',
  plugins: {
legend: {
        // Rendered as an HTML list below, so Chart.js must not draw its own.
        // Leaving this on produced two legends — the old one underneath.
        display: false,
        labels: {
        boxWidth: 12,
        boxHeight: 12,
        padding: 12,
        usePointStyle: true,
        pointStyle: 'circle',
font: {
            size: 12,
          },
          // The dark surface needs light legend text.
          color: '#FFFFFF',
        generateLabels: (chart) => {
          const datasets = chart.data.datasets;
          const dataset = datasets[0];
          if (!dataset) return [];
          const bgColors = dataset.backgroundColor as string[];
          return (chart.data.labels ?? []).map((label, i) => ({
            text: `${label} (${dataset.data[i] ?? 0})`,
              // generateLabels bypasses the `color` option above.
              fontColor: '#FFFFFF',
            fillStyle: bgColors[i] ?? '#6B7280',
            strokeStyle: bgColors[i] ?? '#6B7280',
            hidden: false,
            index: i,
            pointStyle: 'circle' as const,
          }));
        },
      },
    },
    tooltip: {
      callbacks: {
        label: (context) => {
          const total = context.dataset.data.reduce(
            (a, b) => (a as number) + (b as number),
            0
          ) as number;
          const percentage = ((context.parsed / total) * 100).toFixed(1);
          return `${context.label}: ${context.parsed} products (${percentage}%)`;
        },
      },
    },
  },
};

const totalProducts = computed(() =>
  props.data.reduce((sum, d) => sum + d.count, 0)
);

/** Colour for slice `i`, using the same fallback rule as the dataset. */
function colorAt(i: number, c?: string | null): string {
  return c && c !== UNSET_COLOR ? c : defaultColors[i % defaultColors.length];
}

const legendItems = computed(() =>
  props.data.map((d, i) => ({
    label: d.categoryName || 'Uncategorized',
    count: d.count,
    color: colorAt(i, d.categoryColor),
  }))
);

function pct(count: number): string {
  const total = totalProducts.value;
  if (!total) return '0';
  return ((count / total) * 100).toFixed(0);
}
</script>

<template>
    <!-- Donut on the left, legend as a VERTICAL list on the right.
         Chart.js's built-in legend laid entries out horizontally, so a catalogue
         with many categories would run off the edge. An HTML list stacks them
         downward and scrolls instead, and it keeps the donut centred because the
         legend no longer sits inside the canvas. -->
    <div class="flex h-full min-h-0 w-full items-center gap-4">
      <!-- Donut -->
      <div class="relative h-full min-h-0 w-1/2 shrink-0">
        <Doughnut :data="chartData" :options="chartOptions" />
        <div
          class="absolute inset-0 flex items-center justify-center pointer-events-none"
        >
          <div class="text-center">
            <p class="text-2xl font-bold text-white">{{ totalProducts }}</p>
            <p class="text-xs text-gray-500">Products</p>
          </div>
        </div>
      </div>

      <!-- Vertical legend -->
      <ul class="min-h-0 w-1/2 space-y-1.5 overflow-y-auto pr-1">
        <li
          v-for="(item, i) in legendItems"
          :key="item.label"
          class="flex items-center gap-2 text-xs"
        >
          <span
            class="h-2.5 w-2.5 shrink-0 rounded-full"
            :style="{ backgroundColor: item.color }"
          />
          <span class="truncate text-white">{{ item.label }}</span>
          <span class="ml-auto shrink-0 tabular text-gray-400">{{ item.count }}</span>
          <span class="shrink-0 tabular text-gray-500">{{ pct(item.count) }}%</span>
        </li>
      </ul>
    </div>
</template>
