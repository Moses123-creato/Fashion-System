import { eq } from 'drizzle-orm';

/**
 * PATCH /api/media/:id
 *
 * Body (all optional): { visibility?: 'public'|'private', position?: number }
 *
 * SAFETY RULE — no promote-to-public path exists by design.
 * A 'private' media row can NEVER be flipped to 'public'. Internal reference
 * photos (labels, fabric weave, zip types) must not reach customers, and if
 * staff can promote them, "internal" stops being a safe place to work.
 *
 * 'public' -> 'private' IS allowed. Demoting is always safe: it only ever hides
 * something more.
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
  });

  if (!existing) {
    throw createError({ statusCode: 404, message: 'Media not found' });
  }

  if (existing.deletedAt) {
    throw createError({
      statusCode: 409,
      message: 'Restore this item before editing it',
    });
  }

  const patch: Record<string, unknown> = {};

  if (body.visibility !== undefined) {
    const next = body.visibility === 'private' ? 'private' : 'public';

    if (existing.visibility === 'private' && next === 'public') {
      throw createError({
        statusCode: 403,
        message:
          'Internal photos cannot be made public. Delete it and upload a customer-facing version instead.',
      });
    }

    patch.visibility = next;
  }

  if (body.position !== undefined && Number.isInteger(body.position)) {
    if (body.position < 0) {
      throw createError({ statusCode: 400, message: 'position must be >= 0' });
    }
    patch.position = body.position;
  }

  if (Object.keys(patch).length === 0) {
    throw createError({ statusCode: 400, message: 'Nothing to update' });
  }

  const [row] = await db
    .update(tables.productMedia)
    .set(patch)
    .where(eq(tables.productMedia.id, id))
    .returning();

  return row;
});