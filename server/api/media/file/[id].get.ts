import { and, eq, isNull } from 'drizzle-orm';

/**
 * GET /api/media/file/:id
 *
 * Streams the bytes behind a media row.
 *
 * ⚠️ THIS IS THE CONTRACT WITH THE STOREFRONT. The storefront only ever requests
 * `/api/media/file/<id>`. Today those bytes come from D1; when this moves to
 * Cloudflare R2, only the body of this handler changes and the storefront needs
 * no edits at all. Keep the response shape identical either way.
 *
 * Public by design: media marked `visibility = 'private'` (internal reference
 * photos — labels, fabric weave, zip types) is **never** served here. That is the
 * safety boundary the client chose, enforced at the only route that exposes bytes.
 *
 * Soft-deleted (trashed) media also returns 404: Trash is a staff view, not a
 * public one. The bytes are still in the database so Restore stays lossless.
 */
export default defineEventHandler(async (event) => {
  const db = useDB();
  const id = getRouterParam(event, 'id');

  if (!id) {
    throw createError({ statusCode: 400, message: 'ID is required' });
  }

  const row = await db
    .select({
      contentType: tables.productMedia.contentType,
      visibility: tables.productMedia.visibility,
      deletedAt: tables.productMedia.deletedAt,
      r2Key: tables.productMedia.r2Key,
      sizeBytes: tables.productMedia.sizeBytes,
      data: tables.mediaBlobs.data,
    })
    .from(tables.productMedia)
    .leftJoin(tables.mediaBlobs, eq(tables.mediaBlobs.mediaId, tables.productMedia.id))
    .where(
      and(eq(tables.productMedia.id, id), isNull(tables.productMedia.deletedAt))
    );

  const media = row[0];

  if (!media) {
    throw createError({ statusCode: 404, message: 'Media not found' });
  }

  // Internal photos must never leave Stockflow, even with a direct link.
  if (media.visibility === 'private') {
    throw createError({ statusCode: 404, message: 'Media not found' });
  }

  if (!media.data) {
    // Metadata exists but no stored bytes — either a pasted URL, or an upload
    // that never completed. Fall back to the external URL when there is one.
    const external = await db.query.productMedia.findFirst({
      where: eq(tables.productMedia.id, id),
      columns: { url: true },
    });

    if (external?.url && /^https?:\/\//i.test(external.url)) {
      return sendRedirect(external.url, 302);
    }

    throw createError({ statusCode: 404, message: 'No stored file for this media' });
  }

  const filename = media.r2Key.split('/').pop() ?? 'file';

  setHeader(event, 'content-type', media.contentType ?? 'application/octet-stream');
  setHeader(event, 'content-length', String(media.data.length));
  // Content is immutable for a given media id, so it can be cached hard.
  setHeader(event, 'cache-control', 'public, max-age=31536000, immutable');
  setHeader(
    event,
    'content-disposition',
    `inline; filename="${filename.replace(/"/g, '')}"`
  );

  return media.data;
});
