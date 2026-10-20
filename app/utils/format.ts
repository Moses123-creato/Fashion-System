/**
 * Number and money formatting.
 *
 * ONE place for this. Money used to be rendered with raw `.toFixed()` in 14
 * places across 3 files, so a single text value in a numeric column 500'd an
 * entire route — `''.toFixed` is not a function.
 *
 * Every numeric field in this app must go through here. Do not call
 * `.toFixed()` on data from the database.
 *
 * Guards against, in order of how often they occur in real data:
 *   null / undefined        → fallback
 *   '' (cleared input)      → fallback
 *   'abc'                   → fallback
 *   '1,000'                 → fallback (thousands separators are not numbers)
 *   '1.5' as a string       → parsed, because HTML inputs yield strings
 *   NaN / Infinity          → fallback
 */

/** Shown when a value is missing or unusable. Never `0` — absence is not zero. */
export const EMPTY = '—';

/**
 * Coerce anything to a finite number, or `null`.
 *
 * Accepts real numbers and plain numeric strings. Deliberately rejects
 * thousands separators: `'1,000'` is not a number, and silently parsing it
 * would hide a real input bug.
 */
export function toNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return null;

    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

interface MoneyOptions {
  /** ISO code. Falls back to NGN, the shop default. */
  currency?: string;
  /** Decimal places. Whole units read better on stat tiles: 0. */
  decimals?: number;
  /** Shown when the value is unusable. */
  fallback?: string;
}

/**
 * Format money with its currency symbol, e.g. `₦1,048,700`.
 *
 * ```ts
 * formatMoney(1048700)                       // '₦1,048,700'
 * formatMoney('', { currency: 'NGN' })       // '—'
 * formatMoney(0, { decimals: 2 })            // '₦0.00'
 * ```
 *
 * @see formatDecimal for a plain number with no symbol.
 */
export function formatMoney(
  value: unknown,
  options: MoneyOptions = {}
): string {
  const { currency = 'NGN', decimals = 0, fallback = EMPTY } = options;

  const n = toNumber(value);
  if (n === null) return fallback;

  try {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(n);
  } catch {
    // An unknown or malformed ISO code must not break a page.
    return `${n.toFixed(decimals)} ${currency}`;
  }
}

/**
 * Format a plain decimal with no currency symbol.
 *
 * ```ts
 * formatDecimal(14000)        // '14,000.00'
 * formatDecimal('')           // '—'
 * formatDecimal(3.14159, {}, 3) // '3.142'
 * ```
 */
export function formatDecimal(
  value: unknown,
  options: { decimals?: number; fallback?: string } = {}
): string {
  const { decimals = 2, fallback = EMPTY } = options;

  const n = toNumber(value);
  if (n === null) return fallback;

  return new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n);
}

/**
 * Percentage for display, clamped so a runaway value cannot break the layout.
 *
 * ```ts
 * formatPercent(37.4)   // '37.4%'
 * formatPercent('abc')  // '—'
 * ```
 */
export function formatPercent(
  value: unknown,
  options: { decimals?: number; fallback?: string } = {}
): string {
  const { decimals = 1, fallback = EMPTY } = options;

  const n = toNumber(value);
  if (n === null) return fallback;

  return `${Math.min(Math.max(n, -999), 999).toFixed(decimals)}%`;
}

/**
 * Compact counts for stat tiles: `1,284` / `12.4k` / `1.2M`.
 */
export function formatCount(
  value: unknown,
  options: { fallback?: string } = {}
): string {
  const { fallback = EMPTY } = options;

  const n = toNumber(value);
  if (n === null) return fallback;

  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString('en-NG');
}

/**
 * Coerce a user-entered form value for saving.
 *
 * Returns `fallback` for anything unusable so the caller can decide whether to
 * reject the submit or store a default. Used by the product form.
 */
export function formNumber(value: unknown, fallback: number | null = null): number | null {
  const n = toNumber(value);
  return n === null ? fallback : n;
}

/**
 * Selling price implied by a cost and a margin percentage.
 *
 * Used by the product form and the variant form, which previously each had
 * their own copy of this calculation.
 *
 * ⚠️ Returns `null` — not `0` — when either input is unusable. An earlier
 * version guarded with `cost != null`, which is **true for `''`**, so clearing
 * the cost field silently priced the product at zero.
 *
 * ```ts
 * priceFromMargin(10000, 60)   // 16000
 * priceFromMargin('', 60)      // null  → caller must handle
 * priceFromMargin(10000, '')   // null
 * ```
 */
export function priceFromMargin(
  cost: unknown,
  marginPercent: unknown
): number | null {
  const c = toNumber(cost);
  const m = toNumber(marginPercent);
  if (c === null || m === null) return null;

  return Number((c * (1 + m / 100)).toFixed(2));
}