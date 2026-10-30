import { eq } from 'drizzle-orm';
import { normalizeEmail, normalizePhone } from '~~/server/utils/sales';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const session = await getUserSession(event);

  if (session.user?.role !== 'admin') {
    throw createError({
      statusCode: 403,
      message: 'Only the owner can edit customer contact details',
    });
  }

  const id = getRouterParam(event, 'id');
  const body = await readBody(event);

  if (!id) {
    throw createError({ statusCode: 400, message: 'Customer ID is required' });
  }

  const existing = await db.query.customers.findFirst({
    where: eq(tables.customers.id, id),
  });

  if (!existing) {
    throw createError({ statusCode: 404, message: 'Customer not found' });
  }

  const patch: Record<string, unknown> = { updatedAt: new Date() };

  if (body?.name !== undefined) {
    const name = String(body.name ?? '').trim();
    if (!name) {
      throw createError({ statusCode: 400, message: 'Customer name cannot be empty' });
    }
    patch.name = name;
  }

  if (body?.email !== undefined) {
    const email = normalizeEmail(body.email);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      throw createError({ statusCode: 400, message: 'Enter a valid email address' });
    }
    patch.email = email;
  }

  if (body?.phone !== undefined) {
    patch.phone = normalizePhone(body.phone);
  }

  if (body?.notes !== undefined) {
    patch.notes = body.notes ? String(body.notes).trim() : null;
  }

  if (body?.marketingOptIn !== undefined) {
    patch.marketingOptIn = body.marketingOptIn === true;
  }

  try {
    await db.update(tables.customers).set(patch).where(eq(tables.customers.id, id));
  } catch (error: any) {
    if (String(error?.message ?? error).toLowerCase().includes('unique')) {
      throw createError({
        statusCode: 409,
        message: 'Another customer already uses that email address',
      });
    }
    throw error;
  }

  return { ok: true, id };
});
