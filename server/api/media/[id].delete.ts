import { eq } from 'drizzle-orm';

/**
 * DELETE /api/media/:id
 *
 * ALWAYS soft. The R2 object is never touched here — it stays intact so the
 * item can be restored from Trash. Actual object purging is a separate,
 * deliberate step (see purge.post.ts) rather than something a stray click can
 * trigger.
 *
 * Returns the row so the client can show "Deleted 2 days ago" in Trash.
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

  if (existing.deletedAt) {
    // Already in Trash. Deleting twice must not move the original delete date,
    // otherwise the retention window restarts on every repeated click.
    return existing;
  }

  const [row] = await db
    .update(tables.productMedia)
    .set({ deletedAt: new Date() })
    .where(eq(tables.productMedia.id, id))
    .returning();

  return row;
});