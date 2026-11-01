/**
 * GET /api/public/inventory
 *
 * Live stock levels for the storefront, without the catalogue payload.
 *
 * The site polls this to keep "in stock" badges honest between catalogue
 * fetches, so it returns identity + stock only — no price, description or
 * media. It is also the cheapest way to avoid a stale "Add to basket" button.
 *
 * Same visibility rules as the catalogue (shared loader): active finished goods
 * only. Variant stock is aggregated, so a product whose parent balance is zero
 * but whose sizes are stocked still reports as available.
 */
export default defineEventHandler(async (event) => {
  const db = useDB();

  const [header, sources] = await Promise.all([
    loadPublicShopHeader(db),
    loadPublicProductSources(db),
  ]);

  const products = sources.map(toPublicStock);

  // Stock moves with sales, so this may be cached shorter than the catalogue.
  return sendPublicJson(
    event,
    {
      businessName: header.businessName,
      currency: header.currency,
      count: products.length,
      products,
    },
    { maxAge: 30, staleWhileRevalidate: 120 }
  );
});
