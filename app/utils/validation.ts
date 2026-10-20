/**
 * Client-side form validation.
 *
 * A convenience for the user, not a security boundary — the server validates
 * again via `server/utils/numbers.ts`. This exists so a mistake produces a
 * clear message instead of a saved bad value or a 500.
 *
 * Mirrors the server rules so the two never disagree about what is valid.
 */

import { toNumber } from './format';

export interface FieldError {
  field: string;
  message: string;
}

/**
 * Validate a numeric field.
 *
 * ⚠️ Rejects rather than coerces. Silently turning a cleared price into `0` is
 * how a product ended up priced at nothing.
 */
export function checkNumber(
  value: unknown,
  label: string,
  opts: { required?: boolean; min?: number; max?: number } = {}
): FieldError | null {
  const { required = true, min, max } = opts;

  const n = toNumber(value);

  if (n === null) {
    return required
      ? { field: label, message: `${label} is required` }
      : null;
  }

  if (min !== undefined && n < min) {
    return { field: label, message: `${label} cannot be less than ${min}` };
  }

  if (max !== undefined && n > max) {
    return { field: label, message: `${label} cannot be more than ${max}` };
  }

  return null;
}

/** Whole numbers only — stock quantities, reorder points. */
export function checkInteger(
  value: unknown,
  label: string,
  opts: { required?: boolean; min?: number; max?: number } = {}
): FieldError | null {
  const err = checkNumber(value, label, opts);
  if (err) return err;

  const n = toNumber(value);
  if (n === null) return null;

  if (!Number.isInteger(n)) {
    return {
      field: label,
      message: `${label} must be a whole number (no decimals)`,
    };
  }

  return null;
}

/**
 * Validate the product form.
 *
 * Returns every problem found rather than stopping at the first, so the user
 * fixes one round of errors instead of one per attempt.
 *
 * @returns an empty array when the form is valid
 */
export function validateProductForm(form: Record<string, any>): FieldError[] {
  const errors: FieldError[] = [];
  const push = (e: FieldError | null) => {
    if (e) errors.push(e);
  };

  if (!String(form.name ?? '').trim()) {
    errors.push({ field: 'Name', message: 'Product name is required' });
  }

  push(checkNumber(form.costPrice, 'Cost price', { min: 0 }));
  push(checkNumber(form.sellingPrice, 'Selling price', { min: 0 }));
  push(checkNumber(form.marginPercent, 'Margin', { min: -100, max: 1000 }));
  push(checkInteger(form.stockQuantity, 'Stock quantity'));
  push(checkInteger(form.stockMin, 'Reorder point', { min: 0 }));

  if (form.stockMax !== null && form.stockMax !== undefined && form.stockMax !== '') {
    push(checkInteger(form.stockMax, 'Maximum stock', { min: 0 }));
  }

  // Variants carry their own prices.
  if (Array.isArray(form.variants)) {
    form.variants.forEach((v: any, i: number) => {
      const at = `Variant ${i + 1}`;
      if (!String(v.name ?? '').trim()) {
        errors.push({ field: at, message: `${at}: name is required` });
      }
      push(checkNumber(v.costPrice, `${at} cost price`, { min: 0 }));
      push(checkNumber(v.price, `${at} price`, { min: 0 }));
      push(checkInteger(v.stockQuantity, `${at} stock quantity`));
      push(checkInteger(v.stockMin, `${at} reorder point`, { min: 0 }));
    });
  }

  return errors;
}

/** Render errors as one readable sentence for a toast. */
export function summariseErrors(errors: FieldError[]): string {
  if (errors.length === 0) return '';
  if (errors.length === 1) return errors[0].message;
  return `${errors[0].message} (and ${errors.length - 1} more)`;
}