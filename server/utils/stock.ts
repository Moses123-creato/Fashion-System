import { and, eq, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { requireQuantity, ValidationError } from './numbers';

type Db = ReturnType<typeof useDB>;

const variantStockSum = sql<number>`(
  SELECT SUM(${tables.productVariants.stockQuantity})
  FROM ${tables.productVariants}
  WHERE ${tables.productVariants.productId} = ${tables.products.id}
)`;

const variantStockMinSum = sql<number>`(
  SELECT SUM(${tables.productVariants.stockMin})
  FROM ${tables.productVariants}
  WHERE ${tables.productVariants.productId} = ${tables.products.id}
)`;

const variantStockValueMinor = sql<number>`(
  SELECT SUM(${tables.productVariants.costPrice} * ${tables.productVariants.stockQuantity})
  FROM ${tables.productVariants}
  WHERE ${tables.productVariants.productId} = ${tables.products.id}
)`;

export const effectiveStockMilli = sql<number>`COALESCE(${variantStockSum}, ${tables.products.stockQuantity})`;
export const effectiveStock = sql<number>`(${effectiveStockMilli}) / 1000.0`;
export const effectiveStockMinMilli = sql<number>`COALESCE(${variantStockMinSum}, ${tables.products.stockMin})`;
export const effectiveStockMin = sql<number>`(${effectiveStockMinMilli}) / 1000.0`;
export const effectiveStockValueMinor = sql<number>`COALESCE(
  ${variantStockValueMinor},
  ${tables.products.costPrice} * ${tables.products.stockQuantity}
)`;
export const effectiveStockValue = sql<number>`(${effectiveStockValueMinor}) / 100000.0`;

export interface StockTarget {
  productId: string;
  variantId?: string | null;
}

export interface StockChangeInput extends StockTarget {
  type: 'in' | 'out' | 'adjustment' | 'transfer' | 'return';
  quantity: number;
  reason?: string | null;
  reference?: string | null;
  supplierId?: string | null;
  unitCost?: number | null;
}

export interface StockChangeResult {
  id: string;
  newStock: number;
  variantId: string | null;
  productId: string;
}

function movementDelta(type: StockChangeInput['type'], quantity: number): number {
  if (type === 'in' || type === 'return') return Math.abs(quantity);
  if (type === 'out') return -Math.abs(quantity);
  return quantity;
}

function parseQuantity(value: unknown, label: string): number {
  try {
    return requireQuantity(value, label, { max: 1_000_000 });
  } catch (error) {
    if (error instanceof ValidationError) {
      throw createError({ statusCode: 400, message: error.message });
    }
    throw error;
  }
}

export async function loadStockTarget(db: Db, target: StockTarget) {
  const product = await db.query.products.findFirst({
    where: eq(tables.products.id, target.productId),
  });

  if (!product) {
    throw createError({ statusCode: 404, message: 'Product not found' });
  }

  if (target.variantId) {
    const variant = await db.query.productVariants.findFirst({
      where: eq(tables.productVariants.id, target.variantId),
    });

    if (!variant || variant.productId !== product.id) {
      throw createError({ statusCode: 404, message: 'Variant not found' });
    }

    return { product, variant, currentStock: variant.stockQuantity ?? 0 };
  }

  const variantCount = await db
    .select({ count: sql<number>`count(*)` })
    .from(tables.productVariants)
    .where(eq(tables.productVariants.productId, product.id));

  if ((variantCount[0]?.count ?? 0) > 0) {
    throw createError({
      statusCode: 400,
      message: 'Select a variant for this product before recording stock.',
    });
  }

  return { product, variant: null, currentStock: product.stockQuantity ?? 0 };
}

export async function applyStockChange(
  db: Db,
  input: StockChangeInput
): Promise<StockChangeResult> {
  const { product, variant, currentStock } = await loadStockTarget(db, input);
  const quantity = parseQuantity(input.quantity, 'Quantity');
  const delta = movementDelta(input.type, quantity);

  if (delta === 0) {
    throw createError({ statusCode: 400, message: 'Quantity cannot be zero' });
  }

  const deltaMilli = Math.round(delta * 1000);
  const id = generateId('mov');
  const variantId = variant?.id ?? null;
  const unitCost =
    input.unitCost != null && Number.isFinite(Number(input.unitCost))
      ? Number(input.unitCost)
      : variant?.costPrice ?? product.costPrice ?? 0;

  if (variant) {
    const updated = await db
      .update(tables.productVariants)
      .set({
        stockQuantity: sql`${tables.productVariants.stockQuantity} + ${deltaMilli}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(tables.productVariants.id, variant.id),
          sql`${tables.productVariants.stockQuantity} + ${deltaMilli} >= 0`
        )
      )
      .returning({ stockQuantity: tables.productVariants.stockQuantity });

    if (!updated?.length) {
      throw createError({
        statusCode: 409,
        message: `Insufficient stock. Another movement may have been recorded first — reload and try again.`,
      });
    }

    const newStock = updated[0].stockQuantity;
    const before = newStock - delta;

    try {
      await db.insert(tables.stockMovements).values({
        id,
        productId: product.id,
        variantId: variant.id,
        type: input.type,
        quantity: delta,
        stockBefore: before,
        stockAfter: newStock,
        unitCost,
        reference: input.reference || null,
        reason: input.reason || null,
        supplierId: input.supplierId || null,
      });
    } catch (error) {
      await db
        .update(tables.productVariants)
        .set({
          stockQuantity: sql`${tables.productVariants.stockQuantity} + ${-deltaMilli}`,
          updatedAt: new Date(),
        })
        .where(eq(tables.productVariants.id, variant.id));
      throw error;
    }

    return { id, newStock, variantId, productId: product.id };
  }

  const updated = await db
    .update(tables.products)
    .set({
      stockQuantity: sql`${tables.products.stockQuantity} + ${deltaMilli}`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(tables.products.id, product.id),
        sql`${tables.products.stockQuantity} + ${deltaMilli} >= 0`
      )
    )
    .returning({ stockQuantity: tables.products.stockQuantity });

  if (!updated?.length) {
    throw createError({
      statusCode: 409,
      message: `Insufficient stock. Another movement may have been recorded first — reload and try again.`,
    });
  }

  const newStock = updated[0].stockQuantity;
  const before = newStock - delta;

  try {
    await db.insert(tables.stockMovements).values({
      id,
      productId: product.id,
      variantId: null,
      type: input.type,
      quantity: delta,
      stockBefore: before,
      stockAfter: newStock,
      unitCost,
      reference: input.reference || null,
      reason: input.reason || null,
      supplierId: input.supplierId || null,
    });
  } catch (error) {
    await db
      .update(tables.products)
      .set({
        stockQuantity: sql`${tables.products.stockQuantity} + ${-deltaMilli}`,
        updatedAt: new Date(),
      })
      .where(eq(tables.products.id, product.id));
    throw error;
  }

  return { id, newStock, variantId, productId: product.id };
}

export async function postStockCount(
  db: Db,
  input: StockTarget & { countedQuantity: number; reason?: string | null }
) {
  const { product, variant, currentStock } = await loadStockTarget(db, input);
  const counted = parseQuantity(input.countedQuantity, 'Counted quantity');
  let parsed: number;

  try {
    parsed = requireQuantity(counted, 'Counted quantity', { min: 0, max: 1_000_000 });
  } catch (error) {
    if (error instanceof ValidationError) {
      throw createError({ statusCode: 400, message: error.message });
    }
    throw error;
  }

  const delta = Math.round((parsed - currentStock) * 1000) / 1000;
  const variantId = variant?.id ?? null;

  if (delta === 0) {
    return {
      id: null,
      newStock: currentStock,
      variantId,
      productId: product.id,
      adjustment: 0,
    };
  }

  const currentMilli = Math.round(currentStock * 1000);
  const countedMilli = Math.round(parsed * 1000);

  if (variant) {
    const updated = await db
      .update(tables.productVariants)
      .set({ stockQuantity: parsed, updatedAt: new Date() })
      .where(
        and(
          eq(tables.productVariants.id, variant.id),
          sql`${tables.productVariants.stockQuantity} = ${currentMilli}`
        )
      )
      .returning({ stockQuantity: tables.productVariants.stockQuantity });

    if (!updated?.length) {
      throw createError({
        statusCode: 409,
        message: 'Stock changed while you were counting. Reload and count again.',
      });
    }

    const id = generateId('mov');
    try {
      await db.insert(tables.stockMovements).values({
        id,
        productId: product.id,
        variantId: variant.id,
        type: 'adjustment',
        quantity: delta,
        stockBefore: currentStock,
        stockAfter: parsed,
        unitCost: variant.costPrice ?? product.costPrice ?? 0,
        reason: input.reason || 'Stock count',
      });
    } catch (error) {
      await db
        .update(tables.productVariants)
        .set({ stockQuantity: currentStock, updatedAt: new Date() })
        .where(eq(tables.productVariants.id, variant.id));
      throw error;
    }

    return { id, newStock: parsed, variantId, productId: product.id, adjustment: delta };
  }

  const updated = await db
    .update(tables.products)
    .set({ stockQuantity: parsed, updatedAt: new Date() })
    .where(
      and(
        eq(tables.products.id, product.id),
        sql`${tables.products.stockQuantity} = ${currentMilli}`
      )
    )
    .returning({ stockQuantity: tables.products.stockQuantity });

  if (!updated?.length) {
    throw createError({
      statusCode: 409,
      message: 'Stock changed while you were counting. Reload and count again.',
    });
  }

  const id = generateId('mov');
  try {
    await db.insert(tables.stockMovements).values({
      id,
      productId: product.id,
      variantId: null,
      type: 'adjustment',
      quantity: delta,
      stockBefore: currentStock,
      stockAfter: parsed,
      unitCost: product.costPrice ?? 0,
      reason: input.reason || 'Stock count',
    });
  } catch (error) {
    await db
      .update(tables.products)
      .set({ stockQuantity: currentStock, updatedAt: new Date() })
      .where(eq(tables.products.id, product.id));
    throw error;
  }

  return { id, newStock: parsed, variantId, productId: product.id, adjustment: delta };
}

export const stockExpressions: Record<string, SQL<number>> = {
  effectiveStockMilli,
  effectiveStock,
  effectiveStockMinMilli,
  effectiveStockMin,
  effectiveStockValueMinor,
  effectiveStockValue,
};
