import { and, eq, sql } from 'drizzle-orm';
import { requireQuantity, ValidationError } from '~~/server/utils/numbers';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const body = await readBody(event);

  if (!body.productId) {
    throw createError({ statusCode: 400, message: 'Product ID is required' });
  }

  const product = await db.query.products.findFirst({
    where: eq(tables.products.id, body.productId),
    columns: { id: true, costPrice: true, stockQuantity: true },
  });

  if (!product) {
    throw createError({ statusCode: 404, message: 'Product not found' });
  }

  // ⚠️ Validated BEFORE any arithmetic. `currentStock + quantity` with a string
  // quantity performs JavaScript string concatenation — `39 + ''` is `"39"`,
  // which SQLite stores as TEXT in an INTEGER column and poisons the ledger.
  //
  // ⚠️ Quantities keep their fraction. `requireQuantity` preserves 3 dp, so
  // 3.5 yards of fabric stays 3.5. The old `Math.round` silently turned 2.7
  // into 3 — a real stock loss with no warning.
  let quantity: number;
  try {
    quantity = requireQuantity(body.quantity, 'Quantity', { max: 1_000_000 });
  } catch (error) {
    if (error instanceof ValidationError) {
      throw createError({ statusCode: 400, message: error.message });
    }
    throw error;
  }

  if (quantity === 0) {
    throw createError({ statusCode: 400, message: 'Quantity cannot be zero' });
  }

  if (body.type === 'out') {
    quantity = -Math.abs(quantity);
  }

  // ⚠️ THE CONCURRENCY FIX (Q-CONC-01).
  //
  // The previous shape was read-then-write:
  //
  //     const currentStock = product.stockQuantity;   // READ
  //     const newStock = currentStock + quantity;      // COMPUTE
  //     if (newStock < 0) throw ...                   // CHECK
  //     await db.update(...).set({ stockQuantity: newStock });  // WRITE
  //
  // Two movements arriving together both read the same balance, both compute,
  // and both write — so the ledger records two issues of 8 while the balance
  // ends at 2 instead of -6. The stock is silently wrong.
  //
  // D1 has no interactive transactions (`db.transaction()` fails with
  // "Failed query: begin"), so a row lock is not available. Instead this is ONE
  // atomic statement: the guard lives in the WHERE clause, and the database
  // refuses the write that would go negative.
  //
  // The column is milli-units, so the arithmetic below is in milli-units too.
  const deltaMilli = Math.round(quantity * 1000);

  const updated = await db
    .update(tables.products)
    .set({
      stockQuantity: sql`${tables.products.stockQuantity} + ${deltaMilli}`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(tables.products.id, body.productId),
        // The guard. If this is false the row is not updated at all.
        sql`${tables.products.stockQuantity} + ${deltaMilli} >= 0`
      )
    )
    .returning({ stockQuantity: tables.products.stockQuantity });

  // No row returned means the guard rejected it: either the stock was
  // genuinely insufficient, or another writer took it in between.
  if (!updated || updated.length === 0) {
    throw createError({
      statusCode: 409,
      message: `Insufficient stock for "${product.id}". Another stock movement may have been recorded first — reload and try again.`,
    });
  }

  const newStock = updated[0].stockQuantity;
  const currentStock = newStock - quantity;

  const id = generateId('mov');

  // The ledger row and the balance move together in one batch, so they cannot
  // disagree if the process dies between them.
  await db.batch([
    db.insert(tables.stockMovements).values({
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
    }),
  ]);

  return { id, newStock };
});
