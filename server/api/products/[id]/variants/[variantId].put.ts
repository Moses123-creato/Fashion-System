import { eq } from 'drizzle-orm';
import { assertProductNumbers, ValidationError, coerceNumber } from '~~/server/utils/numbers';
import { applyStockChange } from '~~/server/utils/stock';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const productId = getRouterParam(event, 'id');
  const variantId = getRouterParam(event, 'variantId');
  const body = await readBody(event);

  try {
    assertProductNumbers(body);
  } catch (error) {
    if (error instanceof ValidationError) {
      throw createError({ statusCode: 400, message: error.message });
    }
    throw error;
  }

  if (!productId || !variantId) {
    throw createError({
      statusCode: 400,
      message: 'Product ID and Variant ID are required',
    });
  }

  const existing = await db.query.productVariants.findFirst({
    where: eq(tables.productVariants.id, variantId),
  });

  if (!existing || existing.productId !== productId) {
    throw createError({
      statusCode: 404,
      message: 'Variant not found',
    });
  }

  const quantity = coerceNumber(body.stockQuantity, existing.stockQuantity ?? 0);
  if (quantity < 0) {
    throw createError({ statusCode: 400, message: 'Stock cannot be negative' });
  }

  await db
    .update(tables.productVariants)
    .set({
      name: body.name,
      sku: body.sku || null,
      barcode: body.barcode || null,
      costPrice: coerceNumber(body.costPrice, 0),
      marginPercent: coerceNumber(body.marginPercent, 30),
      price: coerceNumber(body.price, 0),
      stockMin: coerceNumber(body.stockMin, 0),
      supplierId: body.supplierId || null,
      updatedAt: new Date(),
    })
    .where(eq(tables.productVariants.id, variantId));

  const delta = Math.round((quantity - (existing.stockQuantity ?? 0)) * 1000) / 1000;
  if (delta !== 0) {
    await applyStockChange(db, {
      productId,
      variantId,
      type: delta > 0 ? 'in' : 'out',
      quantity: Math.abs(delta),
      reason: 'Variant stock adjusted',
    });
  }

  return db.query.productVariants.findFirst({
    where: eq(tables.productVariants.id, variantId),
  });
});
