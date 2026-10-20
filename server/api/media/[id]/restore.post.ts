import { eq } from 'drizzle-orm';

/**
 * POST /api/media/:id/restore
 *
 * Brings a soft-deleted item back out of Trash.
 *
 * This is the guarantee that makes deletion safe: nothing is ever lost by
 * clicking Delete, because the R2 object was never removed and the row was only
 * flagged. Restoring just clears the flag.
 */
export default defineEventHandler(async (event) => {
  const db = useDB();
  const id = getRouterParam(event, 'id');

  if (!id) {
    throw createError({ statusCode: 400, message: 'ID is required' });
  }

  const existing = await db.query.productMedia.findFirst({
    where: eq(tables.productMedia.id, id),
  });

  if (!existing) {
    throw createError({ statusCode: 404, message: 'Media not found' });
  }

  if (!existing.deletedAt) {
    throw createError({
      statusCode: 409,
      message: 'This item is not in Trash',
    });
  }

  const [row] = await db
    .update(tables.productMedia)
    .set({ deletedAt: null })
    .where(eq(tables.productMedia.id, id))
    .returning();

  return row;
});