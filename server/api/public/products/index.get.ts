/**
 * GET /api/public/products
 *
 * Read-only storefront catalogue. No authentication — a shop window, not an
 * admin API.
 *
 * Exposed deliberately and narrowly: active finished goods only, public media
 * only, and an explicit field projection that cannot carry cost price, margin,
 * supplier or reorder point. The rules live in `public-catalogue-db.ts` (which
 * rows) and `public-catalogue.ts` (which fields), both shared with the detail
 * and inventory endpoints.
 */
export default defineEventHandler(async (event) => {
  const db = useDB();

  const [header, sources] = await Promise.all([
    loadPublicShopHeader(db),
    loadPublicProductSources(db, { withMedia: true }),
  ]);

  const products = sources.map(toPublicProduct);

  return sendPublicJson(event, {
    businessName: header.businessName,
    currency: header.currency,
    count: products.length,
    products,
  });
});
