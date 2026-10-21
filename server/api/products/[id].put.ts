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
      // ⚠️ `stockQuantity` is DELIBERATELY ABSENT (Q-STOCKSRC-01 — the ledger
      // is truth). Omitting it leaves the column untouched, so an edit can
      // never change the balance without writing a movement. Stock changes
      // go through the movements endpoint, which writes the ledger and the
      // balance together.
      stockMin: coerceNumber(body.stockMin, 0),
      stockMax: body.stockMax == null ? null : coerceNumber(body.stockMax, 0),
      unit: body.unit || 'unit',
      productType: body.productType === 'raw_material' ? 'raw_material' : 'finished_good',
      supplierId: body.supplierId || null,
      options: body.options || null,
      updatedAt: new Date(),
    })
    .where(eq(tables.products.id, id));

  // Keep the denormalised media SKU mirror in step. SKUs are editable
  // (Q-SKU-01 = unique but editable), so a mirror written at upload time would
  // otherwise hold a stale value forever.
  const newSku = body.sku || null;
  await db
    .update(tables.productMedia)
    .set({ sku: newSku })
    .where(eq(tables.productMedia.productId, id));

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
