import { applyStockChange } from '~~/server/utils/stock';

const MOVEMENT_TYPES = ['in', 'out', 'adjustment', 'transfer', 'return'] as const;

export default defineEventHandler(async (event) => {
  const db = useDB();
  const body = await readBody(event);

  if (!body.productId) {
    throw createError({ statusCode: 400, message: 'Product ID is required' });
  }

  const type = String(body.type || 'in');
  if (!MOVEMENT_TYPES.includes(type as (typeof MOVEMENT_TYPES)[number])) {
    throw createError({ statusCode: 400, message: 'Invalid movement type' });
  }

  return applyStockChange(db, {
    productId: body.productId,
    variantId: body.variantId || null,
    type: type as (typeof MOVEMENT_TYPES)[number],
    quantity: body.quantity,
    reason: body.reason || null,
    reference: body.reference || null,
    supplierId: body.supplierId || null,
    unitCost: body.unitCost ?? null,
  });
});
