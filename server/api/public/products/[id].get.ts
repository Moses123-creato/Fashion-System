/**
 * GET /api/public/products/:id
 *
 * Single product for the storefront's product page. Same visibility rules as
 * the list endpoint — it reuses the same loader, so a product hidden from the
 * catalogue cannot be fetched individually.
 *
 * A missing, inactive or raw-material product is a **404**, never a 403: the
 * storefront must not be able to tell "hidden from you" apart from "does not
 * exist", because that difference reveals unpriced inventory.
 */
export default defineEventHandler(async (event) => {
  const db = useDB();
  const id = getRouterParam(event, 'id');

  if (!id) {
    throw createError({ statusCode: 400, message: 'Product id is required' });
  }

  const [header, sources] = await Promise.all([
    loadPublicShopHeader(db),
    loadPublicProductSources(db, { id, withMedia: true }),
  ]);

  const source = sources[0];

  if (!source) {
    throw createError({ statusCode: 404, message: 'Product not found' });
  }

  return sendPublicJson(event, {
    businessName: header.businessName,
    currency: header.currency,
    product: toPublicProduct(source),
  });
});
