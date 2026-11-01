import { and, eq } from 'drizzle-orm';
import {
  customerSpendUpdate,
  linesFromOrderItems,
  postOrderStock,
  restoreOrderStock,
  StockError,
  type OrderStatus,
} from '~~/server/utils/sales';

const ALLOWED: Record<OrderStatus, OrderStatus[]> = {
  draft: ['confirmed', 'paid', 'cancelled'],
  confirmed: ['paid', 'cancelled'],
  pending: ['confirmed', 'paid', 'cancelled'],
  // A website order whose SKU did not resolve. Staff fix it by hand and then
  // move it on. Only the lines that *did* resolve can post stock, so marking an
  // unmatched order paid never guesses at the missing product.
  unmatched: ['confirmed', 'paid', 'cancelled'],
  paid: ['fulfilled', 'cancelled'],
  payment_review: ['paid', 'cancelled'],
  fulfilled: ['closed', 'cancelled'],
  cancelled: [],
  refunded: [],
  closed: [],
};

export default defineEventHandler(async (event) => {
  const db = useDB();
  const id = getRouterParam(event, 'id');
  const body = await readBody(event);

  if (!id) {
    throw createError({ statusCode: 400, message: 'Order ID is required' });
  }

  const order = await db.query.orders.findFirst({
    where: eq(tables.orders.id, id),
    with: { items: true },
  });

  if (!order) {
    throw createError({ statusCode: 404, message: 'Order not found' });
  }

  const next = body?.status ? (String(body.status) as OrderStatus) : null;

  if (next && next !== order.status && !ALLOWED[order.status]?.includes(next)) {
    throw createError({
      statusCode: 400,
      message: `Cannot move an order from "${order.status}" to "${next}"`,
    });
  }

  const now = new Date();
  const lines = linesFromOrderItems(order.items);

  if (next === 'paid' && !['paid', 'fulfilled', 'closed'].includes(order.status)) {
    const paymentReference =
      String(body?.paymentReference ?? '').trim() || `manual_${order.id}`;

    const existingReference = await db.query.payments.findFirst({
      where: eq(tables.payments.reference, paymentReference),
    });

    if (existingReference && existingReference.orderId !== order.id) {
      throw createError({
        statusCode: 409,
        message: 'That payment reference is already attached to another order',
      });
    }

    const existingSucceeded = await db.query.payments.findFirst({
      where: eq(tables.payments.orderId, order.id),
    });

    const claim = await db
      .update(tables.orders)
      .set({ status: 'payment_review', updatedAt: now })
      .where(
        and(
          eq(tables.orders.id, order.id),
          eq(tables.orders.status, order.status)
        )
      )
      .returning({ id: tables.orders.id });

    if (!claim.length) {
      throw createError({
        statusCode: 409,
        message: 'The order changed while payment was being recorded. Reload and try again.',
      });
    }

    try {
      await postOrderStock(db, order.orderNumber, lines, 'Sale');
    } catch (error) {
      await db
        .update(tables.orders)
        .set({ status: order.status, updatedAt: new Date() })
        .where(
          and(
            eq(tables.orders.id, order.id),
            eq(tables.orders.status, 'payment_review')
          )
        );

      if (error instanceof StockError) {
        throw createError({
          statusCode: 409,
          message: 'Insufficient stock. The order was not marked paid.',
          data: { unavailable: error.details },
        });
      }
      throw error;
    }

    try {
      const statements: any[] = [
        db
          .update(tables.orders)
          .set({
            status: 'paid',
            paymentStatus: 'paid',
            paymentProvider: String(body?.paymentProvider ?? 'manual'),
            updatedAt: now,
          })
          .where(
            and(
              eq(tables.orders.id, order.id),
              eq(tables.orders.status, 'payment_review')
            )
          ),
      ];

      if (!existingSucceeded) {
        statements.push(
          db.insert(tables.payments).values({
            id: generateId('pay'),
            orderId: order.id,
            customerId: order.customerId,
            provider: String(body?.paymentProvider ?? 'manual'),
            reference: paymentReference,
            amount: order.total,
            currency: order.currency,
            status: 'succeeded',
            channel: body?.paymentChannel ? String(body.paymentChannel) : null,
            paidAt: now,
            createdAt: now,
          })
        );
      }

      if (order.customerId) {
        statements.push(customerSpendUpdate(db, order.customerId, order.total, true));
      }

      await db.batch(statements as [any, ...any[]]);
    } catch (error) {
      // The order did not move, so the stock must not stay deducted.
      await restoreOrderStock(db, order.orderNumber, lines, 'Order update failed — stock restored');
      await db
        .update(tables.orders)
        .set({ status: order.status, updatedAt: new Date() })
        .where(
          and(
            eq(tables.orders.id, order.id),
            eq(tables.orders.status, 'payment_review')
          )
        );

      if (
        String((error as any)?.message ?? error).includes(
          'UNIQUE constraint failed: payments.reference'
        )
      ) {
        throw createError({
          statusCode: 409,
          message: 'That payment reference is already attached to another order',
        });
      }
      throw error;
    }
  } else if (next === 'cancelled') {
    if (['paid', 'fulfilled', 'payment_review'].includes(order.status)) {
      await restoreOrderStock(db, order.orderNumber, lines, 'Order cancelled');
    }

    const statements: any[] = [
      db
        .update(tables.orders)
        .set({ status: 'cancelled', cancelledAt: now, updatedAt: now })
        .where(eq(tables.orders.id, order.id)),
    ];

    if (order.customerId && ['paid', 'fulfilled'].includes(order.status)) {
      statements.push(customerSpendUpdate(db, order.customerId, order.total, false));
    }

    await db.batch(statements as [any, ...any[]]);
  } else if (next === 'fulfilled') {
    await db
      .update(tables.orders)
      .set({ status: 'fulfilled', fulfilledAt: now, updatedAt: now })
      .where(eq(tables.orders.id, order.id));
  } else if (next === 'closed') {
    await db
      .update(tables.orders)
      .set({ status: 'closed', updatedAt: now })
      .where(eq(tables.orders.id, order.id));
  } else if (next === 'confirmed') {
    await db
      .update(tables.orders)
      .set({ status: 'confirmed', updatedAt: now })
      .where(eq(tables.orders.id, order.id));
  }

  if (body?.notes !== undefined) {
    await db
      .update(tables.orders)
      .set({ notes: body.notes ? String(body.notes) : null, updatedAt: now })
      .where(eq(tables.orders.id, order.id));
  }

  const updated = await db.query.orders.findFirst({
    where: eq(tables.orders.id, order.id),
  });

  return {
    ok: true,
    orderNumber: updated?.orderNumber ?? order.orderNumber,
    status: updated?.status ?? order.status,
    totals: {
      subtotal: updated?.subtotal ?? order.subtotal,
      discount: updated?.discount ?? order.discount,
      delivery: updated?.delivery ?? order.delivery,
      total: updated?.total ?? order.total,
    },
  };
});
