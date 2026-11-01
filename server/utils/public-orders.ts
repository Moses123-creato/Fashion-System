import { createError } from 'h3';
import type { OrderLineInput } from './sales';

/**
 * Website checkout payload → internal order (roadmap phase B9).
 *
 * The storefront speaks snake_case (`external_id`, `unit_price`) because that is
 * the contract in `Specs/backend/web-to-inventory-sync.md` §2.3. Stockflow speaks
 * camelCase. All translation and validation happens here, in one place, so the
 * route stays a thin wire and the rules are unit-testable without a database.
 *
 * Three rules matter more than the rest:
 *
 *   1. **`channel` is never read from the payload.** A website that sent
 *      `"channel": "manual"` would unlock the manual price-override path and
 *      could name its own price. The caller hard-codes `website`.
 *   2. **A matched line never carries the website's price.** Catalogue price is
 *      the authority; `unit_price` is only kept for lines nothing could price.
 *   3. **`payment_status` may only be `pending`.** Money is confirmed by the
 *      provider webhook (B11), never by the caller.
 *
 * This module is pure: no database, no runtime config.
 */

export interface StorefrontCustomer {
  externalId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
}

export interface StorefrontAddress {
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  country: string;
  postcode: string | null;
}

export interface StorefrontItem {
  externalId: string | null;
  sku: string | null;
  name: string | null;
  variant: string | null;
  quantity: number;
  unitPrice: number | null;
}

export interface StorefrontOrder {
  externalId: string;
  currency: string | null;
  paymentProvider: string | null;
  paymentReference: string | null;
  customer: StorefrontCustomer;
  address: StorefrontAddress | null;
  items: StorefrontItem[];
  /** What the website says it charged for delivery. */
  shippingTotal: number;
  /** What the website says the goods cost — used only to flag a mismatch. */
  claimedSubtotal: number | null;
  /** What the website says the customer paid. `null` disables the check. */
  claimedTotal: number | null;
  notes: string | null;
}

const MAX_ID = 191;
const MAX_TEXT = 2000;

function fail(message: string): never {
  throw createError({ statusCode: 400, message });
}

function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${field} must be an object`);
  }

  return value as Record<string, unknown>;
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();

  return trimmed || null;
}

function requiredText(value: unknown, field: string, max = MAX_ID): string {
  const result = text(value);

  if (!result) fail(`${field} is required`);
  if (result.length > max) fail(`${field} must be ${max} characters or fewer`);

  return result;
}

/** Optional non-negative amount. `null` when the field is absent. */
function amount(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === '') return null;

  const parsed = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(parsed) || parsed < 0) {
    fail(`${field} must be a non-negative number`);
  }

  return parsed;
}

function quantity(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    fail('Every order item needs a quantity greater than zero');
  }

  return parsed;
}

function parseAddress(value: unknown): StorefrontAddress | null {
  if (value === undefined || value === null) return null;

  const raw = asRecord(value, 'delivery_address');

  // A checkout that sends an address must send enough of one to deliver to.
  // Partial addresses are rejected rather than silently dropping the parcel
  // details the customer typed.
  const line1 = requiredText(raw.line1, 'delivery_address.line1', 200);
  const city = requiredText(raw.city, 'delivery_address.city', 120);
  const state = requiredText(raw.state, 'delivery_address.state', 120);

  return {
    line1,
    line2: text(raw.line2),
    city,
    state,
    country: text(raw.country) ?? 'NG',
    // The contract uses `postal_code`; the address row uses `postcode`.
    postcode: text(raw.postcode) ?? text(raw.postal_code),
  };
}

function parseCustomer(value: unknown): StorefrontCustomer {
  const raw = asRecord(value, 'customer');

  const name = requiredText(raw.name, 'customer.name', 200);
  const email = text(raw.email);
  const phone = text(raw.phone);

  // A guest checkout still needs one way to reach the customer, or a failed
  // delivery has nobody to call.
  if (!email && !phone) {
    fail('customer.email or customer.phone is required');
  }

  return {
    externalId: text(raw.external_id),
    name,
    email,
    phone,
  };
}

function parseItems(value: unknown): StorefrontItem[] {
  if (!Array.isArray(value) || value.length === 0) {
    fail('At least one order item is required');
  }

  if (value.length > 100) fail('An order cannot contain more than 100 items');

  return value.map((entry, index) => {
    const raw = asRecord(entry, `items[${index}]`);
    const sku = text(raw.sku);
    const name = text(raw.name);

    if (!sku && !name) fail(`items[${index}] needs a sku or a name`);

    return {
      externalId: text(raw.external_id),
      sku,
      name,
      variant: text(raw.variant),
      quantity: quantity(raw.quantity),
      unitPrice: amount(raw.unit_price, `items[${index}].unit_price`),
    };
  });
}

/**
 * Validate and translate a website checkout.
 *
 * Throws a `400` with a message the website can log. Everything returned is
 * already the shape the order writer expects.
 */
export function normalizeStorefrontOrder(body: unknown): StorefrontOrder {
  const raw = asRecord(body, 'body');

  // Pending only: a caller must never be able to declare its own payment
  // settled. B11 flips `payment_status` after verifying the provider signature.
  const paymentStatus = text(raw.payment_status);
  if (paymentStatus && paymentStatus.toLowerCase() !== 'pending') {
    fail(
      'payment_status must be "pending": payments are confirmed by the provider webhook'
    );
  }

  const notes = text(raw.notes);
  if (notes && notes.length > MAX_TEXT) {
    fail(`notes must be ${MAX_TEXT} characters or fewer`);
  }

  return {
    externalId: requiredText(raw.external_id, 'external_id'),
    currency: text(raw.currency),
    paymentProvider: text(raw.payment_provider),
    paymentReference: text(raw.payment_reference),
    customer: parseCustomer(raw.customer),
    address: parseAddress(raw.delivery_address),
    items: parseItems(raw.items),
    shippingTotal: amount(raw.shipping_total, 'shipping_total') ?? 0,
    claimedSubtotal: amount(raw.subtotal, 'subtotal'),
    claimedTotal: amount(raw.total, 'total'),
    notes,
  };
}

/**
 * Currencies are compared case-insensitively. A missing value on either side is
 * not a mismatch — there is nothing to disagree with.
 */
export function currencyMatches(
  stated: string | null,
  expected: string | null | undefined
): boolean {
  if (!stated || !expected) return true;

  return stated.trim().toUpperCase() === expected.trim().toUpperCase();
}

/**
 * A line that resolved to a real product.
 *
 * ⚠️ `unitPrice` is deliberately absent. Passing the website's price through
 * would turn a checkout into a price override, and Stockflow is the pricing
 * authority (`sales.ts` recomputes every line from the catalogue). A difference
 * between the two is reported as `amountMismatch`, not silently accepted.
 */
export function toMatchedOrderLine(
  item: StorefrontItem,
  productId: string,
  variantId: string | null
): OrderLineInput {
  return { productId, variantId, quantity: item.quantity };
}

/**
 * A line whose SKU matched nothing. It is stored as sent, with the price the
 * customer was shown, so staff can resolve it without guessing.
 */
export function toUnmatchedOrderLine(item: StorefrontItem): OrderLineInput {
  return {
    productId: '',
    variantId: null,
    sku: item.sku,
    name: item.name,
    variantName: item.variant,
    quantity: item.quantity,
    unitPrice: item.unitPrice ?? 0,
  };
}
