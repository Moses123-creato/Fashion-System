import { createOrder, StockError } from '~~/server/utils/sales';

const CREATABLE_STATUSES = new Set(['draft', 'confirmed', 'paid', 'fulfilled']);

export default defineEventHandler(async (event) => {
  const db = useDB();
  const body = await readBody(event);

  const status = body?.status ? String(body.status) : undefined;
  if (status && !CREATABLE_STATUSES.has(status)) {
    throw createError({
      statusCode: 400,
      message: `Orders cannot be created with status "${status}"`,
    });
  }

  try {
    const result = await createOrder(db, {
      orderNumber: body?.orderNumber,
      externalId: body?.externalId,
      customerId: body?.customerId,
      customer: body?.customer,
      address: body?.address,
      items: body?.items,
      status: status as any,
      channel: body?.channel ?? 'manual',
      notes: body?.notes,
      discount: body?.discount,
      delivery: body?.delivery,
      payment: body?.payment,
      sessionId: body?.sessionId,
      currency: body?.currency,
    });

    setResponseStatus(event, result.created ? 201 : 200);

    return {
      ok: true,
      created: result.created,
      orderNumber: result.order.orderNumber,
      orderId: result.order.id,
      status: result.order.status,
      totals: {
        subtotal: result.order.subtotal,
        discount: result.order.discount,
        delivery: result.order.delivery,
        total: result.order.total,
      },
    };
  } catch (error) {
    if (error instanceof StockError) {
      throw createError({
        statusCode: 409,
        message: 'Insufficient stock',
        data: { unavailable: error.details },
      });
    }
    throw error;
  }
});
