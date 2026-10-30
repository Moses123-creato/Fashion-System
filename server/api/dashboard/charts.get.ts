import { sql, eq, and, desc, gte } from 'drizzle-orm';
import {
  effectiveStockMilli,
  effectiveStockMinMilli,
  effectiveStockValueMinor,
} from '~~/server/utils/stock';

export default defineEventHandler(async (event) => {
  const db = useDB();

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  // Review period (spec 005 §7). Drives the "what was used" figures, which are a
  // flow over time, unlike the valuation cards which are a snapshot.
  const requestedPeriod = String(getQuery(event).period ?? 'month');
  const period = ['month', '30d', '90d', '12m'].includes(requestedPeriod)
    ? requestedPeriod
    : 'month';
  const periodStart = new Date();
  if (period === '30d') {
    periodStart.setDate(periodStart.getDate() - 30);
  } else if (period === '90d') {
    periodStart.setMonth(periodStart.getMonth() - 3);
  } else if (period === '12m') {
    periodStart.setMonth(periodStart.getMonth() - 12);
  } else {
    periodStart.setDate(1); // start of this calendar month
  }
  // createdAt is an integer column in `timestamp` mode, so Drizzle expects a Date
  // and converts to unix seconds itself. Passing seconds here would break.

  const movementsByDay = await db
    .select({
      date: sql<string>`date(${tables.stockMovements.createdAt}, 'unixepoch')`,
      type: tables.stockMovements.type,
      // ⚠️ Raw SQL bypasses the unit types. quantity is stored in MILLI-UNITS, so
      // divide by 1000 to get whole units.
      totalQuantity: sql<number>`SUM(ABS(${tables.stockMovements.quantity})) / 1000.0`,
    })
    .from(tables.stockMovements)
    .where(gte(tables.stockMovements.createdAt, thirtyDaysAgo))
    .groupBy(
      sql`date(${tables.stockMovements.createdAt}, 'unixepoch')`,
      tables.stockMovements.type
    )
    .orderBy(sql`date(${tables.stockMovements.createdAt}, 'unixepoch')`);

  const movementsChartData = processMovementsByDay(movementsByDay);

  const productsByCategory = await db
    .select({
      categoryId: tables.products.categoryId,
      categoryName: tables.categories.name,
      categoryColor: tables.categories.color,
      count: sql<number>`count(*)`,
    })
    .from(tables.products)
    .leftJoin(
      tables.categories,
      eq(tables.products.categoryId, tables.categories.id)
    )
    .where(eq(tables.products.isActive, true))
    .groupBy(
      tables.products.categoryId,
      tables.categories.name,
      tables.categories.color
    );

  // What raw materials were CONSUMED in the review period. A stock-out of a raw
  // material means it was used while sewing (spec 005, decision #5). Quantity is
  // stored negative for 'out', so ABS is applied.
  const materialUsage = await db
    .select({
      productId: tables.stockMovements.productId,
      name: tables.products.name,
      unit: tables.products.unit,
      // ⚠️ Raw SQL bypasses the unit types. Divide milli-units by 1000.
      quantity: sql<number>`SUM(ABS(${tables.stockMovements.quantity})) / 1000.0`,
      // ⚠️ Raw SQL bypasses the unit types. milli-units × kobo, so divide by
      // 1000 × 100 to get naira.
      value: sql<number>`SUM(ABS(${tables.stockMovements.quantity}) * COALESCE(${tables.stockMovements.unitCost}, 0)) / 100000.0`,
    })
    .from(tables.stockMovements)
    .innerJoin(tables.products, eq(tables.stockMovements.productId, tables.products.id))
    .where(
      and(
        eq(tables.stockMovements.type, 'out'),
        gte(tables.stockMovements.createdAt, periodStart),
        eq(tables.products.productType, 'raw_material')
      )
    )
    .groupBy(tables.stockMovements.productId, tables.products.name, tables.products.unit)
    .orderBy(desc(sql`SUM(ABS(${tables.stockMovements.quantity}))`));

  // Same period, finished goods only. This is the value of goods sold. It is kept
  // separate so material consumption can never pollute the sales figure.
  const periodSales = await db
    .select({
      // ⚠️ Raw SQL bypasses the unit types. Divide milli-units by 1000.
      quantity: sql<number>`SUM(ABS(${tables.stockMovements.quantity})) / 1000.0`,
      // ⚠️ Raw SQL bypasses the unit types. milli-units × kobo, so divide by
      // 1000 × 100 to get naira.
      value: sql<number>`SUM(ABS(${tables.stockMovements.quantity}) * COALESCE(${tables.stockMovements.unitCost}, 0)) / 100000.0`,
    })
    .from(tables.stockMovements)
    .innerJoin(tables.products, eq(tables.stockMovements.productId, tables.products.id))
    .where(
      and(
        eq(tables.stockMovements.type, 'out'),
        gte(tables.stockMovements.createdAt, periodStart),
        eq(tables.products.productType, 'finished_good')
      )
    );

  const topProductsByValue = await db
    .select({
      id: tables.products.id,
      name: tables.products.name,
      // ⚠️ Raw SQL bypasses the unit types. kobo × milli-units, so divide by
      // 100 × 1000 to get naira.
      stockValue: sql<number>`(${effectiveStockValueMinor}) / 100000.0`,
    })
    .from(tables.products)
    .where(eq(tables.products.isActive, true))
    .orderBy(desc(effectiveStockValueMinor))
    .limit(10);

  const stockLevelsResult = await db
    .select({
      stockStatus: sql<string>`
        CASE 
          WHEN ${effectiveStockMilli} = 0 THEN 'out_of_stock'
          WHEN ${effectiveStockMilli} <= ${effectiveStockMinMilli} THEN 'low_stock'
          WHEN ${tables.products.stockMax} IS NOT NULL AND ${effectiveStockMilli} >= ${tables.products.stockMax} THEN 'overstock'
          ELSE 'normal'
        END
      `,
      count: sql<number>`count(*)`,
    })
    .from(tables.products)
    .where(eq(tables.products.isActive, true)).groupBy(sql`
      CASE 
        WHEN ${effectiveStockMilli} = 0 THEN 'out_of_stock'
        WHEN ${effectiveStockMilli} <= ${effectiveStockMinMilli} THEN 'low_stock'
        WHEN ${tables.products.stockMax} IS NOT NULL AND ${effectiveStockMilli} >= ${tables.products.stockMax} THEN 'overstock'
        ELSE 'normal'
      END
    `);

  // Sales are read from the order tables, never reconstructed from current
  // product prices, so historic revenue stays correct after a price change.
  const salesByDay = await db
    .select({
      date: sql<string>`date(${tables.orders.createdAt}, 'unixepoch')`,
      // ⚠️ Raw SQL bypasses the money type. total is kobo -> naira.
      revenue: sql<number>`SUM(${tables.orders.total}) / 100.0`,
      orders: sql<number>`count(*)`,
    })
    .from(tables.orders)
    .where(
      and(
        sql`${tables.orders.status} IN ('paid','fulfilled','closed')`,
        gte(tables.orders.createdAt, thirtyDaysAgo)
      )
    )
    .groupBy(sql`date(${tables.orders.createdAt}, 'unixepoch')`)
    .orderBy(sql`date(${tables.orders.createdAt}, 'unixepoch')`);

  const salesChart = processSalesByDay(salesByDay);

  const topSellingProducts = await db
    .select({
      productName: tables.orderItems.productName,
      // ⚠️ Raw SQL: quantity is milli-units, line_total is kobo.
      quantity: sql<number>`SUM(${tables.orderItems.quantity}) / 1000.0`,
      revenue: sql<number>`SUM(${tables.orderItems.lineTotal}) / 100.0`,
    })
    .from(tables.orderItems)
    .innerJoin(tables.orders, eq(tables.orderItems.orderId, tables.orders.id))
    .where(
      and(
        sql`${tables.orders.status} IN ('paid','fulfilled','closed')`,
        gte(tables.orders.createdAt, periodStart)
      )
    )
    .groupBy(tables.orderItems.productName)
    .orderBy(desc(sql`SUM(${tables.orderItems.lineTotal})`))
    .limit(8);

  const marginRow = await db
    .select({
      // ⚠️ Raw SQL: line_total and cost_price * quantity are kobo.
      revenue: sql<number>`SUM(${tables.orderItems.lineTotal}) / 100.0`,
      cost: sql<number>`SUM(COALESCE(${tables.orderItems.costPrice}, 0) * ${tables.orderItems.quantity}) / 100.0`,
    })
    .from(tables.orderItems)
    .innerJoin(tables.orders, eq(tables.orderItems.orderId, tables.orders.id))
    .where(
      and(
        sql`${tables.orders.status} IN ('paid','fulfilled','closed')`,
        gte(tables.orders.createdAt, periodStart)
      )
    );

  const marginRevenue = Number(marginRow[0]?.revenue ?? 0);
  const marginCost = Number(marginRow[0]?.cost ?? 0);
  const salesMargin = {
    revenue: Math.round(marginRevenue * 100) / 100,
    cost: Math.round(marginCost * 100) / 100,
    profit: Math.round((marginRevenue - marginCost) * 100) / 100,
    percent:
      marginRevenue > 0
        ? Math.round(((marginRevenue - marginCost) / marginRevenue) * 1000) / 10
        : 0,
  };

  const orderStatusSplit = await db
    .select({
      status: tables.orders.status,
      count: sql<number>`count(*)`,
    })
    .from(tables.orders)
    .groupBy(tables.orders.status);

  const movementsByType = await db
    .select({
      type: tables.stockMovements.type,
      count: sql<number>`count(*)`,
      // ⚠️ Raw SQL bypasses the unit types. quantity is stored in MILLI-UNITS, so
      // divide by 1000 to get whole units.
      totalQuantity: sql<number>`SUM(ABS(${tables.stockMovements.quantity})) / 1000.0`,
    })
    .from(tables.stockMovements)
    .where(gte(tables.stockMovements.createdAt, thirtyDaysAgo))
    .groupBy(tables.stockMovements.type);

  return {
    movementsChart: movementsChartData,
    salesChart,
    salesMargin,
    topSellingProducts,
    orderStatusSplit,
    productsByCategory,
    materialUsage,
    period: {
      key: period,
      label:
        period === 'month'
          ? 'This month'
          : period === '30d'
            ? 'Last 30 days'
            : period === '90d'
              ? 'Last 3 months'
              : 'Last 12 months',
      start: periodStart.toISOString().slice(0, 10),
    },
    periodUsage: {
      materialQuantity: materialUsage.reduce((sum, m) => sum + m.quantity, 0),
      materialValue: Math.round(materialUsage.reduce((sum, m) => sum + m.value, 0)),
      soldQuantity: periodSales[0]?.quantity ?? 0,
      soldValue: Math.round(periodSales[0]?.value ?? 0),
    },
    topProductsByValue,
    stockLevels: stockLevelsResult,
    movementsByType,
  };
});

function processMovementsByDay(
  movements: { date: string; type: string; totalQuantity: number }[]
) {
  const dateMap = new Map<string, { in: number; out: number }>();

  const dates: string[] = [];
  for (let i = 13; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split('T')[0];
    dates.push(dateStr);
    dateMap.set(dateStr, { in: 0, out: 0 });
  }

  for (const m of movements) {
    if (dateMap.has(m.date)) {
      const existing = dateMap.get(m.date)!;
      if (m.type === 'in') {
        existing.in = m.totalQuantity;
      } else if (m.type === 'out') {
        existing.out = m.totalQuantity;
      }
    }
  }

  const labels = dates.map((d) => {
    const date = new Date(d);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  });
  const stockIn = dates.map((d) => dateMap.get(d)?.in || 0);
  const stockOut = dates.map((d) => dateMap.get(d)?.out || 0);

  return { labels, stockIn, stockOut };
}

function processSalesByDay(
  rows: { date: string; revenue: number; orders: number }[]
) {
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const labels: string[] = [];
  const revenue: number[] = [];
  const orders: number[] = [];

  for (let i = 13; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const key = date.toISOString().split('T')[0];
    const row = byDate.get(key);
    labels.push(
      date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    );
    revenue.push(Math.round((row?.revenue ?? 0) * 100) / 100);
    orders.push(Number(row?.orders ?? 0));
  }

  return { labels, revenue, orders };
}
