import { assertProductNumbers, ValidationError, coerceNumber } from '~~/server/utils/numbers';
export default defineEventHandler(async (event) => {

  const db = useDB();
  const body = await readBody(event);

  try {
    assertProductNumbers(body);
  } catch (error) {
    if (error instanceof ValidationError) {
      throw createError({ statusCode: 400, message: error.message });
    }
    throw error;
  }

  const id = generateId('prod');

  await db.insert(tables.products).values({
    id,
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
    isActive: true,
    options: body.options || null,
  });

  if (
    body.variants &&
    Array.isArray(body.variants) &&
    body.variants.length > 0
  ) {
    const variantsToInsert = body.variants.map((v: any) => ({
      id: generateId('var'),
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

  return { id };
});
