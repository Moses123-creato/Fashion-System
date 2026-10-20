import { eq } from 'drizzle-orm';
import { assertProductNumbers, ValidationError, coerceNumber } from '~~/server/utils/numbers';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const id = getRouterParam(event, 'id');
  const body = await readBody(event);

  if (!id) {
    throw createError({ statusCode: 400, message: 'Product ID is required' });
  }

  try {
    assertProductNumbers(body);
  } catch (error) {
    if (error instanceof ValidationError) {
      throw createError({ statusCode: 400, message: error.message });
    }
    throw error;
  }

  await db
    .update(tables.products)
    .set({
      name: body.name,
      sku: body.sku || null,
      barcode: body.barcode || null,
      description: body.description || null,
      categoryId: body.categoryId || null,
      costPrice: coerceNumber(body.costPrice, 0),
      sellingPrice: coerceNumber(body.sellingPrice, 0),
      marginPercent: coerceNumber(body.marginPercent, 30),
      taxId: body.taxId || null,
      stockQuantity: coerceNumber(body.stockQuantity, 0),
      stockMin: coerceNumber(body.stockMin, 0),
      stockMax: body.stockMax == null ? null : coerceNumber(body.stockMax, 0),
      unit: body.unit || 'unit',
      productType: body.productType === 'raw_material' ? 'raw_material' : 'finished_good',
      supplierId: body.supplierId || null,
      options: body.options || null,
      updatedAt: new Date(),
    })
    .where(eq(tables.products.id, id));

  await db
    .delete(tables.productVariants)
    .where(eq(tables.productVariants.productId, id));

  if (
    body.variants &&
    Array.isArray(body.variants) &&
    body.variants.length > 0
  ) {
    const variantsToInsert = body.variants.map((v: any) => ({
      id: v.id || generateId('var'),
      productId: id,
      name: v.name,
      sku: v.sku || null,
      barcode: v.barcode || null,
      costPrice: coerceNumber(v.costPrice, 0),
      marginPercent: coerceNumber(v.marginPercent, 30),
      price: coerceNumber(v.price, 0),
      taxId: v.taxId || null,
      stockQuantity: coerceNumber(v.stockQuantity, 0),
      stockMin: coerceNumber(v.stockMin, 0),
      stockMax: v.stockMax == null ? null : coerceNumber(v.stockMax, 0),
      supplierId: v.supplierId || null,
    }));
    await db.insert(tables.productVariants).values(variantsToInsert);
  }

  return { success: true };
});
