import type { SortableOptions } from 'sortablejs';

export type WidgetWidth = 1 | 2;
export type WidgetHeight = 1 | 2 | 3;

export interface DashboardWidget {
  id: string;
  type: 'stat' | 'chart' | 'list';
  title: string;
  icon: string;
  /** Visual accent used for the tinted icon tile. Purely cosmetic. */
  accent?: 'blue' | 'amber' | 'emerald' | 'rose' | 'cyan' | 'violet';
  href?: string;
  visible: boolean;
  width: WidgetWidth;
  height: WidgetHeight;
  order: number;
}

const DEFAULT_WIDGETS: DashboardWidget[] = [
  { id: 'total-products', type: 'stat', title: 'Total Products', icon: 'lucide:shirt', accent: 'blue', href: '/products', visible: true, width: 1, height: 1, order: 0 },
  { id: 'low-stock', type: 'stat', title: 'Low Stock', icon: 'lucide:triangle-alert', accent: 'amber', href: '/products?filter=low-stock', visible: true, width: 1, height: 1, order: 1 },
  { id: 'active-suppliers', type: 'stat', title: 'Active Suppliers', icon: 'lucide:truck', accent: 'cyan', href: '/suppliers', visible: true, width: 1, height: 1, order: 2 },
  { id: 'valuation-finished', type: 'stat', title: 'Finished Goods Value', icon: 'lucide:shirt', accent: 'emerald', href: '/products', visible: true, width: 1, height: 1, order: 3 },
  { id: 'valuation-raw', type: 'stat', title: 'Materials Value', icon: 'lucide:scissors', accent: 'amber', href: '/products', visible: true, width: 1, height: 1, order: 4 },
  { id: 'material-used', type: 'stat', title: 'Materials Used', icon: 'lucide:activity', accent: 'rose', href: '/movements', visible: true, width: 1, height: 1, order: 5 },
  { id: 'sold-value', type: 'stat', title: 'Sold This Period', icon: 'lucide:badge-dollar-sign', accent: 'cyan', href: '/movements', visible: true, width: 1, height: 1, order: 6 },
  { id: 'stock-velocity', type: 'chart', title: 'Stock Velocity', icon: 'lucide:activity', accent: 'blue', href: '/movements', visible: true, width: 4, height: 2, order: 7 },
  { id: 'category-split', type: 'chart', title: 'Category Split', icon: 'lucide:pie-chart', accent: 'violet', href: '/categories', visible: true, width: 2, height: 2, order: 9 },
  { id: 'inventory-health', type: 'gauge', title: 'Inventory Health', icon: 'lucide:heart-pulse', accent: 'cyan', href: '/products', visible: true, width: 4, height: 2, order: 8 },
  { id: 'recent-movements-table', type: 'table', title: 'Recent Stock Movements', icon: 'lucide:arrow-left-right', accent: 'blue', href: '/movements', visible: true, width: 4, height: 2, order: 12 },
  { id: 'material-used-detail', type: 'list', title: 'Materials Used', icon: 'lucide:scissors', accent: 'amber', href: '/movements', visible: true, width: 1, height: 2, order: 10 },
  { id: 'low-stock-alerts', type: 'list', title: 'Low Stock Alerts', icon: 'lucide:circle-alert', accent: 'amber', href: '/products?filter=low-stock', visible: true, width: 1, height: 2, order: 11 },
  { id: 'recent-activity', type: 'list', title: 'Recent Activity', icon: 'lucide:history', accent: 'emerald', href: '/movements', visible: true, width: 1, height: 2, order: 13 },
];

const STORAGE_KEY = 'openstock-dashboard-widgets';

export function useDashboardWidgets() {
  const widgets = ref<DashboardWidget[]>([]);
  const isEditMode = ref(false);
  const isInitialized = ref(false);

  function loadWidgets() {
    if (import.meta.client) {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        try {
          const parsed = JSON.parse(stored) as DashboardWidget[];
          const merged = DEFAULT_WIDGETS.map((defaultWidget) => {
            const storedWidget = parsed.find((w) => w.id === defaultWidget.id);
            return storedWidget ? { ...defaultWidget, ...storedWidget } : defaultWidget;
          });
          widgets.value = merged.sort((a, b) => a.order - b.order);
        } catch {
          widgets.value = [...DEFAULT_WIDGETS];
        }
      } else {
        widgets.value = [...DEFAULT_WIDGETS];
      }
    }
    isInitialized.value = true;
  }

  function saveWidgets() {
    if (import.meta.client) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(widgets.value));
    }
  }

  function updateWidgetOrder(newOrder: DashboardWidget[]) {
    const widgetMap = new Map(widgets.value.map((w) => [w.id, w]));
    newOrder.forEach((widget, index) => {
      widgetMap.set(widget.id, { ...widget, order: index });
    });
    widgets.value = Array.from(widgetMap.values()).sort((a, b) => a.order - b.order);
    saveWidgets();
  }

  function toggleWidgetVisibility(id: string) {
    const widget = widgets.value.find((w) => w.id === id);
    if (widget) {
      widget.visible = !widget.visible;
      saveWidgets();
    }
  }

  function cycleWidgetWidth(id: string) {
    const widget = widgets.value.find((w) => w.id === id);
    if (widget && widget.type !== 'stat') {
      widget.width = widget.width === 1 ? 2 : 1;
      saveWidgets();
    }
  }

  function cycleWidgetHeight(id: string) {
    const widget = widgets.value.find((w) => w.id === id);
    if (widget && widget.type !== 'stat') {
      widget.height = ((widget.height % 3) + 1) as WidgetHeight;
      saveWidgets();
    }
  }

  function resetToDefault() {
    widgets.value = [...DEFAULT_WIDGETS];
    saveWidgets();
  }

  const visibleWidgets = computed(() => widgets.value.filter((w) => w.visible));

  const draggableOptions = computed<SortableOptions>(() => ({
    animation: 200,
    ghostClass: 'opacity-50',
    chosenClass: 'ring-2 ring-blue-500',
    dragClass: 'shadow-lg',
    disabled: !isEditMode.value,
  }));

  onMounted(loadWidgets);

  return {
    widgets,
    visibleWidgets,
    isEditMode,
    isInitialized,
    updateWidgetOrder,
    toggleWidgetVisibility,
    cycleWidgetWidth,
    cycleWidgetHeight,
    resetToDefault,
    saveWidgets,
    draggableOptions,
  };
}
