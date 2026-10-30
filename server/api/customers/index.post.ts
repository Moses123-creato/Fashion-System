import { resolveCustomer, resolveAddress } from '~~/server/utils/sales';

export default defineEventHandler(async (event) => {
  const db = useDB();
  const session = await getUserSession(event);

  if (!session?.user) {
    throw createError({
      statusCode: 401,
      message: 'Authentication required',
    });
  }

  const role = session.user.role;
  if (role !== 'admin' && role !== 'member') {
    throw createError({
      statusCode: 403,
      message: 'Access denied: cannot create customers',
    });
  }

  const body = await readBody(event);

  const name = body?.name ? String(body.name).trim() : '';
  if (!name) {
    throw createError({
      statusCode: 400,
      message: 'Customer name is required',
    });
  }

  const { customer, created } = await resolveCustomer(
    db,
    null,
    {
      name,
      email: body?.email,
      phone: body?.phone,
      notes: body?.notes,
      marketingOptIn: body?.marketingOptIn === true,
    },
    { requireContact: false }
  );

  let address = null;
  if (body?.address && (body.address.line1 || body.address.city)) {
    const addressResult = await resolveAddress(db, customer.id, {
      line1: body.address.line1,
      line2: body.address.line2,
      city: body.address.city,
      state: body.address.state,
      postcode: body.address.postcode,
      country: body.address.country,
    });
    address = addressResult.address;
  }

  setResponseStatus(event, created ? 201 : 200);

  const isAdmin = role === 'admin';
  const responseData: Record<string, unknown> = {
    id: customer.id,
    name: customer.name,
    orderCount: customer.orderCount,
    totalSpent: customer.totalSpent,
    firstOrderAt: customer.firstOrderAt?.toISOString?.() ?? null,
    lastOrderAt: customer.lastOrderAt?.toISOString?.() ?? null,
    segment: 'new',
  };

  if (isAdmin) {
    responseData.email = customer.email;
    responseData.phone = customer.phone;
    responseData.city = address?.city ?? null;
    responseData.address = address?.line1 ?? null;
    responseData.notes = customer.notes;
    responseData.marketingOptIn = customer.marketingOptIn;
  }

  return {
    ok: true,
    created,
    customer: responseData,
  };
});
