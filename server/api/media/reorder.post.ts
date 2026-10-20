import { and, eq, isNull } from 'drizzle-orm';

/**
 * POST /api/media/reorder
 *
 * Body: { productId: string, orderedIds: string[] }
 *
 * `orderedIds[0]` becomes the primary image (position 0). Applied in one
 * transaction so a mid-way failure can't leave the gallery scrambled.
 *
 * Soft-deleted rows are excluded from the rewrite — restoring a trashed photo
 * must not be able to steal position 0 from a live one.
 */
export default defineEventHandler(async (event) => {
  const db = useDB();
  const body = await readBody(event);

  if (!body?.productId || !Array.isArray(body.orderedIds)) {
    throw createError({
      statusCode: 400,
      message: 'productId and orderedIds are required',
    });
  }

  const productId: string = body.productId;
  const orderedIds: string[] = body.orderedIds.filter(
    (v: unknown): v is string => typeof v === 'string'
  );

  if (orderedIds.length === 0) {
    throw createError({ statusCode: 400, message: 'orderedIds is empty' });
  }

  const live = await db.query.productMedia.findMany({
    where: and(
      eq(tables.productMedia.productId, productId),
      isNull(tables.productMedia.deletedAt)
    ),
    columns: { id: true },
  });

  const liveIds = new Set(live.map((r) => r.id));

  // Every submitted id must belong to this product and not be in Trash.
  if (orderedIds.some((id) => !liveIds.has(id))) {
    throw createError({
      statusCode: 400,
      message: 'orderedIds contains an unknown or deleted item',
    });
  }

  // ⚠️ D1 has no interactive transactions — use db.batch() for atomicity.
  await db.batch(
    orderedIds.map((id, i) =>
      db
        .update(tables.productMedia)
        .set({ position: i })
        .where(
          and(
            eq(tables.productMedia.id, id),
            isNull(tables.productMedia.deletedAt)
          )
        )
    )
  );

  const updated = await db.query.productMedia.findMany({
    where: and(
      eq(tables.productMedia.productId, productId),
      isNull(tables.productMedia.deletedAt)
    ),
    orderBy: [tables.productMedia.position],
  });

  return { ok: true, count: updated.length, media: updated };
});