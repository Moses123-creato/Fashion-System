import { assertProductNumbers, ValidationError, coerceNumber } from '~~/server/utils/numbers';
import { applyStockChange } from '~~/server/utils/stock';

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
  const hasVariants = Array.isArray(body.variants) && body.variants.length > 0;
  const openingStock = coerceNumber(body.stockQuantity, 0);

  if (openingStock < 0) {
    throw createError({ statusCode: 400, message: 'Opening stock cannot be negative' });
  }

  if (hasVariants && openingStock > 0) {
    throw createError({
      statusCode: 400,
      message: 'Enter opening stock on each variant instead of the product.',
    });
  }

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
    stockQuantity: 0,
    stockMin: coerceNumber(body.stockMin, 0),
    stockMax: body.stockMax == null ? null : coerceNumber(body.stockMax, 0),
    unit: body.unit || 'unit',
    productType: body.productType === 'raw_material' ? 'raw_material' : 'finished_good',
    supplierId: body.supplierId || null,
    isActive: true,
    options: body.options || null,
  });

  if (hasVariants) {
    const variantsToInsert = body.variants.map((variant: any) => ({
      id: generateId('var'),
      productId: id,
      name: variant.name,
      sku: variant.sku || null,
      barcode: variant.barcode || null,
      costPrice: coerceNumber(variant.costPrice, 0),
      marginPercent: coerceNumber(variant.marginPercent, 30),
      price: coerceNumber(variant.price, 0),
      stockQuantity: 0,
      stockMin: coerceNumber(variant.stockMin, 0),
      stockMax: variant.stockMax == null ? null : coerceNumber(variant.stockMax, 0),
      supplierId: variant.supplierId || null,
    }));

    await db.insert(tables.productVariants).values(variantsToInsert);

    for (const [index, variant] of body.variants.entries()) {
      const quantity = coerceNumber(variant.stockQuantity, 0);
      if (quantity < 0) {
        throw createError({
          statusCode: 400,
          message: `Variant ${index + 1} opening stock cannot be negative`,
        });
      }

      if (quantity > 0) {
        await applyStockChange(db, {
          productId: id,
          variantId: variantsToInsert[index].id,
          type: 'in',
          quantity,
          reason: 'Opening balance',
          supplierId: body.supplierId || null,
        });
      }
    }
  } else if (openingStock > 0) {
    await applyStockChange(db, {
      productId: id,
      type: 'in',
      quantity: openingStock,
      reason: 'Opening balance',
      supplierId: body.supplierId || null,
    });
  }

  return { id };
});
