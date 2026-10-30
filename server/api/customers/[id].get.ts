import { desc, eq } from 'drizzle-orm';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const session = await getUserSession(event);
  const isAdmin = session.user?.role === 'admin';
  const id = getRouterParam(event, 'id');

  if (!id) {
    throw createError({ statusCode: 400, message: 'Customer ID is required' });
  }

  const customer = await db.query.customers.findFirst({
    where: eq(tables.customers.id, id),
    with: { addresses: true },
  });

  if (!customer) {
    throw createError({ statusCode: 404, message: 'Customer not found' });
  }

  const orders = await db.query.orders.findMany({
    where: eq(tables.orders.customerId, id),
    orderBy: [desc(tables.orders.createdAt)],
    limit: 25,
    columns: {
      id: true,
      orderNumber: true,
      status: true,
      paymentStatus: true,
      total: true,
      createdAt: true,
    },
  });

  const base: Record<string, unknown> = {
    id: customer.id,
    name: customer.name,
    orderCount: customer.orderCount,
    totalSpent: customer.totalSpent,
    firstOrderAt: customer.firstOrderAt?.toISOString() ?? null,
    lastOrderAt: customer.lastOrderAt?.toISOString() ?? null,
    orders,
  };

  if (isAdmin) {
    base.email = customer.email;
    base.phone = customer.phone;
    base.notes = customer.notes;
    base.marketingOptIn = customer.marketingOptIn;
    base.addresses = customer.addresses;
  }

  return base;
});
