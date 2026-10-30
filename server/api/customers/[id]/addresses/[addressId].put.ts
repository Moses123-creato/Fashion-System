import { and, eq, sql } from 'drizzle-orm';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const session = await getUserSession(event);

  if (session.user?.role !== 'admin') {
    throw createError({
      statusCode: 403,
      message: 'Only the owner can edit customer addresses',
    });
  }

  const customerId = getRouterParam(event, 'id');
  const addressId = getRouterParam(event, 'addressId');
  const body = await readBody(event);

  if (!customerId || !addressId) {
    throw createError({ statusCode: 400, message: 'Customer and address IDs are required' });
  }

  const address = await db.query.addresses.findFirst({
    where: and(
      eq(tables.addresses.id, addressId),
      eq(tables.addresses.customerId, customerId)
    ),
  });

  if (!address) {
    throw createError({ statusCode: 404, message: 'Address not found' });
  }

  const patch: Record<string, unknown> = { updatedAt: new Date() };

  for (const field of ['line1', 'city', 'state'] as const) {
    if (body?.[field] !== undefined) {
      const value = String(body[field] ?? '').trim();
      if (!value) {
        throw createError({ statusCode: 400, message: `${field} cannot be empty` });
      }
      patch[field] = value;
    }
  }

  if (body?.line2 !== undefined) {
    patch.line2 = body.line2 ? String(body.line2).trim() : null;
  }
  if (body?.postcode !== undefined) {
    patch.postcode = body.postcode ? String(body.postcode).trim() : null;
  }
  if (body?.country !== undefined) {
    patch.country = body.country ? String(body.country).trim() : 'NG';
  }

  if (body?.isDefault === true) {
    patch.isDefault = true;
    await db.batch([
      db
        .update(tables.addresses)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(
          and(
            eq(tables.addresses.customerId, customerId),
            eq(tables.addresses.isDefault, true),
            sql`${tables.addresses.id} <> ${addressId}`
          )
        ),
      db
        .update(tables.addresses)
        .set(patch)
        .where(eq(tables.addresses.id, addressId)),
    ]);
  } else {
    if (body?.isDefault === false) patch.isDefault = false;
    await db
      .update(tables.addresses)
      .set(patch)
      .where(eq(tables.addresses.id, addressId));
  }

  return { ok: true, id: addressId };
});
