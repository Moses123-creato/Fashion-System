import { eq } from 'drizzle-orm';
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
    // ⚠️ The ledger owns the balance (Q-STOCKSRC-01). A new product starts
    // at zero; any opening stock is written as a movement below.
    stockQuantity: 0,
    stockMin: coerceNumber(body.stockMin, 0),
    stockMax: body.stockMax == null ? null : coerceNumber(body.stockMax, 0),
    unit: body.unit || 'unit',
    productType: body.productType === 'raw_material' ? 'raw_material' : 'finished_good',
    supplierId: body.supplierId || null,
    isActive: true,
    options: body.options || null,
  });

  // ⚠️ OPENING BALANCE (Q-STOCKSRC-01 — the ledger is truth).
  //
  // The product's stock field is the OPENING stock, not a free-form balance.
  // It is written as a movement so the ledger can always be summed to explain
  // the balance. Without this, a product created with 39 units would have a
  // balance of 39 and a ledger of nothing — permanently irreconcilable.
  const openingStock = coerceNumber(body.stockQuantity, 0);

  if (openingStock !== 0) {
    await db.insert(tables.stockMovements).values({
      id: generateId('mov'),
      productId: id,
      type: 'in',
      quantity: openingStock,
      stockBefore: 0,
      stockAfter: openingStock,
      unitCost: coerceNumber(body.costPrice, 0),
      reason: 'Opening balance',
      reference: null,
      supplierId: body.supplierId || null,
    });

    // Now that the movement is recorded, set the cached balance to match.
    await db
      .update(tables.products)
      .set({ stockQuantity: openingStock })
      .where(eq(tables.products.id, id));
  }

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
