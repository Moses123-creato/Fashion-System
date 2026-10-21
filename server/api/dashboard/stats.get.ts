import { eq, sql, lte, desc } from 'drizzle-orm';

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

  const lowStockProducts = await db
    .select()
    .from(tables.products)
    .where(
      sql`${tables.products.stockQuantity} <= ${tables.products.stockMin} AND ${tables.products.isActive} = 1`
    )
    .limit(5);
  const lowStockCount = lowStockProducts.length;

  // Valuation is split by product type (spec 005, decision #8). The client does
  // not want raw materials and sellable garments summed together, so they are
  // reported separately and `totalStockValue` is kept as their sum so existing
  // consumers of this endpoint keep working.
  const stockValueByType = await db
    .select({
      productType: tables.products.productType,
      // ⚠️ Raw SQL bypasses the unit types. kobo × milli-units, so divide by
      // 100 × 1000 to get naira.
      total: sql<number>`COALESCE(SUM(${tables.products.costPrice} * ${tables.products.stockQuantity}) / 100000.0, 0)`,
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
