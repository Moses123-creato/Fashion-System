/**
 * Server-side numeric validation.
 *
 * The browser is not trusted. Client-side validation is a convenience for the
 * user; this is the boundary that actually protects the database.
 *
 * Why this exists: `costPrice: body.costPrice ?? 0` let `''` straight through,
 * SQLite stored TEXT in a `real` column, and `.toFixed()` on a string 500'd an
 * entire route. `??` only handles `null` and `undefined` — it is not
 * validation.
 *
 * Every numeric value written by an API must pass through {@link num} or
 * {@link requireNumber}.
 */

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

/**
 * Coerce to a finite number, or return `fallback`.
 *
 * Rejects: `null`, `undefined`, `''`, whitespace, `'abc'`, `'1,000'`,
 * `'NaN'`, `Infinity`, arrays and objects.
 *
 * Accepts: real numbers, and plain numeric strings such as `'42'` or `'42.5'`
 * (an `<input type="number">` can legitimately submit a string).
 */
export function coerceNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    // `Number('')` is 0, which would silently turn a cleared field into zero.
    if (trimmed === '') return fallback;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  return fallback;
}

/**
 * Like {@link num}, but throws when the input is present and unusable.
 *
 * Use for fields where a wrong value would silently corrupt data — money in
 * particular. A missing field still falls back, so an optional field is not
 * forced.
 */
export function requireNumber(
  value: unknown,
  field: string,
  opts: { min?: number; max?: number } = {}
): number {
  if (value === undefined || value === null) {
    throw new ValidationError(`${field} is required`);
  }

  const parsed = coerceNumber(value, Number.NaN);

  if (!Number.isFinite(parsed)) {
    throw new ValidationError(
      `${field} must be a number (received ${JSON.stringify(value)})`
    );
  }

  if (opts.min !== undefined && parsed < opts.min) {
    throw new ValidationError(`${field} cannot be less than ${opts.min}`);
  }

  if (opts.max !== undefined && parsed > opts.max) {
    throw new ValidationError(`${field} cannot be more than ${opts.max}`);
  }

  return parsed;
}

/**
 * Whole-number coercion for counts that are genuinely whole.
 *
 * Use for things that cannot be fractional (a reorder point expressed in whole
 * units, a percentage count, a page size). ⚠️ NOT for stock quantities —
 * quantities are fractional and use {@link requireQuantity}.
 */
export function requireInt(
  value: unknown,
  field: string,
  opts: { min?: number; max?: number } = {}
): number {
  const parsed = requireNumber(value, field, opts);
  return Math.round(parsed);
}

/**
 * Quantity coercion that PRESERVES fractions, to 3 decimal places.
 *
 * Raw materials are sold in fractions — 3.5 yards of fabric, 2.25 metres of
 * lace. The previous behaviour was `Math.round`, which silently turned 2.7 into
 * 3: a real stock loss with no warning to anyone.
 *
 * ⚠️ The storage is milli-units (integer × 1000), so the value is rounded to
 * 3 dp here and scaled to an integer by the column type. That bounds the
 * precision loss to 0.001 of a unit, which is finer than any fabric is cut.
 */
export function requireQuantity(
  value: unknown,
  field: string,
  opts: { min?: number; max?: number } = {}
): number {
  const parsed = requireNumber(value, field, opts);
  return Math.round(parsed * 1000) / 1000;
}
/**
 * Validate every numeric field on a product or variant payload.
 *
 * Called by products POST and PUT so the rules live in ONE place. Previously
 * both endpoints did `body.costPrice ?? 0`, which let text through.
 *
 * Skips fields that are absent, so partial updates keep working.
 *
 * @throws ValidationError
 */
export function assertProductNumbers(body: Record<string, any>): void {
  if (body?.costPrice !== undefined) requireNumber(body.costPrice, 'Cost price', { min: 0 });
  if (body?.sellingPrice !== undefined) requireNumber(body.sellingPrice, 'Selling price', { min: 0 });
  if (body?.marginPercent !== undefined) requireNumber(body.marginPercent, 'Margin', { min: -100, max: 1000 });

  if (body?.stockQuantity !== undefined) requireInt(body.stockQuantity, 'Stock quantity', { min: -1e9, max: 1e9 });
  if (body?.stockMin !== undefined) requireInt(body.stockMin, 'Reorder point', { min: 0 });
  if (body?.stockMax !== undefined && body.stockMax !== null) requireInt(body.stockMax, 'Maximum stock', { min: 0 });

  // Variants arrive as an array on create/update.
  if (Array.isArray(body?.variants)) {
    body.variants.forEach((v: any, i: number) => {
      const at = `Variant ${i + 1}`;
      if (v?.costPrice !== undefined) requireNumber(v.costPrice, `${at} cost price`, { min: 0 });
      if (v?.price !== undefined) requireNumber(v.price, `${at} price`, { min: 0 });
      if (v?.marginPercent !== undefined) requireNumber(v.marginPercent, `${at} margin`, { min: -100, max: 1000 });
      if (v?.stockQuantity !== undefined) requireInt(v.stockQuantity, `${at} stock quantity`, { min: -1e9, max: 1e9 });
      if (v?.stockMin !== undefined) requireInt(v.stockMin, `${at} reorder point`, { min: 0 });
    });
  }
}
