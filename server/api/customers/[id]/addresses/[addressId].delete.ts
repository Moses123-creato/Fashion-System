import { and, desc, eq } from 'drizzle-orm';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const session = await getUserSession(event);

  if (session.user?.role !== 'admin') {
    throw createError({
      statusCode: 403,
      message: 'Only the owner can delete customer addresses',
    });
  }

  const customerId = getRouterParam(event, 'id');
  const addressId = getRouterParam(event, 'addressId');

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

  await db.delete(tables.addresses).where(eq(tables.addresses.id, addressId));

  if (address.isDefault) {
    const fallback = await db.query.addresses.findFirst({
      where: eq(tables.addresses.customerId, customerId),
      orderBy: [desc(tables.addresses.createdAt)],
    });

    if (fallback) {
      await db
        .update(tables.addresses)
        .set({ isDefault: true, updatedAt: new Date() })
        .where(eq(tables.addresses.id, fallback.id));
    }
  }

  return { ok: true };
});
