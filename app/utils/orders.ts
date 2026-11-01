export type OrderStatus =
  | 'draft'
  | 'confirmed'
  | 'pending'
  | 'paid'
  | 'unmatched'
  | 'payment_review'
  | 'fulfilled'
  | 'cancelled'
  | 'refunded'
  | 'closed';

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; class: string }
> = {
  draft: { label: 'Draft', class: 'bg-gray-100 text-gray-600 border-gray-200' },
  confirmed: {
    label: 'Confirmed',
    class: 'bg-primary-950 text-primary-400 border-primary-300/25',
  },
  pending: {
    label: 'Pending',
    class: 'bg-warning-muted text-warning border-warning/25',
  },
  paid: {
    label: 'Paid',
    class: 'bg-success-muted text-success border-success/25',
  },
  // A website order whose SKU did not resolve. Stock was never touched, so this
  // is a "fix the line" job, not a payment problem.
  unmatched: {
    label: 'Unmatched',
    class: 'bg-destructive-muted text-destructive border-destructive/25',
  },
  payment_review: {
    label: 'Review',
    class: 'bg-destructive-muted text-destructive border-destructive/25',
  },
  fulfilled: {
    label: 'Fulfilled',
    class: 'bg-success-muted text-success border-success/25',
  },
  cancelled: {
    label: 'Cancelled',
    class: 'bg-gray-100 text-gray-500 border-gray-200',
  },
  refunded: {
    label: 'Refunded',
    class: 'bg-violet-muted text-violet border-violet/25',
  },
  closed: { label: 'Closed', class: 'bg-gray-100 text-gray-500 border-gray-200' },
};

export const ORDER_STATUS_OPTIONS = [
  { value: 'all', label: 'All orders' },
  { value: 'draft', label: 'Draft' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'pending', label: 'Pending payment' },
  { value: 'paid', label: 'Paid' },
  { value: 'unmatched', label: 'Unmatched' },
  { value: 'payment_review', label: 'Payment review' },
  { value: 'fulfilled', label: 'Fulfilled' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'closed', label: 'Closed' },
] as const;

export function orderStatusMeta(value: OrderStatus) {
  return ORDER_STATUS_META[value] ?? ORDER_STATUS_META.pending;
}

export function formatOrderDate(
  value: string | Date | null | undefined,
  withTime = false
) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}
