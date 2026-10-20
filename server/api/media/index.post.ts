import { and, eq, isNull, max } from 'drizzle-orm';

/**
 * POST /api/media
 *
 * Registers one photo or video against a product.
 *
 * Soft deletes never block re-upload: `r2Key` is derived from a fresh media id,
 * so a "replace" always produces a NEW R2 object. The previous object stays
 * intact and restorable — R2 has no versioning, so overwriting a key would
 * destroy the previous file irrecoverably.
 *
 * Validation follows the codebase convention (readBody + createError, no zod).
 */
export default defineEventHandler(async (event) => {
  const db = useDB();
  const body = await readBody(event);

  if (!body || typeof body !== 'object') {
    throw createError({ statusCode: 400, message: 'Invalid payload' });
  }

  if (!body.productId || typeof body.productId !== 'string') {
    throw createError({ statusCode: 400, message: 'productId is required' });
  }

  const url =
    typeof body.url === 'string' && body.url.trim() ? body.url.trim() : null;
  const r2Key =
    typeof body.r2Key === 'string' && body.r2Key.trim()
      ? body.r2Key.trim()
      : null;

  if (!url && !r2Key) {
    throw createError({ statusCode: 400, message: 'Provide a url or an r2Key' });
  }

  if (url && !/^https?:\/\//i.test(url)) {
    throw createError({
      statusCode: 400,
      message: 'url must start with http:// or https://',
    });
  }

  const kind = body.kind === 'video' ? 'video' : 'image';
  const visibility = body.visibility === 'private' ? 'private' : 'public';
  const status =
    body.status === 'pending'
      ? 'pending'
      : body.status === 'failed'
        ? 'failed'
        : 'ready';

  const product = await db.query.products.findFirst({
    where: eq(tables.products.id, body.productId),
    columns: { id: true, sku: true },
  });

  if (!product) {
    throw createError({ statusCode: 404, message: 'Product not found' });
  }

  // The same photo may be uploaded again after a soft delete, so r2Key is
  // unique across ALL rows, including trashed ones.
  let finalR2Key = r2Key ?? '';

  if (r2Key) {
    const clash = await db.query.productMedia.findFirst({
      where: eq(tables.productMedia.r2Key, r2Key),
      columns: { id: true },
    });
    if (clash) {
      throw createError({
        statusCode: 409,
        message: 'That file already exists in your library',
      });
    }
  } else {
    finalR2Key = `${product.sku}/${generateId('med')}.${
      kind === 'video' ? 'mp4' : 'jpg'
    }`;
  }

  // Append to the end unless an explicit position was given.
  let position = Number.isInteger(body.position) ? body.position : null;
  if (position === null) {
    const [{ next }] = await db
      .select({ next: max(tables.productMedia.position) })
      .from(tables.productMedia)
      .where(
        and(
          eq(tables.productMedia.productId, body.productId),
          isNull(tables.productMedia.deletedAt)
        )
      );
    position = (next ?? -1) + 1;
  }

  const [row] = await db
    .insert(tables.productMedia)
    .values({
      id: generateId('med'),
      productId: body.productId,
      sku: product.sku,
      kind,
      visibility,
      r2Key: finalR2Key,
      url,
      contentType: typeof body.contentType === 'string' ? body.contentType : null,
      sizeBytes: Number.isFinite(body.sizeBytes) ? body.sizeBytes : null,
      position,
      status,
    })
    .returning();

  return row;
});