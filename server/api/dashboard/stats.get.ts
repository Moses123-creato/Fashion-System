import { eq, sql, desc, getTableColumns } from 'drizzle-orm';
import {
  effectiveStockMilli,
  effectiveStockMinMilli,
  effectiveStockValueMinor,
} from '~~/server/utils/stock';

export default defineEventHandler(async () => {
  const db = useDB();

  const totalProductsResult = await db
    .select({ count: sql<number>`count(*)` })
    .from(tables.products)
    .where(eq(tables.products.isActive, true));
  const totalProducts = totalProductsResult[0]?.count ?? 0;

  const totalSuppliersResult = await db
    .select({ count: sql<number>`count(*)` })
    .from(tables.suppliers)
    .where(eq(tables.suppliers.isActive, true));
  const totalSuppliers = totalSuppliersResult[0]?.count ?? 0;

  const salesRow = await db
    .select({
      totalOrders: sql<number>`count(*)`,
      // ⚠️ Raw SQL bypasses the money column type. kobo -> naira.
      totalRevenue: sql<number>`COALESCE(SUM(CASE WHEN ${tables.orders.status} IN ('paid','fulfilled','closed') THEN ${tables.orders.total} ELSE 0 END) / 100.0, 0)`,
      paidOrders: sql<number>`COALESCE(SUM(CASE WHEN ${tables.orders.status} IN ('paid','fulfilled','closed') THEN 1 ELSE 0 END), 0)`,
      awaitingFulfilment: sql<number>`COALESCE(SUM(CASE WHEN ${tables.orders.status} = 'paid' THEN 1 ELSE 0 END), 0)`,
    })
    .from(tables.orders);

  const sales = salesRow[0] ?? {
    totalOrders: 0,
    totalRevenue: 0,
    paidOrders: 0,
    awaitingFulfilment: 0,
  };

  const customerRow = await db
    .select({ totalCustomers: sql<number>`count(*)` })
    .from(tables.customers);

  const totalCustomers = customerRow[0]?.totalCustomers ?? 0;

  const recentOrders = await db.query.orders.findMany({
    limit: 5,
    orderBy: [desc(tables.orders.createdAt)],
    with: { customer: { columns: { name: true } } },
  });

  const lowStockRow = await db
    .select({ count: sql<number>`count(*)` })
    .from(tables.products)
    .where(
      sql`${effectiveStockMilli} <= ${effectiveStockMinMilli} AND ${tables.products.isActive} = 1`
    );
  const lowStockCount = lowStockRow[0]?.count ?? 0;

  const lowStockProducts = await db
    .select({
      ...getTableColumns(tables.products),
      stockQuantity: effectiveStockMilli,
      stockMin: effectiveStockMinMilli,
    })
    .from(tables.products)
    .where(
      sql`${effectiveStockMilli} <= ${effectiveStockMinMilli} AND ${tables.products.isActive} = 1`
    )
    .orderBy(effectiveStockMilli)
    .limit(5);

  // Valuation is split by product type (spec 005, decision #8). The client does
  // not want raw materials and sellable garments summed together, so they are
  // reported separately and `totalStockValue` is kept as their sum so existing
  // consumers of this endpoint keep working.
  const stockValueByType = await db
    .select({
      productType: tables.products.productType,
      // ⚠️ Raw SQL bypasses the unit types. kobo × milli-units, so divide by
      // 100 × 1000 to get naira.
      total: sql<number>`COALESCE(SUM(${effectiveStockValueMinor}) / 100000.0, 0)`,
    })
    .from(tables.products)
    .where(eq(tables.products.isActive, true))
    .groupBy(tables.products.productType);

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const finishedStockValue = round2(
    stockValueByType.find((r) => r.productType !== 'raw_material')?.total ?? 0
  );
  const rawMaterialStockValue = round2(
    stockValueByType.find((r) => r.productType === 'raw_material')?.total ?? 0
  );
  const totalStockValue = round2(finishedStockValue + rawMaterialStockValue);

  // Recent Stock Movements table (spec 004 §4). Category is needed for the chip
  // and movement type for the pill; the extra relation is additive and leaves the
  // existing Recent Activity list untouched.
  const recentMovements = await db.query.stockMovements.findMany({
    limit: 6,
    orderBy: [desc(tables.stockMovements.createdAt)],
    with: {
      product: { with: { category: true } },
    },
  });

  // Inventory Health score (spec 004 §3.5). This is the ONLY metric computable
  // from today's schema: how much of the catalogue is above its minimum level.
  //
  // The five sub-metrics in the design (sell-through, size coverage, stockout
  // risk, supplier reliability, coverage) all require sales history that does not
  // exist yet. They are returned as null so the UI renders honest placeholders
  // rather than invented percentages.
  const inventoryHealthScore =
    totalProducts === 0 ? null : Math.round(100 * (1 - lowStockCount / totalProducts));
  const inventoryHealthLabel =
    inventoryHealthScore === null
      ? 'No data yet'
      : inventoryHealthScore >= 80
        ? 'Good'
        : inventoryHealthScore >= 50
          ? 'Watch'
          : 'At risk';

  return {
    totalProducts,
    totalCustomers,
    totalOrders: Number(sales.totalOrders ?? 0),
    totalRevenue: Math.round(Number(sales.totalRevenue ?? 0) * 100) / 100,
    averageOrderValue:
      Number(sales.paidOrders ?? 0) > 0
        ? Math.round(
            (Number(sales.totalRevenue ?? 0) / Number(sales.paidOrders)) * 100
          ) / 100
        : 0,
    awaitingFulfilment: Number(sales.awaitingFulfilment ?? 0),
    recentOrders,
    inventoryHealthScore,
    inventoryHealthLabel,
    inventoryHealthMetrics: {
      stockCoverage: null,
      sellThroughRate: null,
      sizeRangeCoverage: null,
      stockoutRisk: null,
      supplierReliability: null,
    },
    totalSuppliers,
    lowStockCount,
    totalStockValue,
    finishedStockValue,
    rawMaterialStockValue,
    lowStockProducts,
    recentMovements,
  };
});
