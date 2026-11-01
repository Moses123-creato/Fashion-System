import { createError } from 'h3';
import { eq, inArray } from 'drizzle-orm';
import {
  createOrder,
  type OrderLineInput,
} from './sales';
import {
  currencyMatches,
  toMatchedOrderLine,
  toUnmatchedOrderLine,
  type StorefrontItem,
  type StorefrontOrder,
} from './public-orders';

/**
 * Database side of website order intake (roadmap phase B9).
 *
 * The job here is narrow: turn a SKU into a `productId`/`variantId`, then hand
 * the whole order to `createOrder` — the same writer the staff form uses. That
 * matters. Stock deduction, the ledger guard, idempotency and customer matching
 * already exist and are proven; a second writer for the website would be a
 * second set of bugs.
 *
 * ⚠️ An unresolved SKU is **never** guessed. It becomes an `unmatched` line and
 * the order parks in `status = 'unmatched'` with no stock movement at all. A
 * typo must cost staff a minute, never a customer's stock.
 */

/** A product the storefront is allowed to sell. */
function isSellable(product: {
  isActive: boolean | null;
  productType: string | null;
} | null | undefined): boolean {
  if (!product) return false;

  return product.isActive !== false && product.productType !== 'raw_material';
}

export interface ResolvedStorefrontItems {
  items: OrderLineInput[];
  /** Lines that matched nothing. Any value above zero parks the order. */
  unmatched: number;
}

/**
 * Resolve every line in one round trip per table, not one query per line.
 *
 * Variant SKUs win over product SKUs: `AD-2201-L` identifies a size, and the
 * same catalogue can hold a product whose SKU happens to share the prefix.
 */
export async function resolveStorefrontItems(
  db: ReturnType<typeof useDB>,
  items: StorefrontItem[]
): Promise<ResolvedStorefrontItems> {
  const skus = [
    ...new Set(items.map((item) => item.sku).filter((sku): sku is string => Boolean(sku))),
  ];

  const [variantRows, productRows] = skus.length
    ? await Promise.all([
        db.query.productVariants.findMany({
          where: inArray(tables.productVariants.sku, skus),
        }),
        db.query.products.findMany({
          where: inArray(tables.products.sku, skus),
        }),
      ])
    : [[], []];

  const productsById = new Map(productRows.map((product) => [product.id, product]));

  // A variant row does not carry its parent's active flag or product type, so
  // fetch the parents that the SKU lookup did not already return.
  const parentIds = [
    ...new Set(
      variantRows
        .map((variant) => variant.productId)
        .filter((id) => !productsById.has(id))
    ),
  ];

  if (parentIds.length) {
    const parents = await db.query.products.findMany({
      where: inArray(tables.products.id, parentIds),
    });

    for (const parent of parents) productsById.set(parent.id, parent);
  }

  const variantBySku = new Map(variantRows.map((variant) => [variant.sku, variant]));
  const productBySku = new Map(productRows.map((product) => [product.sku, product]));

  const resolved: OrderLineInput[] = [];
  let unmatched = 0;

  for (const item of items) {
    const variant = item.sku ? variantBySku.get(item.sku) : undefined;

    if (variant) {
      const parent = productsById.get(variant.productId);

      if (isSellable(parent)) {
        resolved.push(toMatchedOrderLine(item, variant.productId, variant.id));
        continue;
      }
    }

    const product = item.sku ? productBySku.get(item.sku) : undefined;

    if (product && isSellable(product)) {
      resolved.push(toMatchedOrderLine(item, product.id, null));
      continue;
    }

    // Unknown, inactive or a raw material: all three are "not sellable today",
    // and all three are staff work. None of them touches stock.
    resolved.push(toUnmatchedOrderLine(item));
    unmatched += 1;
  }

  return { items: resolved, unmatched };
}

export interface StorefrontOrderResult {
  created: boolean;
  order: Awaited<ReturnType<typeof createOrder>>['order'];
}

/**
 * Create the order for a validated checkout, or return the one already stored.
 *
 * A replay is answered from the existing row **before** any validation that
 * depends on today's catalogue — a retry must return the original order even if
 * the SKU has since been renamed or the currency setting changed.
 */
export async function createStorefrontOrder(
  db: ReturnType<typeof useDB>,
  order: StorefrontOrder
): Promise<StorefrontOrderResult> {
  const existing = await db.query.orders.findFirst({
    where: eq(tables.orders.externalId, order.externalId),
  });

  if (existing) return { created: false, order: existing };

  const settingsRow = await db.query.settings.findFirst({
    columns: { currency: true },
  });
  const currency = settingsRow?.currency ?? 'NGN';

  if (!currencyMatches(order.currency, currency)) {
    throw createError({
      statusCode: 400,
      message: `Currency mismatch: this shop prices in ${currency}`,
    });
  }

  const { items, unmatched } = await resolveStorefrontItems(db, order.items);

  const result = await createOrder(db, {
    externalId: order.externalId,
    channel: 'website',
    status: unmatched > 0 ? 'unmatched' : 'pending',
    customer: {
      name: order.customer.name,
      email: order.customer.email,
      phone: order.customer.phone,
    },
    address: order.address ?? undefined,
    items,
    delivery: order.shippingTotal,
    currency,
    notes: order.notes,
    paymentProvider: order.paymentProvider,
    paymentReference: order.paymentReference,
    allowUnmatched: true,
  });

  if (result.created && order.claimedTotal !== null) {
    const paidMinor = Math.round(order.claimedTotal * 100);
    const orderMinor = Math.round(result.order.total * 100);

    if (paidMinor !== orderMinor) {
      // Not a rejection: the customer has already paid at the provider. Flag it
      // and let staff reconcile, which is what `amount_mismatch` exists for.
      await db
        .update(tables.orders)
        .set({ amountMismatch: true, updatedAt: new Date() })
        .where(eq(tables.orders.id, result.order.id));

      result.order.amountMismatch = true;
    }
  }

  return { created: result.created, order: result.order };
}
