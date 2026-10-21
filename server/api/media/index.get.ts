import { and, asc, eq, isNull, isNotNull, sql } from 'drizzle-orm';
import type { ProductMedia } from '~~/server/database/schema';

/**
 * GET /api/media
 *
 * Lists product media grouped by product, for the /media dashboard.
 *
 * Query params
 *   scope     'public' | 'private' | 'trash'   (default 'public')
 *   productId optional — restrict to one product
 *   search    optional — match product name or sku
 *
 * Visibility is a safety boundary, not a preference:
 *   'public'  → may reach the public catalogue API. Customer-facing.
 *   'private' → internal reference only (label, fabric weave, zip type).
 *               Deliberately no promote-to-public path exists.
 *
 * Deletes are ALWAYS soft. Trash is just `deletedAt IS NOT NULL`, which is what
 * makes Restore possible.
 */
export default defineEventHandler(async (event) => {
  const db = useDB();

  const q = getQuery(event);
  const scope = String(q.scope ?? 'public');
  const productId = q.productId ? String(q.productId) : undefined;
  const search = q.search ? String(q.search).trim().toLowerCase() : '';

  const conditions = [];

  if (scope === 'trash') {
    conditions.push(isNotNull(tables.productMedia.deletedAt));
  } else {
    // Active rows only, for both visibility tabs.
    conditions.push(isNull(tables.productMedia.deletedAt));

    if (scope === 'private') {
      conditions.push(eq(tables.productMedia.visibility, 'private'));
    } else if (scope === 'public') {
      conditions.push(eq(tables.productMedia.visibility, 'public'));
    }
  }

  if (productId) {
    conditions.push(eq(tables.productMedia.productId, productId));
  }

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      // ⚠️ Search on the LIVE product SKU. product_media.sku is a mirror
      // written at upload time and can lag when a SKU is edited.
      sql`lower(${tables.products.name}) LIKE ${like} OR lower(${tables.products.sku}) LIKE ${like}`
    );
  }

  const rows = await db
    .select({
      id: tables.productMedia.id,
      productId: tables.productMedia.productId,
      sku: tables.products.sku,
      kind: tables.productMedia.kind,
      visibility: tables.productMedia.visibility,
      r2Key: tables.productMedia.r2Key,
      url: tables.productMedia.url,
      contentType: tables.productMedia.contentType,
      sizeBytes: tables.productMedia.sizeBytes,
      position: tables.productMedia.position,
      status: tables.productMedia.status,
      createdAt: tables.productMedia.createdAt,
      deletedAt: tables.productMedia.deletedAt,
      productName: tables.products.name,
      productType: tables.products.productType,
    })
    .from(tables.productMedia)
    .innerJoin(tables.products, eq(tables.products.id, tables.productMedia.productId))
    .where(and(...conditions))
    .orderBy(asc(tables.products.name), asc(tables.productMedia.position));

  // Group into products so the page can render one card per product.
  interface Group {
    productId: string;
    productName: string;
    productType: string | null;
    sku: string;
    items: ProductMedia[];
  }

  const groups = new Map<string, Group>();

  for (const row of rows) {
    let group = groups.get(row.productId);
    if (!group) {
      group = {
        productId: row.productId,
        productName: row.productName,
        productType: row.productType,
        sku: row.sku,
        items: [],
      };
      groups.set(row.productId, group);
    }
    group.items.push(row);
  }

  return {
    scope,
    total: rows.length,
    productCount: groups.size,
    groups: [...groups.values()],
  };
});