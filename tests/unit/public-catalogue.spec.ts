import { describe, expect, it } from 'vitest';
import {
  groupMediaUrls,
  toPublicProduct,
  toPublicStock,
  toPublicVariant,
  type PublicProductSource,
} from '~~/server/utils/public-catalogue';

/**
 * Contract test for the unauthenticated catalogue (roadmap B8).
 *
 * The public API is world-readable. The one failure mode that cannot be undone
 * is leaking cost price or margin, so the first test does not check a few
 * fields — it walks the entire returned object graph and asserts that no
 * internal field name exists anywhere in it, however deeply nested.
 */

const FORBIDDEN_KEYS = new Set([
  'costPrice',
  'cost_price_minor',
  'marginPercent',
  'margin_percent_bp',
  'supplierId',
  'supplier_id',
  'stockMin',
  'stockMinMilli',
  'stockMax',
  'reorderPoint',
  'barcode',
  'r2Key',
  'r2_key',
  'productType',
  'isActive',
]);

function collectKeys(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, into);
    return into;
  }

  if (value && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      into.add(key);
      collectKeys(nested, into);
    }
  }

  return into;
}

function baseProduct(
  overrides: Partial<PublicProductSource> = {}
): PublicProductSource {
  return {
    id: 'prod_1',
    sku: 'AD-2201',
    name: 'Ankara Wrap Maxi Dress',
    description: 'Hand-dyed cotton wrap dress.',
    sellingPrice: 4500.5,
    unit: 'piece',
    categoryName: 'Dresses',
    stockQuantity: 2,
    stockMin: 1,
    updatedAt: new Date('2026-10-30T12:00:00.000Z'),
    mediaUrls: ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg'],
    variants: [],
    ...overrides,
  };
}

describe('toPublicProduct — allow-list', () => {
  it('never exposes a cost, margin, supplier or reorder field anywhere', () => {
    // Deliberately smuggle every internal field in, the way a future refactor
    // that spreads the database row would.
    const source = {
      ...baseProduct(),
      costPrice: 2100,
      marginPercent: 33.45,
      supplierId: 'sup_9',
      stockMax: 10,
      barcode: '1234567890',
      r2Key: 'client/sku/secret.jpg',
      productType: 'finished_good',
      isActive: true,
      variants: [
        {
          ...toPublicVariantInput(),
          costPrice: 2100,
          marginPercent: 33.45,
          supplierId: 'sup_9',
          stockMax: 10,
          r2Key: 'client/sku/variant.jpg',
        },
      ],
    } as unknown as PublicProductSource;

    const leaked = [...collectKeys(toPublicProduct(source))].filter((key) =>
      FORBIDDEN_KEYS.has(key)
    );

    expect(leaked).toEqual([]);
  });

  it('returns exactly the agreed top-level shape', () => {
    expect(Object.keys(toPublicProduct(baseProduct())).sort()).toEqual([
      'category',
      'description',
      'gallery',
      'id',
      'image',
      'inStock',
      'lowStock',
      'name',
      'price',
      'sku',
      'stockQuantity',
      'unit',
      'updatedAt',
      'variants',
    ]);
  });
});

function toPublicVariantInput() {
  return {
    id: 'var_1',
    name: 'Large / Black',
    sku: 'AD-2201-L',
    price: 4500.5,
    stockQuantity: 2,
    stockMin: 0,
  };
}

describe('toPublicProduct — stock', () => {
  it('sums variant stock instead of reading the parent balance', () => {
    const product = toPublicProduct(
      baseProduct({
        // Parent is zeroed by migration 0009 once variants exist.
        stockQuantity: 0,
        variants: [
          { ...toPublicVariantInput(), id: 'v1', stockQuantity: 3 },
          { ...toPublicVariantInput(), id: 'v2', stockQuantity: 2.5 },
        ],
      })
    );

    expect(product.stockQuantity).toBe(5.5);
    expect(product.inStock).toBe(true);
  });

  it('falls back to parent stock when a product has no variants', () => {
    const product = toPublicProduct(baseProduct({ stockQuantity: 7 }));

    expect(product.stockQuantity).toBe(7);
    expect(product.inStock).toBe(true);
  });

  it('reports out of stock and low stock from the reorder point', () => {
    const out = toPublicProduct(
      baseProduct({ stockQuantity: 0, stockMin: 2, variants: [] })
    );
    const low = toPublicProduct(
      baseProduct({ stockQuantity: 2, stockMin: 2, variants: [] })
    );

    expect(out.inStock).toBe(false);
    expect(out.lowStock).toBe(true);
    expect(low.inStock).toBe(true);
    expect(low.lowStock).toBe(true);
  });

  it('treats missing numeric values as zero rather than NaN', () => {
    const product = toPublicProduct(
      baseProduct({
        sellingPrice: null,
        stockQuantity: null,
        stockMin: null,
      })
    );

    expect(product.price).toBe(0);
    expect(product.stockQuantity).toBe(0);
    expect(product.inStock).toBe(false);
  });
});

describe('toPublicProduct — display fields', () => {
  it('keeps money exact to two decimals', () => {
    expect(toPublicProduct(baseProduct({ sellingPrice: 4500.5 })).price).toBe(4500.5);
    expect(toPublicProduct(baseProduct({ sellingPrice: 4500.999 })).price).toBe(4501);
  });

  it('uses the first photo as the primary image and de-duplicates the gallery', () => {
    const product = toPublicProduct(
      baseProduct({
        mediaUrls: [
          'https://cdn.example.com/a.jpg',
          'https://cdn.example.com/a.jpg',
          'https://cdn.example.com/b.jpg',
        ],
      })
    );

    expect(product.image).toBe('https://cdn.example.com/a.jpg');
    expect(product.gallery).toEqual([
      'https://cdn.example.com/a.jpg',
      'https://cdn.example.com/b.jpg',
    ]);
  });

  it('returns a null image when no public media exists', () => {
    const product = toPublicProduct(baseProduct({ mediaUrls: [] }));

    expect(product.image).toBeNull();
    expect(product.gallery).toEqual([]);
  });

  it('serialises updatedAt as ISO and tolerates a missing value', () => {
    expect(toPublicProduct(baseProduct()).updatedAt).toBe(
      '2026-10-30T12:00:00.000Z'
    );
    expect(toPublicProduct(baseProduct({ updatedAt: null })).updatedAt).toBeNull();
  });
});

describe('toPublicVariant', () => {
  it('derives availability per variant', () => {
    expect(toPublicVariant(toPublicVariantInput())).toMatchObject({
      id: 'var_1',
      sku: 'AD-2201-L',
      stockQuantity: 2,
      inStock: true,
      lowStock: false,
    });
  });

  it('does not inherit the parent product stock', () => {
    const variant = toPublicVariant({
      ...toPublicVariantInput(),
      stockQuantity: 0,
    });

    expect(variant.inStock).toBe(false);
  });
});

describe('toPublicStock', () => {
  it('carries stock only — no price, description or media', () => {
    const stock = toPublicStock(
      baseProduct({
        mediaUrls: ['https://cdn.example.com/a.jpg'],
        variants: [toPublicVariantInput()],
      })
    );

    expect(Object.keys(stock).sort()).toEqual([
      'id',
      'inStock',
      'lowStock',
      'name',
      'sku',
      'stockQuantity',
      'variants',
    ]);
    expect(collectKeys(stock).has('price')).toBe(false);
    expect(collectKeys(stock).has('description')).toBe(false);
    expect(collectKeys(stock).has('image')).toBe(false);
  });

  it('aggregates variant stock the same way the catalogue does', () => {
    const stock = toPublicStock(
      baseProduct({
        stockQuantity: 0,
        variants: [
          { ...toPublicVariantInput(), id: 'v1', stockQuantity: 2 },
          { ...toPublicVariantInput(), id: 'v2', stockQuantity: 1.5 },
        ],
      })
    );

    expect(stock.stockQuantity).toBe(3.5);
    expect(stock.inStock).toBe(true);
    expect(stock.variants.map((variant) => variant.stockQuantity)).toEqual([
      2, 1.5,
    ]);
  });

  it('marks an empty variant as unavailable', () => {
    const stock = toPublicStock(
      baseProduct({
        variants: [{ ...toPublicVariantInput(), stockQuantity: 0 }],
      })
    );

    expect(stock.stockQuantity).toBe(0);
    expect(stock.inStock).toBe(false);
    expect(stock.variants[0]?.inStock).toBe(false);
  });
});

describe('groupMediaUrls', () => {
  it('groups by product, preserves query order and skips missing urls', () => {
    const grouped = groupMediaUrls([
      { productId: 'p1', url: 'https://cdn/a.jpg' },
      { productId: 'p1', url: null },
      { productId: 'p2', url: 'https://cdn/b.jpg' },
      { productId: 'p1', url: 'https://cdn/c.jpg' },
    ]);

    expect(grouped.get('p1')).toEqual([
      'https://cdn/a.jpg',
      'https://cdn/c.jpg',
    ]);
    expect(grouped.get('p2')).toEqual(['https://cdn/b.jpg']);
    expect(grouped.has('p3')).toBe(false);
  });
});
