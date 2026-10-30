import { and, asc, eq, sql } from 'drizzle-orm';
import {
  effectiveStock,
  effectiveStockMilli,
  effectiveStockMin,
  effectiveStockMinMilli,
  effectiveStockValueMinor,
} from '~~/server/utils/stock';

/**
 * GET /api/inventory
 *
 * Live stock position per product, plus the headline counts the /inventory page
 * needs. Follows the Stitch "Inventory" screen.
 *
 * Query params
 *   status  optional — 'all' | 'low' | 'out' | 'healthy'
 *   type    optional — 'all' | 'FINISHED_GOOD' | 'RAW_MATERIAL'
 *   search  optional — product name or sku
 *
 * ⚠️ Reorder point is `products.stock_min`. `stock_max` is the upper bound and
 * is deliberately NOT used as the reorder trigger.
 */
export default defineEventHandler(async (event) => {
  const db = useDB();
  const q = getQuery(event);

  const status = String(q.status ?? 'all');
  const type = String(q.type ?? 'all');
  const search = q.search ? String(q.search).trim().toLowerCase() : '';

  const conditions = [eq(tables.products.isActive, true)];

  if (type !== 'all') {
    conditions.push(eq(tables.products.productType, type));
  }

  if (status === 'low') {
    conditions.push(
      sql`${effectiveStockMilli} > 0 AND ${effectiveStockMilli} <= ${effectiveStockMinMilli}`
    );
  } else if (status === 'out') {
    conditions.push(sql`${effectiveStockMilli} <= 0`);
  } else if (status === 'healthy') {
    conditions.push(sql`${effectiveStockMilli} > ${effectiveStockMinMilli}`);
  }

  const rows = await db
    .select({
      id: tables.products.id,
      sku: tables.products.sku,
      name: tables.products.name,
      unit: tables.products.unit,
      productType: tables.products.productType,
      stockQuantity: effectiveStock,
      stockMin: effectiveStockMin,
      stockValueMinor: effectiveStockValueMinor,
      stockMax: tables.products.stockMax,
      costPrice: tables.products.costPrice,
      sellingPrice: tables.products.sellingPrice,
      categoryName: tables.categories.name,
      supplierName: tables.suppliers.name,
    })
    .from(tables.products)
    .leftJoin(tables.categories, eq(tables.categories.id, tables.products.categoryId))
    .leftJoin(tables.suppliers, eq(tables.suppliers.id, tables.products.supplierId))
    .where(and(...conditions))
    .orderBy(asc(tables.products.name));

  const items = rows.map((r) => {
    const qty = r.stockQuantity ?? 0;
    const reorder = r.stockMin ?? 0;

    let stockStatus: 'out' | 'low' | 'healthy' = 'healthy';
    if (qty <= 0) stockStatus = 'out';
    else if (qty <= reorder) stockStatus = 'low';

    return {
      ...r,
      stockStatus,
      stockValue:
        Math.round(((r.stockValueMinor ?? 0) / 100000) * 100) / 100,
      marginPercent:
        r.sellingPrice && r.costPrice
          ? Math.round(((r.sellingPrice - r.costPrice) / r.costPrice) * 1000) / 10
          : null,
    };
  });

  // Headline counts always reflect the whole catalogue, not the active filter,
  // so the stat cards do not change as you filter the table.
  const all = await db
    .select({
      id: tables.products.id,
      stockQuantity: effectiveStock,
      stockMin: effectiveStockMin,
      stockValueMinor: effectiveStockValueMinor,
      costPrice: tables.products.costPrice,
    })
    .from(tables.products)
    .where(eq(tables.products.isActive, true));

  let totalUnits = 0;
  let inventoryValue = 0;
  let belowReorderPoint = 0;
  let outOfStock = 0;

  for (const r of all) {
    const qty = r.stockQuantity ?? 0;
    totalUnits += qty;
    inventoryValue += (r.stockValueMinor ?? 0) / 100000;

    if (qty <= 0) outOfStock++;
    else if (qty <= (r.stockMin ?? 0)) belowReorderPoint++;
  }

  if (search) {
    const filtered = items.filter(
      (i) =>
        i.name.toLowerCase().includes(search) ||
        (i.sku ?? '').toLowerCase().includes(search)
    );
    return {
      stats: {
        totalUnits,
        inventoryValue: Math.round(inventoryValue * 100) / 100,
        belowReorderPoint,
        outOfStock,
        productCount: all.length,
      },
      items: filtered,
    };
  }

  return {
    stats: {
      totalUnits,
      inventoryValue: Math.round(inventoryValue * 100) / 100,
      belowReorderPoint,
      outOfStock,
      productCount: all.length,
    },
    items,
  };
});