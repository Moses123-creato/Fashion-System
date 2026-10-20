import { and, eq, isNull, max } from 'drizzle-orm';

/**
 * POST /api/media/upload  (multipart/form-data)
 *
 * Real drag-and-drop upload. Staff drop a file, it is stored, it appears.
 *
 * Fields
 *   productId   text   required
 *   visibility  text   'public' | 'private'  (default 'public')
 *   files       file[] one or more
 *
 * ⚠️ WHERE THE BYTES GO
 * Today they land in `media_blobs` (D1) so this works with zero Cloudflare setup.
 * The end state is Cloudflare R2. `product_media` keeps only metadata either way,
 * so moving the bytes later changes this file's internals and nothing else.
 *
 /**
 * ⚠️ Server-side backstop only.
 *
 * The real work happens in the browser: `useImageCompress` re-encodes every
 * photo to WebP at 1600px before upload, which turns a 6–17 MB phone photo into
 * 200 KB–1.5 MB. So in normal use this limit is never reached.
 *
 * This guard exists to reject an uncompressed direct POST (curl, a script, a
 * client that skips compression) rather than to police real uploads.
 *
 * ⚠️ D1 caps a single value near 2 MB in production, so a file that genuinely
 * exceeds this is one compression should have caught. Raise it past ~2 MB only
 * together with the move to Cloudflare R2.
 */
const MAX_BYTES = 10_000_000;

const IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
];

const VIDEO_TYPES = ['video/mp4', 'video/webm'];

const EXT_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

export default defineEventHandler(async (event) => {
  const db = useDB();

  const parts = await readMultipartFormData(event);
  if (!parts || parts.length === 0) {
    throw createError({ statusCode: 400, message: 'No form data received' });
  }

  const field = (name: string) =>
    parts.find((p) => p.name === name && !p.filename)?.data?.toString('utf8');

  const productId = field('productId');
  if (!productId) {
    throw createError({ statusCode: 400, message: 'productId is required' });
  }

  const visibility = field('visibility') === 'private' ? 'private' : 'public';

  const product = await db.query.products.findFirst({
    where: eq(tables.products.id, productId),
    columns: { id: true, sku: true },
  });

  if (!product) {
    throw createError({ statusCode: 404, message: 'Product not found' });
  }

  const files = parts.filter((p) => p.filename && p.data?.length);
  if (files.length === 0) {
    throw createError({ statusCode: 400, message: 'No file was received' });
  }

  const created: unknown[] = [];
  const errors: { file: string; reason: string }[] = [];

  // One shared position cursor so a multi-file drop keeps upload order.
  const [{ next }] = await db
    .select({ next: max(tables.productMedia.position) })
    .from(tables.productMedia)
    .where(
      and(
        eq(tables.productMedia.productId, productId),
        isNull(tables.productMedia.deletedAt)
      )
    );
  let position = (next ?? -1) + 1;

  for (const file of files) {
    const type = (file.type ?? '').toLowerCase();

    if (!IMAGE_TYPES.includes(type) && !VIDEO_TYPES.includes(type)) {
      errors.push({
        file: file.filename ?? 'file',
        reason: type ? `Unsupported format (${type})` : 'Unrecognised file type',
      });
      continue;
    }

    if (file.data.length > MAX_BYTES) {
      errors.push({
        file: file.filename ?? 'file',
        reason: `Too large — ${(file.data.length / 1_000_000).toFixed(1)} MB, limit is ${MAX_BYTES / 1_000_000} MB`,
      });
      continue;
    }

    const kind = IMAGE_TYPES.includes(type) ? 'image' : 'video';
    const ext = EXT_BY_TYPE[type] ?? 'bin';
    const mediaId = generateId('med');

    // Unique key per media id, so a later replace is a NEW file and never
    // overwrites this one. Soft-deleted media keeps its bytes for Restore.
    const r2Key = `${product.sku}/${mediaId}.${ext}`;

    // ⚠️ D1 does NOT support interactive transactions (`db.transaction()` fails
    // with "Failed query: begin"). `db.batch()` is D1's atomic mechanism: all
    // statements commit together or none do.
    await db.batch([
      db.insert(tables.productMedia).values({
        id: mediaId,
        productId,
        sku: product.sku,
        kind,
        visibility,
        r2Key,
        // Served through our own route so the storefront never needs to know
        // whether bytes live in D1 today or R2 tomorrow.
        url: `/api/media/file/${mediaId}`,
        contentType: type,
        sizeBytes: file.data.length,
        position,
        status: 'ready',
      }),
      db.insert(tables.mediaBlobs).values({
        mediaId,
        // ⚠️ Must be a Uint8Array, not a Node Buffer. `readMultipartFormData`
        // hands back a Buffer, and miniflare's RPC layer fails to serialise it
        // ("false == true" inside devalue) when crossing into workerd.
        data: new Uint8Array(file.data),
        sizeBytes: file.data.length,
      }),
    ]);

    position += 1;
    created.push({ id: mediaId, filename: file.filename, kind, visibility });
  }

  if (created.length === 0) {
    throw createError({
      statusCode: 400,
      message: errors[0]?.reason ?? 'No files could be saved',
      data: { errors },
    });
  }

  return { ok: true, created, errors };
});
