import {
  sqliteTable,
  text,
  integer,
  real,
  blob,
  index,
  uniqueIndex,
  foreignKey,
} from 'drizzle-orm/sqlite-core';
import { relations } from 'drizzle-orm';
import { money, percent, quantity } from './units';

// ============================================================================
// CATEGORIES
// ============================================================================
export const categories = sqliteTable(
  'categories',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    parentId: text('parent_id'),
    color: text('color').default('#6B7280'),
    createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
  },
  (table) => ({
    parentFk: foreignKey({
      columns: [table.parentId],
      foreignColumns: [table.id],
    }),
  })
);

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  parent: one(categories, {
    fields: [categories.parentId],
    references: [categories.id],
    relationName: 'parentChild',
  }),
  children: many(categories, { relationName: 'parentChild' }),
  products: many(products),
}));

// ============================================================================
// SUPPLIERS
// ============================================================================
export const suppliers = sqliteTable('suppliers', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  address: text('address'),
  city: text('city'),
  postalCode: text('postal_code'),
  country: text('country').default('France'),
  notes: text('notes'),
  isActive: integer('is_active', { mode: 'boolean' }).default(true),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
});

export const suppliersRelations = relations(suppliers, ({ many }) => ({
  products: many(products),
  supplierPrices: many(supplierPrices),
}));

// ============================================================================
// PRODUCTS
// ============================================================================
export const products = sqliteTable('products', {
  id: text('id').primaryKey(),
  sku: text('sku').unique(),
  barcode: text('barcode'),
  name: text('name').notNull(),
  description: text('description'),

  categoryId: text('category_id').references(() => categories.id),

  costPrice: money('cost_price_minor').default(0),
  sellingPrice: money('selling_price_minor').default(0),
  marginPercent: percent('margin_percent_bp').default(30),

  stockQuantity: quantity('stock_quantity_milli').default(0),
  stockMin: quantity('stock_min_milli').default(0),
  stockMax: quantity('stock_max_milli'),

  unit: text('unit').default('unit'),

  // Two-stage inventory (spec 005).
  //   raw_material - components consumed in production. Stocked in and, via
  //                  manual entry, stocked out. Never sold.
  //   finished_good - sellable garments. Stocked in and out through sales.
  // Existing rows default to 'finished_good' because everything stocked before
  // this change was sellable.
  productType: text('product_type').default('finished_good'),

  supplierId: text('supplier_id').references(() => suppliers.id),

  isActive: integer('is_active', { mode: 'boolean' }).default(true),
  options: text('options', { mode: 'json' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
});

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  supplier: one(suppliers, {
    fields: [products.supplierId],
    references: [suppliers.id],
  }),
supplierPrices: many(supplierPrices),
    stockMovements: many(stockMovements),
    variants: many(productVariants),
    orderItems: many(orderItems),
    // Soft-deleted rows are filtered out by the API, not the relation.
    media: many(productMedia),
  }));

// ============================================================================
// PRODUCT VARIANTS
// ============================================================================
export const productVariants = sqliteTable('product_variants', {
  id: text('id').primaryKey(),
  productId: text('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  sku: text('sku'),
  barcode: text('barcode'),

  costPrice: money('cost_price_minor').default(0).notNull(),
  marginPercent: percent('margin_percent_bp').default(30),
  price: money('price_minor').default(0).notNull(),

  stockQuantity: quantity('stock_quantity_milli').default(0),
  stockMin: quantity('stock_min_milli').default(0),
  stockMax: quantity('stock_max_milli'),

  supplierId: text('supplier_id').references(() => suppliers.id),

  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
});

export const productVariantsRelations = relations(
  productVariants,
  ({ one, many }) => ({
    product: one(products, {
      fields: [productVariants.productId],
      references: [products.id],
    }),
    supplier: one(suppliers, {
      fields: [productVariants.supplierId],
      references: [suppliers.id],
    }),
    stockMovements: many(stockMovements),
    orderItems: many(orderItems),
  })
);

// ============================================================================
// PRODUCT MEDIA (spec: storefront-architecture-v2 §6)
// ----------------------------------------------------------------------------
// One row per uploaded photo or video. Stockflow stores the URL only — the bytes
// live in Cloudflare R2, because Workers have no persistent disk.
//
// `visibility` is a safety boundary, not a preference:
//   'public'  → may appear in the public catalogue API, shown to customers
//   'private' → internal reference (label, fabric weave, zip type). Never public.
// There is deliberately no path that promotes a private row to public.
//
// Deletion is always SOFT. `deletedAt` is set, the row is hidden, and the R2
// object is purged by a delayed job. A photo can always be restored.
// ============================================================================

export const productMedia = sqliteTable(
  'product_media',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    // Mirrors products.sku so media can be found without a join.
    sku: text('sku').notNull(),

    // 'image' | 'video'
    kind: text('kind').notNull().default('image'),
    // 'public' | 'private' — internal reference photos stay private.
    visibility: text('visibility').notNull().default('public'),

    // {clientSlug}/{sku}/{mediaId}.{ext}. Always unique so a "replace" is a NEW
    // object rather than an overwrite. R2 has no versioning, so overwriting a key
    // would destroy the previous file irrecoverably.
    r2Key: text('r2_key').notNull(),
    // Public URL. Null while the upload is still pending.
    url: text('url'),

    contentType: text('content_type'),
    sizeBytes: integer('size_bytes'),
    // Display order within the product. 0 is the primary image.
    position: integer('position').notNull().default(0),
    // 'pending' | 'ready' | 'failed'
    status: text('status').notNull().default('pending'),

    createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
    // Set on delete. Retaining this is what makes Restore possible.
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
  },
  (table) => [
    index('idx_product_media_product').on(table.productId),
    index('idx_product_media_sku').on(table.sku),
    index('idx_product_media_r2_key').on(table.r2Key),
  ]
);

export const productMediaRelations = relations(productMedia, ({ one }) => ({
  product: one(products, {
    fields: [productMedia.productId],
    references: [products.id],
  }),
}));

export type ProductMedia = typeof productMedia.$inferSelect;

// ============================================================================
// MEDIA BLOBS — the bytes behind a product_media row
// ----------------------------------------------------------------------------
// Why this table exists, and why it is temporary:
//
// `product_media` is metadata only. The actual file lives here for now so the
// client can drag-and-drop a photo without any Cloudflare account.
//
// The end state is Cloudflare R2. This table is written so that swap is a
// contained change: the storefront only ever requests
// `/api/media/file/<mediaId>`, so moving the bytes from D1 to R2 changes one
// endpoint's internals and nothing else.
//
// ⚠️ This is DEMO-GRADE STORAGE, not production. A database is not a file store.
// D1 caps a single row around 2 MB and total DB size is limited, so this must be
// replaced with R2 before real customers upload photos.
//
// Soft-deleted media keeps its bytes so Restore stays instant and lossless.
// ============================================================================

export const mediaBlobs = sqliteTable('media_blobs', {
  // 1:1 with product_media. Deleting the media row cascades here.
  mediaId: text('media_id')
    .primaryKey()
    .references(() => productMedia.id, { onDelete: 'cascade' }),
  data: blob('data').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
});

export type MediaBlob = typeof mediaBlobs.$inferSelect;

// ============================================================================
// SUPPLIER PRICES (Supplier pricing for a product)
// ============================================================================
export const supplierPrices = sqliteTable('supplier_prices', {
  id: text('id').primaryKey(),
  productId: text('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  supplierId: text('supplier_id')
    .notNull()
    .references(() => suppliers.id, { onDelete: 'cascade' }),
  price: real('price').notNull(),
  minQuantity: integer('min_quantity').default(1),
  leadTimeDays: integer('lead_time_days'),
  supplierSku: text('supplier_sku'),
  purchaseUrl: text('purchase_url'),
  isPreferred: integer('is_preferred', { mode: 'boolean' }).default(false),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
});

// ============================================================================
// SUPPLIER PRICE HISTORY
// ============================================================================
export const supplierPriceHistory = sqliteTable('supplier_price_history', {
  id: text('id').primaryKey(),
  supplierPriceId: text('supplier_price_id')
    .notNull()
    .references(() => supplierPrices.id, { onDelete: 'cascade' }),
  price: real('price').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
  createdBy: text('created_by'),
});

export const supplierPriceHistoryRelations = relations(
  supplierPriceHistory,
  ({ one }) => ({
    supplierPrice: one(supplierPrices, {
      fields: [supplierPriceHistory.supplierPriceId],
      references: [supplierPrices.id],
    }),
  })
);

export const supplierPricesRelations = relations(
  supplierPrices,
  ({ one, many }) => ({
    product: one(products, {
      fields: [supplierPrices.productId],
      references: [products.id],
    }),
    supplier: one(suppliers, {
      fields: [supplierPrices.supplierId],
      references: [suppliers.id],
    }),
    priceHistory: many(supplierPriceHistory),
    variantExclusions: many(variantSupplierExclusions),
  })
);

// ============================================================================
// VARIANT SUPPLIER EXCLUSIONS (to mark which variants are NOT available from which suppliers)
// By default, all variants are available from all product suppliers
// ============================================================================
export const variantSupplierExclusions = sqliteTable(
  'variant_supplier_exclusions',
  {
    id: text('id').primaryKey(),
    variantId: text('variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'cascade' }),
    supplierPriceId: text('supplier_price_id')
      .notNull()
      .references(() => supplierPrices.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
  }
);

export const variantSupplierExclusionsRelations = relations(
  variantSupplierExclusions,
  ({ one }) => ({
    variant: one(productVariants, {
      fields: [variantSupplierExclusions.variantId],
      references: [productVariants.id],
    }),
    supplierPrice: one(supplierPrices, {
      fields: [variantSupplierExclusions.supplierPriceId],
      references: [supplierPrices.id],
    }),
  })
);

// ============================================================================
// SELLING PRICE HISTORY (to track product selling price changes over time)
// ============================================================================
export const sellingPriceHistory = sqliteTable('selling_price_history', {
  id: text('id').primaryKey(),
  productId: text('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  variantId: text('variant_id').references(() => productVariants.id, {
    onDelete: 'cascade',
  }),
  price: real('price').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
  createdBy: text('created_by'),
});

export const sellingPriceHistoryRelations = relations(
  sellingPriceHistory,
  ({ one }) => ({
    product: one(products, {
      fields: [sellingPriceHistory.productId],
      references: [products.id],
    }),
    variant: one(productVariants, {
      fields: [sellingPriceHistory.variantId],
      references: [productVariants.id],
    }),
  })
);

// ============================================================================
// STOCK MOVEMENTS
// ============================================================================
export const stockMovements = sqliteTable('stock_movements', {
  id: text('id').primaryKey(),
  productId: text('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  variantId: text('variant_id').references(() => productVariants.id),

  type: text('type', {
    enum: ['in', 'out', 'adjustment', 'transfer', 'return'],
  }).notNull(),

  quantity: quantity('quantity_milli').notNull(),

  stockBefore: quantity('stock_before_milli').notNull(),
  stockAfter: quantity('stock_after_milli').notNull(),

  unitCost: money('unit_cost_minor'),

  reference: text('reference'),

  reason: text('reason'),

  supplierId: text('supplier_id').references(() => suppliers.id),

  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
});

export const stockMovementsRelations = relations(stockMovements, ({ one }) => ({
  product: one(products, {
    fields: [stockMovements.productId],
    references: [products.id],
  }),
  variant: one(productVariants, {
    fields: [stockMovements.variantId],
    references: [productVariants.id],
  }),
  supplier: one(suppliers, {
    fields: [stockMovements.supplierId],
    references: [suppliers.id],
  }),
}));

// ============================================================================
// TYPE EXPORTS
// ============================================================================
export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;

export type Supplier = typeof suppliers.$inferSelect;
export type NewSupplier = typeof suppliers.$inferInsert;

export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;

export type ProductVariant = typeof productVariants.$inferSelect;
export type NewProductVariant = typeof productVariants.$inferInsert;

export type SupplierPrice = typeof supplierPrices.$inferSelect;
export type NewSupplierPrice = typeof supplierPrices.$inferInsert;

export type StockMovement = typeof stockMovements.$inferSelect;
export type NewStockMovement = typeof stockMovements.$inferInsert;

export type SupplierPriceHistory = typeof supplierPriceHistory.$inferSelect;
export type NewSupplierPriceHistory = typeof supplierPriceHistory.$inferInsert;

export type VariantSupplierExclusion =
  typeof variantSupplierExclusions.$inferSelect;
export type NewVariantSupplierExclusion =
  typeof variantSupplierExclusions.$inferInsert;

export type SellingPriceHistory = typeof sellingPriceHistory.$inferSelect;
export type NewSellingPriceHistory = typeof sellingPriceHistory.$inferInsert;

// ============================================================================
// USERS
// Roles:
// - admin: Full access, can manage users
// - member: Full access to inventory (read/write), no user management
// - viewer: Read-only access to inventory, no modifications allowed
// ============================================================================
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  role: text('role', { enum: ['admin', 'member', 'viewer'] })
    .notNull()
    .default('member'),
  isActive: integer('is_active', { mode: 'boolean' }).default(true),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

// ============================================================================
// SETTINGS
// ============================================================================
export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(),
  businessName: text('business_name').default('Stockflow'),
  currency: text('currency').default('EUR'),
  defaultMargin: percent('default_margin_bp').default(30),
  lowStockAlert: integer('low_stock_alert', { mode: 'boolean' }).default(true),
  outOfStockAlert: integer('out_of_stock_alert', { mode: 'boolean' }).default(
    true
  ),
  emailDailyReport: integer('email_daily_report', { mode: 'boolean' }).default(
    false
  ),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
});

export type Settings = typeof settings.$inferSelect;
export type NewSettings = typeof settings.$inferInsert;

// ============================================================================
// SALES — customers, orders, payments, returns
// ----------------------------------------------------------------------------
// One rule runs through all of these tables: money is stored in integer kobo
// (`*_minor`) and quantities in milli-units (`*_milli`). The column types do the
// conversion, so every API passes plain naira and whole units.
//
// Orders snapshot names, SKUs and prices. A product renamed or repriced six
// months from now must not rewrite a closed sale.
// ============================================================================

export const customers = sqliteTable(
  'customers',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    // Stored lowercase. This is the primary match key for checkout.
    email: text('email'),
    // Digits only, no leading 0 / 234 prefix.
    phone: text('phone'),
    notes: text('notes'),
    marketingOptIn: integer('marketing_opt_in', { mode: 'boolean' }).default(
      false
    ),
    firstOrderAt: integer('first_order_at', { mode: 'timestamp' }),
    lastOrderAt: integer('last_order_at', { mode: 'timestamp' }),
    orderCount: integer('order_count').default(0).notNull(),
    totalSpent: money('total_spent_minor').default(0).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
  },
  (table) => [
    // SQLite allows more than one NULL in a UNIQUE index, so a customer can
    // legitimately have no email without colliding with another.
    uniqueIndex('idx_customers_email').on(table.email),
    index('idx_customers_phone').on(table.phone),
    index('idx_customers_last_order').on(table.lastOrderAt),
  ]
);

export const addresses = sqliteTable(
  'addresses',
  {
    id: text('id').primaryKey(),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    line1: text('line1').notNull(),
    line2: text('line2'),
    city: text('city').notNull(),
    state: text('state').notNull(),
    postcode: text('postcode'),
    country: text('country').default('NG').notNull(),
    isDefault: integer('is_default', { mode: 'boolean' }).default(false).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
  },
  (table) => [
    index('idx_addresses_customer').on(table.customerId),
    index('idx_addresses_default').on(table.customerId, table.isDefault),
  ]
);

export const discounts = sqliteTable(
  'discounts',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(),
    // 'percent' uses percentBp; 'fixed' uses amount. Two columns keeps the unit
    // honest — a single `value` would silently mean bp or kobo depending on type.
    type: text('type', { enum: ['percent', 'fixed'] })
      .default('percent')
      .notNull(),
    percentBp: percent('percent_bp'),
    amount: money('amount_minor'),
    minOrder: money('min_order_minor').default(0).notNull(),
    usageLimit: integer('usage_limit'),
    usedCount: integer('used_count').default(0).notNull(),
    startsAt: integer('starts_at', { mode: 'timestamp' }),
    expiresAt: integer('expires_at', { mode: 'timestamp' }),
    isActive: integer('is_active', { mode: 'boolean' }).default(true).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
  },
  (table) => [index('idx_discounts_active').on(table.isActive)]
);

export const orders = sqliteTable(
  'orders',
  {
    id: text('id').primaryKey(),
    // Human-facing reference shown to staff. Always unique.
    orderNumber: text('order_number').notNull().unique(),
    // Storefront's idempotency key. A repeated webhook returns the existing
    // order instead of creating a second one.
    externalId: text('external_id').unique(),
    customerId: text('customer_id').references(() => customers.id, {
      onDelete: 'set null',
    }),
    deliveryAddressId: text('delivery_address_id').references(
      () => addresses.id,
      { onDelete: 'set null' }
    ),
    // Snapshot so deleting an address never erases where a parcel went.
    deliveryAddressJson: text('delivery_address_json', { mode: 'json' }),
    status: text('status', {
      enum: [
        'draft',
        'confirmed',
        'pending',
        'paid',
        // A website order whose SKU did not resolve. Saved in full so staff can
        // fix it by hand; stock is never touched. No migration is involved —
        // this column is plain text, and the enum below is the only gate.
        'unmatched',
        'payment_review',
        'fulfilled',
        'cancelled',
        'refunded',
        'closed',
      ],
    })
      .default('pending')
      .notNull(),
    channel: text('channel').default('storefront').notNull(),
    paymentStatus: text('payment_status', {
      enum: ['pending', 'paid', 'failed', 'refunded', 'partial'],
    })
      .default('pending')
      .notNull(),
    paymentProvider: text('payment_provider'),
    // The provider's reference for the checkout that created this order. Stored
    // on the order (not only on `payments`) because the payment row is written
    // when the money is confirmed — B11's webhook matches on this value.
    // Unique, so a replayed checkout cannot open a second order.
    paymentReference: text('payment_reference'),
    sessionId: text('session_id'),
    discountId: text('discount_id').references(() => discounts.id, {
      onDelete: 'set null',
    }),
    currency: text('currency').default('NGN').notNull(),
    subtotal: money('subtotal_minor').default(0).notNull(),
    discount: money('discount_minor').default(0).notNull(),
    delivery: money('delivery_minor').default(0).notNull(),
    total: money('total_minor').default(0).notNull(),
    amountMismatch: integer('amount_mismatch', { mode: 'boolean' })
      .default(false)
      .notNull(),
    notes: text('notes'),
    fulfilledAt: integer('fulfilled_at', { mode: 'timestamp' }),
    cancelledAt: integer('cancelled_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
  },
  (table) => [
    index('idx_orders_customer').on(table.customerId),
    index('idx_orders_status').on(table.status),
    index('idx_orders_payment_status').on(table.paymentStatus),
    index('idx_orders_created').on(table.createdAt),
    uniqueIndex('idx_orders_payment_reference').on(table.paymentReference),
  ]
);

export const orderItems = sqliteTable(
  'order_items',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    // Nullable: deleting a product must not delete the sale that included it.
    productId: text('product_id').references(() => products.id, {
      onDelete: 'set null',
    }),
    variantId: text('variant_id').references(() => productVariants.id, {
      onDelete: 'set null',
    }),
    productName: text('product_name').notNull(),
    variantName: text('variant_name'),
    sku: text('sku'),
    quantity: quantity('quantity_milli').notNull(),
    unitPrice: money('unit_price_minor').notNull(),
    listUnitPrice: money('list_unit_price_minor'),
    priceOverrideReason: text('price_override_reason'),
    lineTotal: money('line_total_minor').notNull(),
    costPrice: money('cost_price_minor'),
    createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
  },
  (table) => [
    index('idx_order_items_order').on(table.orderId),
    index('idx_order_items_product').on(table.productId),
    index('idx_order_items_variant').on(table.variantId),
  ]
);

export const payments = sqliteTable(
  'payments',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    customerId: text('customer_id').references(() => customers.id, {
      onDelete: 'set null',
    }),
    provider: text('provider').default('paystack').notNull(),
    // The double-charge guard. A repeated webhook hits this unique index and
    // returns the existing order instead of posting stock twice.
    reference: text('reference').notNull().unique(),
    amount: money('amount_minor').notNull(),
    currency: text('currency').default('NGN').notNull(),
    status: text('status', {
      enum: ['succeeded', 'failed', 'refunded'],
    })
      .default('succeeded')
      .notNull(),
    channel: text('channel'),
    paidAt: integer('paid_at', { mode: 'timestamp' }),
    rawPayload: text('raw_payload'),
    createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
  },
  (table) => [
    index('idx_payments_order').on(table.orderId),
    index('idx_payments_customer').on(table.customerId),
  ]
);

export const returns = sqliteTable(
  'returns',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    reason: text('reason'),
    status: text('status', {
      enum: ['requested', 'approved', 'received', 'refunded', 'rejected'],
    })
      .default('requested')
      .notNull(),
    refundAmount: money('refund_amount_minor').default(0).notNull(),
    createdBy: text('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
  },
  (table) => [
    index('idx_returns_order').on(table.orderId),
    index('idx_returns_status').on(table.status),
  ]
);

export const returnItems = sqliteTable(
  'return_items',
  {
    id: text('id').primaryKey(),
    returnId: text('return_id')
      .notNull()
      .references(() => returns.id, { onDelete: 'cascade' }),
    orderItemId: text('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'cascade' }),
    quantity: quantity('quantity_milli').notNull(),
    // true -> stock is added back; false -> the item is damaged and written off.
    restock: integer('restock', { mode: 'boolean' }).default(false).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
      () => new Date()
    ),
  },
  (table) => [
    index('idx_return_items_return').on(table.returnId),
    index('idx_return_items_order_item').on(table.orderItemId),
  ]
);

// ============================================================================
// SALES RELATIONS
// ============================================================================

export const customersRelations = relations(customers, ({ many }) => ({
  addresses: many(addresses),
  orders: many(orders),
  payments: many(payments),
}));

export const addressesRelations = relations(addresses, ({ one, many }) => ({
  customer: one(customers, {
    fields: [addresses.customerId],
    references: [customers.id],
  }),
  orders: many(orders),
}));

export const discountsRelations = relations(discounts, ({ many }) => ({
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  deliveryAddress: one(addresses, {
    fields: [orders.deliveryAddressId],
    references: [addresses.id],
  }),
  discount: one(discounts, {
    fields: [orders.discountId],
    references: [discounts.id],
  }),
  items: many(orderItems),
  payments: many(payments),
  returns: many(returns),
}));

export const orderItemsRelations = relations(orderItems, ({ one, many }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
  variant: one(productVariants, {
    fields: [orderItems.variantId],
    references: [productVariants.id],
  }),
  returnItems: many(returnItems),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  order: one(orders, {
    fields: [payments.orderId],
    references: [orders.id],
  }),
  customer: one(customers, {
    fields: [payments.customerId],
    references: [customers.id],
  }),
}));

export const returnsRelations = relations(returns, ({ one, many }) => ({
  order: one(orders, {
    fields: [returns.orderId],
    references: [orders.id],
  }),
  createdByUser: one(users, {
    fields: [returns.createdBy],
    references: [users.id],
  }),
  items: many(returnItems),
}));

export const returnItemsRelations = relations(returnItems, ({ one }) => ({
  return: one(returns, {
    fields: [returnItems.returnId],
    references: [returns.id],
  }),
  orderItem: one(orderItems, {
    fields: [returnItems.orderItemId],
    references: [orderItems.id],
  }),
}));

export type Customer = typeof customers.$inferSelect;
export type NewCustomer = typeof customers.$inferInsert;

export type Address = typeof addresses.$inferSelect;
export type NewAddress = typeof addresses.$inferInsert;

export type Discount = typeof discounts.$inferSelect;
export type NewDiscount = typeof discounts.$inferInsert;

export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;

export type OrderItem = typeof orderItems.$inferSelect;
export type NewOrderItem = typeof orderItems.$inferInsert;

export type Payment = typeof payments.$inferSelect;
export type NewPayment = typeof payments.$inferInsert;

export type Return = typeof returns.$inferSelect;
export type NewReturn = typeof returns.$inferInsert;

export type ReturnItem = typeof returnItems.$inferSelect;
export type NewReturnItem = typeof returnItems.$inferInsert;
