import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { PublicProductSource, PublicVariantSource } from './public-catalogue';

/**
 * Database access for the public catalogue (roadmap phase B8).
 *
 * One loader feeds all three storefront endpoints — list, detail and inventory —
 * so the visibility rules cannot drift apart. A product that is hidden from the
 * list must be hidden from the detail endpoint too, or the "404, never 403"
 * rule becomes a way to enumerate unpriced stock.
 *
 * The mapping from rows to the public shape lives in `public-catalogue.ts`,
 * which is pure and unit-tested. This file only fetches.
 */

export interface LoadPublicProductsOptions {
  /** Restrict to one product. Used by the detail endpoint before its 404. */
  id?: string;
  /** Skip the media query entirely for the inventory endpoint. */
  withMedia?: boolean;
}

export interface PublicShopHeader {
  businessName: string;
  currency: string;
}

export async function loadPublicShopHeader(
  db: ReturnType<typeof useDB>
): Promise<PublicShopHeader> {
  const settingsRow = await db.query.settings.findFirst({
    columns: { businessName: true, currency: true },
  });

  return {
    businessName: settingsRow?.businessName ?? 'Stockflow',
    currency: settingsRow?.currency ?? 'NGN',
  };
}

/**
 * Every product the storefront is allowed to see, already filtered:
 *   • active
 *   • `finished_good` only (raw materials are internal)
 *   • public media only, finished uploading, not soft-deleted
 */
export async function loadPublicProductSources(
  db: ReturnType<typeof useDB>,
  options: LoadPublicProductsOptions = {}
): Promise<PublicProductSource[]> {
  const { id, withMedia = false } = options;

  const conditions = [
    eq(tables.products.isActive, true),
    eq(tables.products.productType, 'finished_good'),
  ];

  if (id) conditions.push(eq(tables.products.id, id));

  const baseRows = await db
    .select({
      id: tables.products.id,
      sku: tables.products.sku,
      name: tables.products.name,
      description: tables.products.description,
      sellingPrice: tables.products.sellingPrice,
      unit: tables.products.unit,
      stockQuantity: tables.products.stockQuantity,
      stockMin: tables.products.stockMin,
      updatedAt: tables.products.updatedAt,
      categoryName: tables.categories.name,
    })
    .from(tables.products)
    .leftJoin(
      tables.categories,
      eq(tables.categories.id, tables.products.categoryId)
    )
    .where(and(...conditions))
    .orderBy(asc(tables.products.name));

  if (!baseRows.length) return [];

  const ids = baseRows.map((row) => row.id);

  const variantRows = await db
    .select({
      id: tables.productVariants.id,
      productId: tables.productVariants.productId,
      name: tables.productVariants.name,
      sku: tables.productVariants.sku,
      price: tables.productVariants.price,
      stockQuantity: tables.productVariants.stockQuantity,
      stockMin: tables.productVariants.stockMin,
    })
    .from(tables.productVariants)
    .where(inArray(tables.productVariants.productId, ids))
    .orderBy(asc(tables.productVariants.name));

  const variantsByProduct = new Map<string, PublicVariantSource[]>();

  for (const variant of variantRows) {
    const item: PublicVariantSource = {
      id: variant.id,
      name: variant.name,
      sku: variant.sku,
      price: variant.price,
      stockQuantity: variant.stockQuantity,
      stockMin: variant.stockMin,
    };

    const list = variantsByProduct.get(variant.productId);

    if (list) {
      list.push(item);
    } else {
      variantsByProduct.set(variant.productId, [item]);
    }
  }

  const mediaByProduct = withMedia
    ? groupMediaUrls(
        await db
          .select({
            productId: tables.productMedia.productId,
            url: tables.productMedia.url,
          })
          .from(tables.productMedia)
          .where(
            and(
              inArray(tables.productMedia.productId, ids),
              eq(tables.productMedia.visibility, 'public'),
              eq(tables.productMedia.status, 'ready'),
              isNotNull(tables.productMedia.url),
              isNull(tables.productMedia.deletedAt)
            )
          )
          .orderBy(asc(tables.productMedia.position))
      )
    : new Map<string, string[]>();

  return baseRows.map((row) => ({
    ...row,
    mediaUrls: mediaByProduct.get(row.id) ?? [],
    variants: variantsByProduct.get(row.id) ?? [],
  }));
}
