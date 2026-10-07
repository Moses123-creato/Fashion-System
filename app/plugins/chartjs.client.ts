import {
  Chart as ChartJS,
  Title,
  Tooltip,
  Legend,
  BarElement,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Filler,
} from 'chart.js';

export default defineNuxtPlugin(() => {
  // Register Chart.js components globally
  ChartJS.register(
    Title,
    Tooltip,
    Legend,
    BarElement,
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    ArcElement,
    Filler
  );

  // ---------------------------------------------------------------------------
  // Dark theme defaults
  //
  // Decision: set centrally here instead of repeating tick/legend/tooltip
  // colours in all five chart components. Chart.js merges these UNDER
  // per-chart options, so an explicit value in a component still wins.
  //
  // Note: a chart that hardcodes a light grid colour (rgba(0,0,0,0.05)) would
  // render invisible on near-black — those were migrated to
  // rgba(255,255,255,0.06).
  // ---------------------------------------------------------------------------
  ChartJS.defaults.font.family =
    'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
  ChartJS.defaults.color = '#8E8C8C'; // ticks + default text
  ChartJS.defaults.borderColor = 'rgba(255, 255, 255, 0.06)'; // axis lines

  // Legends stay off by default; individual charts opt in with display: true.
  ChartJS.defaults.plugins.legend.display = false;
  ChartJS.defaults.plugins.legend.labels.color = '#ADAAAA';
  ChartJS.defaults.plugins.legend.labels.boxWidth = 8;
  ChartJS.defaults.plugins.legend.labels.boxHeight = 8;
  ChartJS.defaults.plugins.legend.labels.usePointStyle = true;
  ChartJS.defaults.plugins.legend.labels.pointStyle = 'circle';
  ChartJS.defaults.plugins.legend.labels.padding = 16;
  ChartJS.defaults.plugins.legend.labels.font = { size: 11 };

  ChartJS.defaults.plugins.tooltip.backgroundColor = '#181818';
  ChartJS.defaults.plugins.tooltip.borderColor = 'rgba(255,255,255,0.08)';
  ChartJS.defaults.plugins.tooltip.borderWidth = 1;
  ChartJS.defaults.plugins.tooltip.titleColor = '#FFFFFF';
  ChartJS.defaults.plugins.tooltip.bodyColor = '#ADAAAA';
  ChartJS.defaults.plugins.tooltip.padding = 10;
  ChartJS.defaults.plugins.tooltip.cornerRadius = 8;
  ChartJS.defaults.plugins.tooltip.titleFont = { weight: '600' };
});