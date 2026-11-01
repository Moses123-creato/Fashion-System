/**
 * Public catalogue projection (roadmap phase B8).
 *
 * The storefront is a different origin and has no session. Everything that
 * leaves through `/api/public/*` is world-readable, so the shape is an explicit
 * allow-list built field by field — never a spread of the database row.
 *
 * ⚠️ `costPrice`, `marginPercent`, `supplierId`, `stockMin`/`stockMax` and the
 * reorder point are internal. Cost price in particular is the shop's entire
 * negotiating position; leaking it to a public feed is unrecoverable.
 *
 * This module is pure (no I/O, no Nuxt imports) so the contract test in
 * `tests/unit/public-catalogue.spec.ts` can prove the allow-list holds.
 */

export interface PublicVariantSource {
  id: string;
  name: string;
  sku: string | null;
  price: number | null;
  stockQuantity: number | null;
  stockMin: number | null;
}

export interface PublicProductSource {
  id: string;
  sku: string | null;
  name: string;
  description: string | null;
  sellingPrice: number | null;
  unit: string | null;
  categoryName: string | null;
  stockQuantity: number | null;
  stockMin: number | null;
  updatedAt: Date | number | string | null;
  /** Public media URLs, already ordered by `position`. */
  mediaUrls: string[];
  variants: PublicVariantSource[];
}

export interface PublicVariant {
  id: string;
  name: string;
  sku: string | null;
  price: number;
  stockQuantity: number;
  inStock: boolean;
  lowStock: boolean;
}

export interface PublicProduct {
  id: string;
  sku: string | null;
  name: string;
  description: string | null;
  price: number;
  unit: string | null;
  category: string | null;
  image: string | null;
  gallery: string[];
  stockQuantity: number;
  inStock: boolean;
  lowStock: boolean;
  updatedAt: string | null;
  variants: PublicVariant[];
}

/** Money is stored exactly; two decimal places is the public display limit. */
function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function toNumber(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function toIsoString(value: Date | number | string | null): string | null {
  if (value === null) return null;

  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * A variant is sold and counted on its own, so its stock is never inherited
 * from the parent product.
 */
export function toPublicVariant(source: PublicVariantSource): PublicVariant {
  const stockQuantity = toNumber(source.stockQuantity);
  const stockMin = toNumber(source.stockMin);

  return {
    id: source.id,
    name: source.name,
    sku: source.sku,
    price: roundMoney(toNumber(source.price)),
    stockQuantity,
    inStock: stockQuantity > 0,
    lowStock: stockQuantity <= stockMin,
  };
}

/**
 * Build the storefront shape.
 *
 * Stock rule (migration `0009_variant_stock_ownership`): once a product has
 * variants, the variants own the stock and the parent balance is zero. Reading
 * the parent anyway would show every product as out of stock.
 */
export function toPublicProduct(source: PublicProductSource): PublicProduct {
  const variants = source.variants.map(toPublicVariant);

  const stockQuantity = resolveStockQuantity(source);
  const stockMin = toNumber(source.stockMin);

  const gallery = [...new Set(source.mediaUrls.filter(Boolean))];

  return {
    id: source.id,
    sku: source.sku,
    name: source.name,
    description: source.description,
    price: roundMoney(toNumber(source.sellingPrice)),
    unit: source.unit,
    category: source.categoryName,
    image: gallery[0] ?? null,
    gallery,
    stockQuantity,
    inStock: stockQuantity > 0,
    lowStock: stockQuantity <= stockMin,
    updatedAt: toIsoString(source.updatedAt),
    variants,
  };
}

/**
 * The single stock rule, shared by the catalogue and the inventory endpoints.
 * Two copies of this arithmetic is how "the website says 3, the shop says 5"
 * bugs are born.
 */
function resolveStockQuantity(source: PublicProductSource): number {
  if (source.variants.length) {
    return source.variants.reduce(
      (sum, variant) => sum + toNumber(variant.stockQuantity),
      0
    );
  }

  return toNumber(source.stockQuantity);
}

export interface PublicStockVariant {
  id: string;
  sku: string | null;
  name: string;
  stockQuantity: number;
  inStock: boolean;
}

export interface PublicStock {
  id: string;
  sku: string | null;
  name: string;
  stockQuantity: number;
  inStock: boolean;
  lowStock: boolean;
  variants: PublicStockVariant[];
}

/**
 * Compact stock shape for `GET /api/public/inventory`.
 *
 * Deliberately carries no price, description or media: a storefront polls this
 * to refresh "in stock" badges, and a poll should not pay for the catalogue.
 */
export function toPublicStock(source: PublicProductSource): PublicStock {
  const stockQuantity = resolveStockQuantity(source);
  const stockMin = toNumber(source.stockMin);

  return {
    id: source.id,
    sku: source.sku,
    name: source.name,
    stockQuantity,
    inStock: stockQuantity > 0,
    lowStock: stockQuantity <= stockMin,
    variants: source.variants.map((variant) => {
      const variantStock = toNumber(variant.stockQuantity);

      return {
        id: variant.id,
        sku: variant.sku,
        name: variant.name,
        stockQuantity: variantStock,
        inStock: variantStock > 0,
      };
    }),
  };
}

/**
 * Collect a `productId → url[]` map from joined media rows, preserving the
 * order the query returned (`position` ascending).
 *
 * A product with no public media must still be returned, so the caller keeps
 * products that never appear in this map.
 */
export function groupMediaUrls(
  rows: Array<{ productId: string; url: string | null }>
): Map<string, string[]> {
  const byProduct = new Map<string, string[]>();

  for (const row of rows) {
    if (!row.url) continue;

    const urls = byProduct.get(row.productId);

    if (urls) {
      urls.push(row.url);
    } else {
      byProduct.set(row.productId, [row.url]);
    }
  }

  return byProduct;
}
