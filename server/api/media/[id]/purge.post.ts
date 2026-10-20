import { eq } from 'drizzle-orm';

/**
 * POST /api/media/:id/purge
 *
 * Irreversible. Removes the database row for good.
 *
 * Guarded on purpose:
 *   - Body must include `confirm` exactly matching the parent product name.
 *     A stray click cannot destroy a photo; the user has to type the product.
 *   - The R2 object is NOT touched here. R2 has no delete-on-demand wired into
 *     Stockflow yet, so this endpoint reports `r2Purged: false` and leaves the
 *     object in place. Once R2 lifecycle rules are configured, deleting the row
 *     is sufficient for the object to be reclaimed.
 *
 * Returns { ok, r2Purged } so the client never claims a file was erased when it
 * only removed the reference to it.
 */
export default defineEventHandler(async (event) => {
  const db = useDB();
  const id = getRouterParam(event, 'id');
  const body = await readBody(event);

  if (!id) {
    throw createError({ statusCode: 400, message: 'ID is required' });
  }

  const existing = await db.query.productMedia.findFirst({
    where: eq(tables.productMedia.id, id),
    with: { product: { columns: { name: true } } },
  });

  if (!existing) {
    throw createError({ statusCode: 404, message: 'Media not found' });
  }

  const productName = existing.product?.name ?? '';

  if (!body?.confirm || String(body.confirm).trim() !== productName.trim()) {
    throw createError({
      statusCode: 400,
      message: `Type the product name "${productName}" to confirm permanent deletion`,
    });
  }

  await db.delete(tables.productMedia).where(eq(tables.productMedia.id, id));

  // The R2 object still exists until R2 lifecycle rules are configured.
  return { ok: true, id, r2Purged: false };
});