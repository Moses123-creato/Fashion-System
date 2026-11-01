import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Order, OrderItem } from '~~/server/database/schema';

type Db = ReturnType<typeof useDB>;

export type OrderStatus = NonNullable<Order['status']>;

export interface CustomerDetails {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postcode?: string | null;
  country?: string | null;
  notes?: string | null;
  marketingOptIn?: boolean;
}

export interface OrderLineInput {
  /**
   * Empty string means "the website sent a SKU we could not resolve". Such a
   * line is stored with `product_id = NULL`, never posted to the ledger, and
   * parks the order in `unmatched` for staff to fix. `createOrder` only accepts
   * it when the caller passes `allowUnmatched`.
   */
  productId: string;
  variantId?: string | null;
  quantity: number;
  unitPrice?: number | null;
  priceOverrideReason?: string | null;

  // Website lines only. Kept on an unresolved line so the order still reads
  // correctly to staff even though nothing could be matched.
  sku?: string | null;
  name?: string | null;
  variantName?: string | null;
}

export interface OrderPaymentInput {
  provider?: string;
  reference?: string;
  amount?: number;
  status?: 'succeeded' | 'failed' | 'refunded';
  channel?: string | null;
  paidAt?: Date | string | null;
  rawPayload?: string | null;
}

export interface CreateOrderInput {
  orderNumber?: string;
  externalId?: string;
  customerId?: string | null;
  customer?: CustomerDetails | null;
  address?: CustomerDetails | null;
  items: OrderLineInput[];
  status?: OrderStatus;
  channel?: string;
  notes?: string | null;
  discount?: number;
  delivery?: number;
  payment?: OrderPaymentInput | null;
  /**
   * Provider's checkout reference, recorded on the order at creation. This is
   * NOT a settled payment — `payment.reference` is. The two are separate on
   * purpose: the website opens an order before money moves, and B11's webhook
   * later matches this value to confirm it.
   */
  paymentReference?: string | null;
  paymentProvider?: string | null;
  /** Allow website lines whose SKU did not resolve. Staff paths must not set it. */
  allowUnmatched?: boolean;
  sessionId?: string | null;
  currency?: string;
}

export interface ResolvedLine {
  /** Empty string means the line could not be resolved to a product. */
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  sku: string | null;
  quantity: number;
  unitPrice: number;
  listUnitPrice: number;
  priceOverrideReason: string | null;
  lineTotal: number;
  costPrice: number;
  /** App-facing balance, before the sale. */
  available: number;
  /** 'product' or 'variant' — which balance the sale must decrement. */
  stockSource: 'product' | 'variant';
}

export class StockError extends Error {
  details: Array<{
    productId: string;
    variantId: string | null;
    name: string;
    requested: number;
    available: number;
  }>;

  constructor(
    details: Array<{
      productId: string;
      variantId: string | null;
      name: string;
      requested: number;
      available: number;
    }>
  ) {
    super('Insufficient stock');
    this.name = 'StockError';
    this.details = details;
  }
}

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email || null;
}

export function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const digits = value.replace(/\D/g, '').replace(/^0/, '').replace(/^234/, '');
  return digits || null;
}

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text || null;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function generateOrderNumber(): string {
  const stamp = new Date()
    .toISOString()
    .slice(2, 10)
    .replace(/-/g, '');
  const random = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
  return `SF-${stamp}-${random}`;
}

export async function resolveCustomer(
  db: Db,
  customerId: string | null | undefined,
  details: CustomerDetails | null | undefined,
  options: { requireContact?: boolean } = {}
): Promise<{
  customer: typeof tables.customers.$inferSelect;
  created: boolean;
}> {
  if (customerId) {
    const existing = await db.query.customers.findFirst({
      where: eq(tables.customers.id, customerId),
    });
    if (!existing) {
      throw createError({ statusCode: 404, message: 'Customer not found' });
    }
    return { customer: existing, created: false };
  }

  const name = cleanText(details?.name);
  if (!name) {
    throw createError({
      statusCode: 400,
      message: 'Customer name is required (or supply customerId)',
    });
  }

  const email = normalizeEmail(details?.email);
  const phone = normalizePhone(details?.phone);

  if (options.requireContact && (!email || !phone)) {
    throw createError({
      statusCode: 400,
      message: 'A new customer requires both a phone number and an email address',
    });
  }

  const emailMatch = email
    ? await db.query.customers.findFirst({
        where: eq(tables.customers.email, email),
      })
    : undefined;
  const phoneMatch = phone
    ? await db.query.customers.findFirst({
        where: eq(tables.customers.phone, phone),
      })
    : undefined;

  if (emailMatch && phoneMatch && emailMatch.id !== phoneMatch.id) {
    throw createError({
      statusCode: 409,
      message: 'That phone number and email belong to different customers',
    });
  }

  const existing = emailMatch ?? phoneMatch;

  if (existing) {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (email && !existing.email) patch.email = email;
    if (phone && !existing.phone) patch.phone = phone;
    if (details?.marketingOptIn === true) patch.marketingOptIn = true;

    await db
      .update(tables.customers)
      .set(patch)
      .where(eq(tables.customers.id, existing.id));

    return {
      customer: { ...existing, ...patch } as typeof existing,
      created: false,
    };
  }

  const id = generateId('cust');
  const row = {
    id,
    name,
    email,
    phone,
    notes: cleanText(details?.notes),
    marketingOptIn: details?.marketingOptIn === true,
    orderCount: 0,
    totalSpent: 0,
    firstOrderAt: null,
    lastOrderAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  try {
    await db.insert(tables.customers).values(row);
    return {
      customer: row as typeof tables.customers.$inferSelect,
      created: true,
    };
  } catch (error: any) {
    if (email) {
      const raced = await db.query.customers.findFirst({
        where: eq(tables.customers.email, email),
      });
      if (raced) return { customer: raced, created: false };
    }
    throw error;
  }
}

function hasAddressDetails(details: CustomerDetails | null | undefined) {
  return Boolean(
    cleanText(details?.line1) ||
      cleanText(details?.line2) ||
      cleanText(details?.city) ||
      cleanText(details?.state) ||
      cleanText(details?.postcode) ||
      cleanText(details?.country)
  );
}

export async function resolveAddress(
  db: Db,
  customerId: string,
  details: CustomerDetails | null | undefined
): Promise<{
  address: typeof tables.addresses.$inferSelect | null;
  created: boolean;
}> {
  const line1 = cleanText(details?.line1);
  const city = cleanText(details?.city);
  const state = cleanText(details?.state);
  const postcode = cleanText(details?.postcode);

  if (!line1 || !city || !state) {
    if (hasAddressDetails(details)) {
      throw createError({
        statusCode: 400,
        message: 'A delivery address needs line 1, city and state',
      });
    }

    const fallback = await db.query.addresses.findFirst({
      where: and(
        eq(tables.addresses.customerId, customerId),
        eq(tables.addresses.isDefault, true)
      ),
    });
    return { address: fallback ?? null, created: false };
  }

  const existing = await db.query.addresses.findFirst({
    where: and(
      eq(tables.addresses.customerId, customerId),
      eq(tables.addresses.line1, line1),
      eq(tables.addresses.city, city),
      eq(tables.addresses.state, state),
      postcode
        ? eq(tables.addresses.postcode, postcode)
        : isNull(tables.addresses.postcode)
    ),
  });

  if (existing) return { address: existing, created: false };

  const id = generateId('addr');
  const row = {
    id,
    customerId,
    line1,
    line2: cleanText(details?.line2),
    city,
    state,
    postcode,
    country: cleanText(details?.country) ?? 'NG',
    isDefault: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  await db.batch([
    db.insert(tables.addresses).values(row),
    db
      .update(tables.addresses)
      .set({ isDefault: false, updatedAt: new Date() })
      .where(
        and(
          eq(tables.addresses.customerId, customerId),
          sql`${tables.addresses.id} <> ${id}`
        )
      ),
  ]);

  return {
    address: row as typeof tables.addresses.$inferSelect,
    created: true,
  };
}

export async function loadOrderLines(
  db: Db,
  items: OrderLineInput[],
  options: { channel?: string; allowUnmatched?: boolean } = {}
): Promise<ResolvedLine[]> {
  if (!Array.isArray(items) || items.length === 0) {
    throw createError({ statusCode: 400, message: 'At least one order item is required' });
  }

  const merged = new Map<string, OrderLineInput>();
  for (const item of items) {
    const productId = cleanText(item?.productId);
    const sku = cleanText(item?.sku);
    const name = cleanText(item?.name);

    if (!productId && !options.allowUnmatched) {
      throw createError({ statusCode: 400, message: 'Every order item needs a productId' });
    }

    // A website line whose SKU did not resolve still has to be stored, so it
    // needs at least enough text for staff to recognise it.
    if (!productId && !sku && !name) {
      throw createError({
        statusCode: 400,
        message: 'An unresolved order item needs a sku or a name',
      });
    }

    const variantId = cleanText(item?.variantId);
    const key = productId
      ? `${productId}:${variantId ?? ''}`
      : `sku:${sku ?? name}`;

    const quantity = Number(item.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw createError({
        statusCode: 400,
        message: 'Every order item needs a quantity greater than zero',
      });
    }

    const hasUnitPrice = item.unitPrice !== undefined && item.unitPrice !== null;
    const unitPrice = hasUnitPrice ? Number(item.unitPrice) : null;
    if (unitPrice !== null && (!Number.isFinite(unitPrice) || unitPrice < 0)) {
      throw createError({
        statusCode: 400,
        message: 'A manual unit price must be a non-negative number',
      });
    }

    // Nothing can price an unresolved line from the catalogue, so the website's
    // figure is the only record of what the customer agreed to pay.
    if (!productId && unitPrice === null) {
      throw createError({
        statusCode: 400,
        message: 'An unresolved order item needs the unit price the website charged',
      });
    }

    const priceOverrideReason = cleanText(item.priceOverrideReason);
    if (priceOverrideReason && priceOverrideReason.length > 200) {
      throw createError({
        statusCode: 400,
        message: 'The price override reason must be 200 characters or fewer',
      });
    }

    const current = merged.get(key);
    if (current) {
      if (
        (current.unitPrice ?? null) !== unitPrice ||
        (current.priceOverrideReason ?? null) !== (priceOverrideReason ?? null)
      ) {
        throw createError({
          statusCode: 400,
          message: 'Combine matching product lines or use the same price for each',
        });
      }
      current.quantity += quantity;
      continue;
    }

    merged.set(key, {
      productId: productId ?? '',
      variantId,
      quantity,
      unitPrice,
      priceOverrideReason,
      sku,
      name,
      variantName: cleanText(item.variantName),
    });
  }

  const lines: ResolvedLine[] = [];

  for (const item of merged.values()) {
    if (!item.productId) {
      const quantity = Math.round(item.quantity * 1000) / 1000;
      const unitPrice = roundMoney(Number(item.unitPrice ?? 0));

      lines.push({
        productId: '',
        variantId: null,
        productName: item.name ?? item.sku ?? 'Unmatched item',
        variantName: item.variantName ?? null,
        sku: item.sku ?? null,
        quantity,
        unitPrice,
        listUnitPrice: unitPrice,
        priceOverrideReason: null,
        lineTotal: roundMoney(unitPrice * quantity),
        costPrice: 0,
        available: 0,
        stockSource: 'product',
      });
      continue;
    }

    const product = await db.query.products.findFirst({
      where: eq(tables.products.id, item.productId),
    });

    if (!product) {
      throw createError({
        statusCode: 404,
        message: `Product ${item.productId} was not found`,
      });
    }

    if (product.productType === 'raw_material') {
      throw createError({
        statusCode: 400,
        message: `"${product.name}" is a raw material and cannot be sold`,
      });
    }

    let variant: typeof tables.productVariants.$inferSelect | undefined;
    if (item.variantId) {
      variant = await db.query.productVariants.findFirst({
        where: eq(tables.productVariants.id, item.variantId),
      });
      if (!variant || variant.productId !== product.id) {
        throw createError({
          statusCode: 400,
          message: `Variant ${item.variantId} does not belong to "${product.name}"`,
        });
      }
    }

    const quantity = Math.round(item.quantity * 1000) / 1000;
    const listUnitPrice = roundMoney(
      variant ? variant.price ?? 0 : product.sellingPrice ?? 0
    );
    const hasOverride = item.unitPrice !== undefined && item.unitPrice !== null;

    if (hasOverride && options.channel !== 'manual') {
      throw createError({
        statusCode: 400,
        message: 'A unit price can only be overridden on a manual order',
      });
    }

    const unitPrice = hasOverride
      ? roundMoney(Number(item.unitPrice))
      : listUnitPrice;
    const overrideReason = cleanText(item.priceOverrideReason);
    const priceChanged = unitPrice !== listUnitPrice;

    if (priceChanged && !overrideReason) {
      throw createError({
        statusCode: 400,
        message: 'A price override needs a reason',
      });
    }

    const lineTotal = roundMoney(unitPrice * quantity);
    const available = variant
      ? variant.stockQuantity ?? 0
      : product.stockQuantity ?? 0;

    lines.push({
      productId: product.id,
      variantId: variant?.id ?? null,
      productName: product.name,
      variantName: variant?.name ?? null,
      sku: variant?.sku ?? product.sku ?? null,
      quantity,
      unitPrice,
      listUnitPrice,
      priceOverrideReason: priceChanged ? overrideReason : null,
      lineTotal,
      costPrice: roundMoney(variant ? variant.costPrice ?? 0 : product.costPrice ?? 0),
      available,
      stockSource: variant ? 'variant' : 'product',
    });
  }

  return lines;
}

export function assertStockAvailable(lines: ResolvedLine[]): void {
  const short = lines
    .filter((line) => line.available < line.quantity)
    .map((line) => ({
      productId: line.productId,
      variantId: line.variantId,
      name: line.productName,
      requested: line.quantity,
      available: line.available,
    }));

  if (short.length) throw new StockError(short);
}

export function calcOrderTotals(
  lines: ResolvedLine[],
  discountInput?: number,
  deliveryInput?: number
) {
  const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.lineTotal, 0));

  const discount = roundMoney(Number(discountInput ?? 0));
  if (!Number.isFinite(discount) || discount < 0) {
    throw createError({ statusCode: 400, message: 'Discount cannot be negative' });
  }
  if (discount > subtotal) {
    throw createError({ statusCode: 400, message: 'Discount cannot exceed the subtotal' });
  }

  const delivery = roundMoney(Number(deliveryInput ?? 0));
  if (!Number.isFinite(delivery) || delivery < 0) {
    throw createError({ statusCode: 400, message: 'Delivery cannot be negative' });
  }

  return {
    subtotal,
    discount,
    delivery,
    total: roundMoney(subtotal - discount + delivery),
  };
}

async function deductLine(db: Db, line: ResolvedLine, orderNumber: string, reason: string) {
  const deltaMilli = -Math.round(line.quantity * 1000);

  if (line.stockSource === 'variant') {
    const updated = await db
      .update(tables.productVariants)
      .set({
        stockQuantity: sql`${tables.productVariants.stockQuantity} + ${deltaMilli}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(tables.productVariants.id, line.variantId!),
          sql`${tables.productVariants.stockQuantity} + ${deltaMilli} >= 0`
        )
      )
      .returning({ stockQuantity: tables.productVariants.stockQuantity });

    if (!updated?.length) {
      throw new StockError([
        {
          productId: line.productId,
          variantId: line.variantId,
          name: line.productName,
          requested: line.quantity,
          available: line.available,
        },
      ]);
    }

    const after = updated[0].stockQuantity;
    const before = after - deltaMilli / 1000;

    try {
      await db.insert(tables.stockMovements).values({
        id: generateId('mov'),
        productId: line.productId,
        variantId: line.variantId,
        type: 'out',
        quantity: -line.quantity,
        stockBefore: before,
        stockAfter: after,
        unitCost: line.costPrice,
        reference: orderNumber,
        reason,
      });
    } catch (error) {
      await db
        .update(tables.productVariants)
        .set({
          stockQuantity: sql`${tables.productVariants.stockQuantity} + ${-deltaMilli}`,
          updatedAt: new Date(),
        })
        .where(eq(tables.productVariants.id, line.variantId!));
      throw error;
    }

    return;
  }

  const updated = await db
    .update(tables.products)
    .set({
      stockQuantity: sql`${tables.products.stockQuantity} + ${deltaMilli}`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(tables.products.id, line.productId),
        sql`${tables.products.stockQuantity} + ${deltaMilli} >= 0`
      )
    )
    .returning({ stockQuantity: tables.products.stockQuantity });

  if (!updated?.length) {
    throw new StockError([
      {
        productId: line.productId,
        variantId: null,
        name: line.productName,
        requested: line.quantity,
        available: line.available,
      },
    ]);
  }

  const after = updated[0].stockQuantity;
  const before = after - deltaMilli / 1000;

  try {
    await db.insert(tables.stockMovements).values({
      id: generateId('mov'),
      productId: line.productId,
      variantId: null,
      type: 'out',
      quantity: -line.quantity,
      stockBefore: before,
      stockAfter: after,
      unitCost: line.costPrice,
      reference: orderNumber,
      reason,
    });
  } catch (error) {
    await db
      .update(tables.products)
      .set({
        stockQuantity: sql`${tables.products.stockQuantity} + ${-deltaMilli}`,
        updatedAt: new Date(),
      })
      .where(eq(tables.products.id, line.productId));
    throw error;
  }
}

/**
 * Deduct every line exactly once for an order. If the order already has an
 * `out` movement with this reference, this is a no-op — retries are safe.
 */
export async function postOrderStock(
  db: Db,
  orderNumber: string,
  lines: ResolvedLine[],
  reason = 'Sale'
): Promise<void> {
  const already = await db.query.stockMovements.findFirst({
    where: and(
      eq(tables.stockMovements.reference, orderNumber),
      eq(tables.stockMovements.type, 'out')
    ),
    columns: { id: true },
  });

  if (already) return;

  const posted: ResolvedLine[] = [];
  try {
    for (const line of lines) {
      // An unresolved website line has no product to deduct. It must never
      // reach the ledger, and nothing is owed to it if the order is cancelled.
      if (!line.productId) continue;

      await deductLine(db, line, orderNumber, reason);
      posted.push(line);
    }
  } catch (error) {
    // Undo what this call already deducted; the order must never be left with a
    // partial ledger.
    for (const line of posted.reverse()) {
      await restoreLine(db, line, orderNumber, 'Sale failed — stock restored');
    }
    throw error;
  }
}

async function restoreLine(
  db: Db,
  line: ResolvedLine,
  orderNumber: string,
  reason: string
) {
  const deltaMilli = Math.round(line.quantity * 1000);

  if (line.stockSource === 'variant') {
    const updated = await db
      .update(tables.productVariants)
      .set({
        stockQuantity: sql`${tables.productVariants.stockQuantity} + ${deltaMilli}`,
        updatedAt: new Date(),
      })
      .where(eq(tables.productVariants.id, line.variantId!))
      .returning({ stockQuantity: tables.productVariants.stockQuantity });

    const after = updated?.[0]?.stockQuantity ?? line.available;
    await db.insert(tables.stockMovements).values({
      id: generateId('mov'),
      productId: line.productId,
      variantId: line.variantId,
      type: 'return',
      quantity: line.quantity,
      stockBefore: after - line.quantity,
      stockAfter: after,
      unitCost: line.costPrice,
      reference: orderNumber,
      reason,
    });
    return;
  }

  const updated = await db
    .update(tables.products)
    .set({
      stockQuantity: sql`${tables.products.stockQuantity} + ${deltaMilli}`,
      updatedAt: new Date(),
    })
    .where(eq(tables.products.id, line.productId))
    .returning({ stockQuantity: tables.products.stockQuantity });

  const after = updated?.[0]?.stockQuantity ?? line.available;
  await db.insert(tables.stockMovements).values({
    id: generateId('mov'),
    productId: line.productId,
    variantId: null,
    type: 'return',
    quantity: line.quantity,
    stockBefore: after - line.quantity,
    stockAfter: after,
    unitCost: line.costPrice,
    reference: orderNumber,
    reason,
  });
}

/**
 * Add back exactly the stock this order took out, exactly once. Uses the ledger
 * as the source so a partially-posted order can never restore more than it sold.
 */
export async function restoreOrderStock(
  db: Db,
  orderNumber: string,
  _lines: ResolvedLine[],
  reason = 'Order cancelled'
): Promise<void> {
  const already = await db.query.stockMovements.findFirst({
    where: and(
      eq(tables.stockMovements.reference, orderNumber),
      eq(tables.stockMovements.type, 'return')
    ),
    columns: { id: true },
  });

  if (already) return;

  const outs = await db.query.stockMovements.findMany({
    where: and(
      eq(tables.stockMovements.reference, orderNumber),
      eq(tables.stockMovements.type, 'out')
    ),
  });

  for (const movement of outs) {
    const quantity = Math.abs(movement.quantity);
    await restoreLine(
      db,
      {
        productId: movement.productId,
        variantId: movement.variantId ?? null,
        productName: '',
        variantName: null,
        sku: null,
        quantity,
        unitPrice: 0,
        lineTotal: 0,
        costPrice: movement.unitCost ?? 0,
        available: 0,
        stockSource: movement.variantId ? 'variant' : 'product',
      },
      orderNumber,
      reason
    );
  }
}

export function linesFromOrderItems(items: OrderItem[]): ResolvedLine[] {
  return items.map((item) => ({
    productId: item.productId ?? '',
    variantId: item.variantId ?? null,
    productName: item.productName,
    variantName: item.variantName ?? null,
    sku: item.sku ?? null,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    listUnitPrice: item.listUnitPrice ?? item.unitPrice,
    priceOverrideReason: item.priceOverrideReason ?? null,
    lineTotal: item.lineTotal,
    costPrice: item.costPrice ?? 0,
    available: Number.MAX_SAFE_INTEGER,
    stockSource: item.variantId ? 'variant' : 'product',
  }));
}

export function customerSpendUpdate(db: Db, customerId: string, total: number, increment = true) {
  const totalMinor = Math.round(total * 100);
  const now = new Date();

  if (!increment) {
    return db
      .update(tables.customers)
      .set({
        orderCount: sql`MAX(${tables.customers.orderCount} - 1, 0)`,
        totalSpent: sql`${tables.customers.totalSpent} - ${totalMinor}`,
        updatedAt: now,
      })
      .where(eq(tables.customers.id, customerId));
  }

  return db
    .update(tables.customers)
    .set({
      orderCount: sql`${tables.customers.orderCount} + 1`,
      totalSpent: sql`${tables.customers.totalSpent} + ${totalMinor}`,
      // ⚠️ Raw SQL does not apply the timestamp mapper, so pass unix seconds.
      firstOrderAt: sql`COALESCE(${tables.customers.firstOrderAt}, ${Math.floor(now.getTime() / 1000)})`,
      lastOrderAt: now,
      updatedAt: now,
    })
    .where(eq(tables.customers.id, customerId));
}

/**
 * Create an order and its lines. Stock is deducted only when the order reaches
 * `paid` (or is created already paid). A failed stock write leaves the order in
 * `payment_review` instead of pretending it was fulfilled.
 */
export async function createOrder(db: Db, input: CreateOrderInput) {
  if (input.externalId) {
    const existing = await db.query.orders.findFirst({
      where: eq(tables.orders.externalId, input.externalId),
    });
    if (existing) return { order: existing, created: false };
  }

  // A replayed checkout must not open a second order. `external_id` is the
  // website's key; this is the provider's, which catches a replay that arrives
  // before the website has recorded its own id.
  const orderPaymentReference = cleanText(input.paymentReference);

  if (orderPaymentReference) {
    const existingOrder = await db.query.orders.findFirst({
      where: eq(tables.orders.paymentReference, orderPaymentReference),
    });
    if (existingOrder) return { order: existingOrder, created: false };
  }

  const channel = cleanText(input.channel) ?? 'manual';
  const manualChannel = channel === 'manual';
  const suppliedPaymentReference = cleanText(input.payment?.reference);

  if (suppliedPaymentReference) {
    const existingPayment = await db.query.payments.findFirst({
      where: eq(tables.payments.reference, suppliedPaymentReference),
      with: { order: true },
    });
    if (existingPayment?.order) {
      if (manualChannel) {
        throw createError({
          statusCode: 409,
          message: 'That payment reference is already attached to another order',
        });
      }
      return { order: existingPayment.order, created: false };
    }
  }

  const lines = await loadOrderLines(db, input.items, {
    channel,
    allowUnmatched: input.allowUnmatched,
  });
  const totals = calcOrderTotals(lines, input.discount, input.delivery);

  if (input.payment?.status && input.payment.status !== 'succeeded') {
    throw createError({
      statusCode: 400,
      message: 'Only a succeeded payment can be recorded on a new order',
    });
  }

  if (
    input.payment?.amount != null &&
    roundMoney(Number(input.payment.amount)) !== totals.total
  ) {
    throw createError({
      statusCode: 409,
      message: 'Payment amount does not match the order total',
      data: { expected: totals.total, received: roundMoney(Number(input.payment.amount)) },
    });
  }

  const hasSettledPayment =
    input.payment?.status === 'succeeded' || Boolean(suppliedPaymentReference);

  const requestedStatus: OrderStatus =
    input.status ?? (hasSettledPayment ? 'paid' : 'draft');

  const paidAtCreation =
    requestedStatus === 'paid' ||
    requestedStatus === 'fulfilled' ||
    requestedStatus === 'closed';

  if (hasSettledPayment && !paidAtCreation) {
    throw createError({
      statusCode: 400,
      message: 'A settled payment requires a paid, fulfilled or closed order',
    });
  }

  if (paidAtCreation) {
    assertStockAvailable(lines);
  }

  const resolvedCustomer = await resolveCustomer(
    db,
    input.customerId,
    input.customer,
    { requireContact: manualChannel }
  );
  const customer = resolvedCustomer.customer;

  const cleanupCreatedCustomer = async () => {
    if (!resolvedCustomer.created) return;

    await db.delete(tables.customers).where(
      and(
        eq(tables.customers.id, customer.id),
        sql`NOT EXISTS (
          SELECT 1 FROM orders WHERE customer_id = ${customer.id}
        )`
      )
    );
  };

  let address: typeof tables.addresses.$inferSelect | null = null;
  let addressCreated = false;

  try {
    if (input.address === null) {
      address = null;
    } else if (input.address !== undefined) {
      const resolvedAddress = await resolveAddress(db, customer.id, input.address);
      address = resolvedAddress.address;
      addressCreated = resolvedAddress.created;
    } else if (input.customer) {
      const resolvedAddress = await resolveAddress(db, customer.id, input.customer);
      address = resolvedAddress.address;
      addressCreated = resolvedAddress.created;
    } else {
      address =
        (await db.query.addresses.findFirst({
          where: and(
            eq(tables.addresses.customerId, customer.id),
            eq(tables.addresses.isDefault, true)
          ),
        })) ?? null;
    }
  } catch (error) {
    await cleanupCreatedCustomer();
    throw error;
  }

  const orderId = generateId('ord');
  const orderNumber = cleanText(input.orderNumber) ?? generateOrderNumber();
  const now = new Date();
  const paymentReference =
    suppliedPaymentReference ??
    (paidAtCreation ? `manual_${orderId}` : null);

  const orderRow = {
    id: orderId,
    orderNumber,
    externalId: cleanText(input.externalId),
    customerId: customer.id,
    deliveryAddressId: address?.id ?? null,
    deliveryAddressJson: address
      ? {
          line1: address.line1,
          line2: address.line2,
          city: address.city,
          state: address.state,
          postcode: address.postcode,
          country: address.country,
        }
      : null,
    status: requestedStatus,
    channel,
    paymentStatus: paidAtCreation ? ('paid' as const) : ('pending' as const),
    paymentProvider:
      input.paymentProvider ??
      input.payment?.provider ??
      (paidAtCreation ? 'manual' : null),
    paymentReference: orderPaymentReference,
    sessionId: cleanText(input.sessionId),
    discountId: null,
    currency: cleanText(input.currency) ?? 'NGN',
    subtotal: totals.subtotal,
    discount: totals.discount,
    delivery: totals.delivery,
    total: totals.total,
    amountMismatch: false,
    notes: cleanText(input.notes),
    fulfilledAt:
      requestedStatus === 'fulfilled' || requestedStatus === 'closed' ? now : null,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
  };

  const itemRows = lines.map((line) => ({
    id: generateId('oi'),
    orderId,
    productId: line.productId || null,
    variantId: line.variantId,
    productName: line.productName,
    variantName: line.variantName,
    sku: line.sku,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    listUnitPrice: line.listUnitPrice,
    priceOverrideReason: line.priceOverrideReason,
    lineTotal: line.lineTotal,
    costPrice: line.costPrice,
    createdAt: now,
  }));

  const cleanupFailedWrite = async () => {
    if (addressCreated && address) {
      await db.delete(tables.addresses).where(
        and(
          eq(tables.addresses.id, address.id),
          sql`NOT EXISTS (
            SELECT 1 FROM orders WHERE delivery_address_id = ${address.id}
          )`
        )
      );
      await db.run(sql`
        UPDATE addresses
        SET is_default = 1
        WHERE id = (
          SELECT id FROM addresses
          WHERE customer_id = ${customer.id}
          ORDER BY created_at DESC, id DESC
          LIMIT 1
        )
        AND NOT EXISTS (
          SELECT 1 FROM addresses
          WHERE customer_id = ${customer.id} AND is_default = 1
        )
      `);
    }

    await cleanupCreatedCustomer();
  };

  try {
    const statements: any[] = [
      db.insert(tables.orders).values(orderRow),
      db.insert(tables.orderItems).values(itemRows),
    ];

    if (paidAtCreation) {
      statements.push(customerSpendUpdate(db, customer.id, totals.total, true));
      statements.push(
        db.insert(tables.payments).values({
          id: generateId('pay'),
          orderId,
          customerId: customer.id,
          provider: input.payment?.provider ?? 'manual',
          reference: paymentReference!,
          amount: input.payment?.amount ?? totals.total,
          currency: orderRow.currency,
          status: input.payment?.status ?? 'succeeded',
          channel: cleanText(input.payment?.channel),
          paidAt: input.payment?.paidAt ? new Date(input.payment.paidAt) : now,
          rawPayload: input.payment?.rawPayload ?? null,
          createdAt: now,
        })
      );
    }

    await db.batch(statements as [any, ...any[]]);
  } catch (error: any) {
    await cleanupFailedWrite();

    if (input.externalId) {
      const raced = await db.query.orders.findFirst({
        where: eq(tables.orders.externalId, input.externalId),
      });
      if (raced) return { order: raced, created: false };
    }
    if (orderPaymentReference) {
      const racedOrder = await db.query.orders.findFirst({
        where: eq(tables.orders.paymentReference, orderPaymentReference),
      });
      if (racedOrder) return { order: racedOrder, created: false };
    }
    if (paymentReference) {
      const racedPayment = await db.query.payments.findFirst({
        where: eq(tables.payments.reference, paymentReference),
        with: { order: true },
      });
      if (racedPayment?.order) {
        if (manualChannel && suppliedPaymentReference) {
          throw createError({
            statusCode: 409,
            message: 'That payment reference is already attached to another order',
          });
        }
        return { order: racedPayment.order, created: false };
      }
    }
    throw error;
  }

  const order = await db.query.orders.findFirst({
    where: eq(tables.orders.id, orderId),
  });

  if (!order) {
    await cleanupFailedWrite();
    throw createError({ statusCode: 500, message: 'Order was not created' });
  }

  if (paidAtCreation) {
    try {
      await postOrderStock(db, orderNumber, lines, 'Sale');
    } catch (error) {
      await db
        .update(tables.orders)
        .set({
          status: 'payment_review',
          updatedAt: new Date(),
        })
        .where(eq(tables.orders.id, orderId));
      await db
        .update(tables.customers)
        .set({
          orderCount: sql`MAX(${tables.customers.orderCount} - 1, 0)`,
          totalSpent: sql`${tables.customers.totalSpent} - ${Math.round(totals.total * 100)}`,
          updatedAt: new Date(),
        })
        .where(eq(tables.customers.id, customer.id));

      if (error instanceof StockError) {
        throw createError({
          statusCode: 409,
          message: 'Insufficient stock. The order is held for payment review.',
          data: { orderNumber, status: 'payment_review', unavailable: error.details },
        });
      }
      throw error;
    }
  }

  return { order, created: true };
}
