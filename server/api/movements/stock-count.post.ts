import { postStockCount } from '~~/server/utils/stock';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const body = await readBody(event);

  if (!body.productId) {
    throw createError({ statusCode: 400, message: 'Product ID is required' });
  }

  if (body.countedQuantity === undefined || body.countedQuantity === null) {
    throw createError({ statusCode: 400, message: 'Counted quantity is required' });
  }

  return postStockCount(db, {
    productId: body.productId,
    variantId: body.variantId || null,
    countedQuantity: body.countedQuantity,
    reason: body.reason || null,
  });
});
