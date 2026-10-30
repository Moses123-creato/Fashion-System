import { desc } from 'drizzle-orm';

type Segment = 'new' | 'returning' | 'vip' | 'at_risk';

function segmentFor(customer: {
  orderCount: number;
  totalSpent: number;
  lastOrderAt: Date | null;
}): Segment {
  if (customer.orderCount >= 5 || customer.totalSpent >= 500_000) return 'vip';
  if (
    customer.lastOrderAt &&
    customer.lastOrderAt.getTime() < Date.now() - 90 * 24 * 60 * 60 * 1000
  ) {
    return 'at_risk';
  }
  if (customer.orderCount > 1) return 'returning';
  return 'new';
}

export default defineEventHandler(async (event) => {
  const db = useDB();
  const session = await getUserSession(event);
  const isAdmin = session.user?.role === 'admin';
  const query = getQuery(event);
  const search = String(query.search ?? '').trim().toLowerCase();
  const segment = String(query.segment ?? 'all');

  const customers = await db.query.customers.findMany({
    orderBy: [desc(tables.customers.lastOrderAt), desc(tables.customers.createdAt)],
    with: { addresses: true },
  });

  const mapped = customers.map((customer) => {
    const defaultAddress =
      customer.addresses.find((address) => address.isDefault) ??
      customer.addresses[0] ??
      null;

    const base: Record<string, unknown> = {
      id: customer.id,
      name: customer.name,
      orderCount: customer.orderCount,
      totalSpent: customer.totalSpent,
      firstOrderAt: customer.firstOrderAt?.toISOString() ?? null,
      lastOrderAt: customer.lastOrderAt?.toISOString() ?? null,
      segment: segmentFor(customer),
    };

    // ⛔ PII projection: for a member these keys are ABSENT, not null/blank.
    if (isAdmin) {
      base.email = customer.email;
      base.phone = customer.phone;
      base.city = defaultAddress?.city ?? null;
      base.address = defaultAddress?.line1 ?? null;
      base.notes = customer.notes;
      base.marketingOptIn = customer.marketingOptIn;
    }

    return base as {
      id: string;
      name: string;
      orderCount: number;
      totalSpent: number;
      firstOrderAt: string | null;
      lastOrderAt: string | null;
      segment: Segment;
      email?: string | null;
      phone?: string | null;
      city?: string | null;
      address?: string | null;
      notes?: string | null;
      marketingOptIn?: boolean;
    };
  });

  const filtered = mapped.filter((customer) => {
    if (segment !== 'all' && customer.segment !== segment) return false;
    if (!search) return true;

    const haystack = (
      isAdmin
        ? [customer.name, customer.email, customer.phone, customer.city]
        : [customer.name]
    )
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return haystack.includes(search);
  });

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const stats = {
    totalCustomers: mapped.length,
    newThisMonth: mapped.filter(
      (customer) =>
        customer.firstOrderAt && new Date(customer.firstOrderAt) >= monthStart
    ).length,
    repeatCustomers: mapped.filter((customer) => customer.orderCount > 1).length,
    atRisk: mapped.filter((customer) => customer.segment === 'at_risk').length,
  };

  return { stats, customers: filtered };
});
