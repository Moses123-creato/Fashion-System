import { createError } from 'h3';

/**
 * POST /api/public/orders — website checkout (roadmap phase B9).
 *
 * The storefront's Next.js **server** posts here after the customer submits
 * checkout. The browser never talks to this endpoint, because the API key must
 * not exist in client JavaScript.
 *
 * Pipeline:
 *   1. `X-Stockflow-Key` is verified by `server/middleware/auth.ts` before this
 *      handler can run — an unkeyed POST never reaches this file.
 *   2. `normalizeStorefrontOrder` validates and translates the snake_case
 *      payload, and refuses any attempt to self-declare a settled payment.
 *   3. `createStorefrontOrder` resolves SKUs and writes through `createOrder`,
 *      the same writer the staff form uses.
 *
 * Stock is **not** touched here. The order is unpaid (`payment_status: pending`),
 * so the deduction belongs to the payment confirmation in B11 — the sync spec's
 * flow is "mark paid, then write movements". `postOrderStock` is idempotent on
 * the order number, so a webhook retry cannot deduct twice.
 *
 * The response carries no customer PII: a caller that guessed an order id still
 * learns nothing it did not already send.
 */
export default defineEventHandler(async (event) => {
  const db = useDB();

  let body: unknown;

  try {
    body = await readBody(event);
  } catch {
    throw createError({ statusCode: 400, message: 'Body must be valid JSON' });
  }

  const order = normalizeStorefrontOrder(body);
  const result = await createStorefrontOrder(db, order);

  setResponseStatus(event, result.created ? 201 : 200);

  return {
    ok: true,
    created: result.created,
    orderNumber: result.order.orderNumber,
    status: result.order.status,
    total: result.order.total,
    currency: result.order.currency,
    amountMismatch: result.order.amountMismatch,
  };
});
