import { eq } from 'drizzle-orm';
import { requireInt, ValidationError, coerceNumber } from '~~/server/utils/numbers';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const body = await readBody(event);

  if (!body.productId) {
    throw createError({ statusCode: 400, message: 'Product ID is required' });
  }

  const product = await db.query.products.findFirst({
    where: eq(tables.products.id, body.productId),
  });

  if (!product) {
    throw createError({ statusCode: 404, message: 'Product not found' });
  }

  // ⚠️ Validated BEFORE any arithmetic. `currentStock + quantity` with a string
  // quantity performs JavaScript string concatenation — `39 + ''` is `"39"`,
  // which SQLite stores as TEXT in an INTEGER column and poisons the ledger.
  let quantity: number;
  try {
    quantity = requireInt(body.quantity, 'Quantity', { max: 1_000_000 });
  } catch (error) {
    if (error instanceof ValidationError) {
      throw createError({ statusCode: 400, message: error.message });
    }
    throw error;
  }

  if (quantity === 0) {
    throw createError({ statusCode: 400, message: 'Quantity cannot be zero' });
  }

  const currentStock = coerceNumber(product.stockQuantity, 0);

  if (body.type === 'out') {
    quantity = -Math.abs(quantity);
  }

  const newStock = currentStock + quantity;

  if (newStock < 0) {
    throw createError({
      statusCode: 400,
      message: `Insufficient stock. Current: ${currentStock}, Requested: ${Math.abs(
        quantity
      )}`,
    });
  }

  const id = generateId('mov');

  await db.insert(tables.stockMovements).values({
    id,
    productId: body.productId,
    type: body.type,
    quantity,
    stockBefore: currentStock,
    stockAfter: newStock,
    unitCost: product.costPrice ?? 0,
    reference: body.reference || null,
    reason: body.reason || null,
    supplierId: body.supplierId || null,
  });

  await db
    .update(tables.products)
    .set({
      stockQuantity: newStock,
      updatedAt: new Date(),
    })
    .where(eq(tables.products.id, body.productId));

  return { id, newStock };
});
