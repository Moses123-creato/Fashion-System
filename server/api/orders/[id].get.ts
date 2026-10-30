import { eq } from 'drizzle-orm';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const session = await getUserSession(event);
  const isAdmin = session.user?.role === 'admin';
  const id = getRouterParam(event, 'id');

  if (!id) {
    throw createError({ statusCode: 400, message: 'Order ID is required' });
  }

  const order = await db.query.orders.findFirst({
    where: eq(tables.orders.id, id),
    with: {
      customer: true,
      deliveryAddress: true,
      items: true,
      payments: true,
      returns: { with: { items: true } },
    },
  });

  if (!order) {
    throw createError({ statusCode: 404, message: 'Order not found' });
  }

  const customer = order.customer
    ? isAdmin
      ? order.customer
      : { id: order.customer.id, name: order.customer.name }
    : null;

  const payments = order.payments.map((payment) =>
    isAdmin
      ? payment
      : {
          id: payment.id,
          provider: payment.provider,
          amount: payment.amount,
          currency: payment.currency,
          status: payment.status,
          channel: payment.channel,
          paidAt: payment.paidAt,
        }
  );

  return {
    ...order,
    customer,
    deliveryAddress: isAdmin ? order.deliveryAddress : null,
    deliveryAddressJson: isAdmin ? order.deliveryAddressJson : null,
    payments,
    fulfilment: order.deliveryAddressId ? 'delivery' : 'pickup',
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
  };
});
