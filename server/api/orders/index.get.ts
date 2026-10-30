import { desc, sql } from 'drizzle-orm';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const query = getQuery(event);
  const status = String(query.status ?? 'all');
  const search = String(query.search ?? '').trim().toLowerCase();

  const statsRow = await db
    .select({
      totalOrders: sql<number>`count(*)`,
      // ⚠️ Raw SQL bypasses the money column type. total_minor is kobo, so
      // divide by 100 for the app-facing naira value.
      revenue: sql<number>`COALESCE(SUM(CASE WHEN ${tables.orders.status} IN ('paid','fulfilled','closed') THEN ${tables.orders.total} ELSE 0 END) / 100.0, 0)`,
      paidOrders: sql<number>`COALESCE(SUM(CASE WHEN ${tables.orders.status} IN ('paid','fulfilled','closed') THEN 1 ELSE 0 END), 0)`,
      awaitingFulfilment: sql<number>`COALESCE(SUM(CASE WHEN ${tables.orders.status} = 'paid' THEN 1 ELSE 0 END), 0)`,
    })
    .from(tables.orders);

  const stats = statsRow[0] ?? {
    totalOrders: 0,
    revenue: 0,
    paidOrders: 0,
    awaitingFulfilment: 0,
  };

  const orders = await db.query.orders.findMany({
    orderBy: [desc(tables.orders.createdAt)],
    limit: 250,
    with: {
      customer: { columns: { id: true, name: true } },
      items: { columns: { id: true, quantity: true } },
    },
  });

  const mapped = orders.map((order) => ({
    id: order.id,
    orderNumber: order.orderNumber,
    customerId: order.customerId,
    customerName: order.customer?.name ?? 'Guest',
    createdAt: order.createdAt?.toISOString() ?? null,
    itemCount: order.items.reduce((sum, item) => sum + (item.quantity ?? 0), 0),
    total: order.total,
    status: order.status,
    paymentStatus: order.paymentStatus,
    channel: order.channel,
  }));

  const filtered = mapped.filter((order) => {
    if (status !== 'all' && order.status !== status) return false;
    if (!search) return true;
    return (
      order.orderNumber.toLowerCase().includes(search) ||
      order.customerName.toLowerCase().includes(search)
    );
  });

  return {
    stats: {
      totalOrders: Number(stats.totalOrders ?? 0),
      revenue: Math.round(Number(stats.revenue ?? 0) * 100) / 100,
      averageOrderValue:
        Number(stats.paidOrders ?? 0) > 0
          ? Math.round((Number(stats.revenue ?? 0) / Number(stats.paidOrders)) * 100) / 100
          : 0,
      awaitingFulfilment: Number(stats.awaitingFulfilment ?? 0),
    },
    orders: filtered,
  };
});
