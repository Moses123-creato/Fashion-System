import { asc, eq } from 'drizzle-orm';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const session = await getUserSession(event);

  if (session.user?.role !== 'admin') {
    throw createError({
      statusCode: 403,
      message: 'Only the owner can view customer addresses',
    });
  }

  const id = getRouterParam(event, 'id');
  if (!id) {
    throw createError({ statusCode: 400, message: 'Customer ID is required' });
  }

  const addresses = await db.query.addresses.findMany({
    where: eq(tables.addresses.customerId, id),
    orderBy: [asc(tables.addresses.createdAt)],
  });

  return { addresses };
});
