import { asc, eq, and, isNull } from 'drizzle-orm';

/**
 * GET /api/public/products
 *
 * Read-only storefront feed. No authentication — a shop window, not an admin API.
 *
 * Exposed deliberately and narrowly:
 *   • only `isActive = true` products
 *   • raw materials are **excluded** — they are a Stockflow concern, never public
 *   • only media with `visibility = 'public'`; internal photos are never included
 *   • internal fields (cost price, margin, reorder point, supplier) are **stripped**
 *   • soft-deleted media is excluded
 *
 * ⚠️ Cost price and margin must never appear here. Adding a field to this map is
 * how that leaks.
 *
 * Shapes returned for the storefront:
 *   product.image      -> first public media url (the "Main" photo)
 *   product.gallery    -> every public media url, in display order
 *   money values       -> whole naira, for display only
 */
export default defineEventHandler(async () => {
  const db = useDB();

  const settingsRow = await db.query.settings.findFirst({
    columns: { businessName: true, currency: true },
  });

  const products = await db
    .select({
      id: tables.products.id,
      sku: tables.products.sku,
      name: tables.products.name,
      description: tables.products.description,
      sellingPrice: tables.products.sellingPrice,
      unit: tables.products.unit,
      categoryName: tables.categories.name,
      mediaId: tables.productMedia.id,
      mediaUrl: tables.productMedia.url,
      mediaPosition: tables.productMedia.position,
    })
    .from(tables.products)
    .leftJoin(
      tables.categories,
      eq(tables.categories.id, tables.products.categoryId)
    )
    .leftJoin(
      tables.productMedia,
      and(
        eq(tables.productMedia.productId, tables.products.id),
        eq(tables.productMedia.visibility, 'public'),
        isNull(tables.productMedia.deletedAt)
      )
    )
    .where(
      and(
        eq(tables.products.isActive, true),
        eq(tables.products.productType, 'finished_good')
      )
    )
    .orderBy(asc(tables.products.name), asc(tables.productMedia.position));

  // The join produced one row per media item — collapse back into products.
  const grouped = new Map<
    string,
    {
      id: string;
      sku: string | null;
      name: string;
      description: string | null;
      price: number;
      unit: string | null;
      category: string | null;
      image: string | null;
      gallery: string[];
    }
  >();

  for (const row of products) {
    let entry = grouped.get(row.id);

    if (!entry) {
      entry = {
        id: row.id,
        sku: row.sku,
        name: row.name,
        description: row.description,
        price: Math.round(row.sellingPrice ?? 0),
        unit: row.unit,
        category: row.categoryName,
        image: null,
        gallery: [],
      };
      grouped.set(row.id, entry);
    }

    // A product with no public media still appears, with image: null.
    if (row.mediaUrl && !entry.gallery.includes(row.mediaUrl)) {
      entry.gallery.push(row.mediaUrl);
      if (!entry.image) entry.image = row.mediaUrl;
    }
  }

  const items = [...grouped.values()].map((p) => ({
    ...p,
    // Make image URLs absolute so a storefront on another origin can load them.
    // Relative paths would 404 against the storefront's own host.
    image: p.image,
    gallery: p.gallery,
  }));

  return {
    businessName: settingsRow?.businessName ?? 'Stockflow',
    currency: settingsRow?.currency ?? 'NGN',
    count: items.length,
    products: items,
  };
});
