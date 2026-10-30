import { and, eq, sql } from 'drizzle-orm';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const session = await getUserSession(event);

  if (session.user?.role !== 'admin') {
    throw createError({
      statusCode: 403,
      message: 'Only the owner can add customer addresses',
    });
  }

  const customerId = getRouterParam(event, 'id');
  const body = await readBody(event);

  if (!customerId) {
    throw createError({ statusCode: 400, message: 'Customer ID is required' });
  }

  const customer = await db.query.customers.findFirst({
    where: eq(tables.customers.id, customerId),
    columns: { id: true },
  });

  if (!customer) {
    throw createError({ statusCode: 404, message: 'Customer not found' });
  }

  const line1 = String(body?.line1 ?? '').trim();
  const city = String(body?.city ?? '').trim();
  const state = String(body?.state ?? '').trim();

  if (!line1 || !city || !state) {
    throw createError({
      statusCode: 400,
      message: 'Address line 1, city and state are required',
    });
  }

  const id = generateId('addr');
  const isDefault = body?.isDefault === true;

  const insert = db.insert(tables.addresses).values({
    id,
    customerId,
    line1,
    line2: body?.line2 ? String(body.line2).trim() : null,
    city,
    state,
    postcode: body?.postcode ? String(body.postcode).trim() : null,
    country: body?.country ? String(body.country).trim() : 'NG',
    isDefault,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  if (isDefault) {
    await db.batch([
      insert,
      db
        .update(tables.addresses)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(
          and(
            eq(tables.addresses.customerId, customerId),
            eq(tables.addresses.isDefault, true),
            sql`${tables.addresses.id} <> ${id}`
          )
        ),
    ]);
  } else {
    await insert;
  }

  setResponseStatus(event, 201);
  return { ok: true, id };
});
