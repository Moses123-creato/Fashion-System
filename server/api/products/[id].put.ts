import { and, eq } from 'drizzle-orm';
import { assertProductNumbers, ValidationError, coerceNumber } from '~~/server/utils/numbers';
import { applyStockChange } from '~~/server/utils/stock';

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
      stockMin: coerceNumber(body.stockMin, 0),
      stockMax: body.stockMax == null ? null : coerceNumber(body.stockMax, 0),
      unit: body.unit || 'unit',
      productType: body.productType === 'raw_material' ? 'raw_material' : 'finished_good',
      supplierId: body.supplierId || null,
      options: body.options || null,
      updatedAt: new Date(),
    })
    .where(eq(tables.products.id, id));

  const newSku = body.sku || null;
  await db
    .update(tables.productMedia)
    .set({ sku: newSku })
    .where(eq(tables.productMedia.productId, id));

  if (Array.isArray(body.variants)) {
    const existing = await db.query.productVariants.findMany({
      where: eq(tables.productVariants.productId, id),
    });
    const byId = new Map(existing.map((variant) => [variant.id, variant]));
    const kept = new Set<string>();

    for (const [index, incoming] of body.variants.entries()) {
      const incomingId = incoming?.id ? String(incoming.id) : null;
      const current = incomingId ? byId.get(incomingId) : undefined;

      if (incomingId && !current) {
        throw createError({
          statusCode: 400,
          message: `Variant ${index + 1} does not belong to this product`,
        });
      }

      const quantity = coerceNumber(
        incoming?.stockQuantity,
        current?.stockQuantity ?? 0
      );

      if (quantity < 0) {
        throw createError({
          statusCode: 400,
          message: `Variant ${index + 1} stock cannot be negative`,
        });
      }

      if (current) {
        kept.add(current.id);
        await db
          .update(tables.productVariants)
          .set({
            name: incoming.name,
            sku: incoming.sku || null,
            barcode: incoming.barcode || null,
            costPrice: coerceNumber(incoming.costPrice, 0),
            marginPercent: coerceNumber(incoming.marginPercent, 30),
            price: coerceNumber(incoming.price, 0),
            stockMin: coerceNumber(incoming.stockMin, 0),
            stockMax:
              incoming.stockMax == null ? null : coerceNumber(incoming.stockMax, 0),
            supplierId: incoming.supplierId || null,
            updatedAt: new Date(),
          })
          .where(eq(tables.productVariants.id, current.id));

        const delta = Math.round((quantity - (current.stockQuantity ?? 0)) * 1000) / 1000;
        if (delta !== 0) {
          await applyStockChange(db, {
            productId: id,
            variantId: current.id,
            type: delta > 0 ? 'in' : 'out',
            quantity: Math.abs(delta),
            reason: 'Variant stock adjusted',
          });
        }
        continue;
      }

      const variantId = generateId('var');
      await db.insert(tables.productVariants).values({
        id: variantId,
        productId: id,
        name: incoming.name,
        sku: incoming.sku || null,
        barcode: incoming.barcode || null,
        costPrice: coerceNumber(incoming.costPrice, 0),
        marginPercent: coerceNumber(incoming.marginPercent, 30),
        price: coerceNumber(incoming.price, 0),
        stockQuantity: 0,
        stockMin: coerceNumber(incoming.stockMin, 0),
        stockMax:
          incoming.stockMax == null ? null : coerceNumber(incoming.stockMax, 0),
        supplierId: incoming.supplierId || null,
      });

      if (quantity > 0) {
        await applyStockChange(db, {
          productId: id,
          variantId,
          type: 'in',
          quantity,
          reason: 'Opening balance',
        });
      }
    }

    for (const current of existing) {
      if (kept.has(current.id)) continue;

      const movement = await db.query.stockMovements.findFirst({
        where: eq(tables.stockMovements.variantId, current.id),
        columns: { id: true },
      });
      const orderLine = await db.query.orderItems.findFirst({
        where: eq(tables.orderItems.variantId, current.id),
        columns: { id: true },
      });

      if (movement || orderLine) {
        throw createError({
          statusCode: 409,
          message: `"${current.name}" has stock or order history and cannot be removed.`,
        });
      }

      await db
        .delete(tables.productVariants)
        .where(
          and(
            eq(tables.productVariants.id, current.id),
            eq(tables.productVariants.productId, id)
          )
        );
    }
  }

  return { success: true };
});
