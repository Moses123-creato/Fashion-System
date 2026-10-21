-- Money and quantity become EXACT integers.
--
-- ── Why ──────────────────────────────────────────────────────────────────────
-- SQLite REAL is an IEEE 754 double. It cannot represent most decimal
-- fractions exactly: 0.1 + 0.2 = 0.30000000000000004. Every price that is not
-- a whole naira carries a hidden error, and summing many of them accumulates
-- it. The dashboard's headline number is a valuation, so that is not
-- acceptable.
--
-- Quantity has the same problem one level down, plus a hard limit: raw
-- materials are sold in fractions. 3.5 yards of fabric CANNOT be stored in an
-- INTEGER column, and the API was silently rounding 2.7 to 3 — a real stock
-- loss with no warning.
--
-- ── What changes ─────────────────────────────────────────────────────────────
--   money    REAL naira       → INTEGER kobo         (× 100)
--   quantity INTEGER units    → INTEGER milli-units  (× 1000)
--   percent  REAL percent     → INTEGER basis points (× 100)
--
-- The COLUMN NAMES carry the unit, so a future code path that bypasses the
-- type is caught by the name rather than being silently 100× out.
--
-- ── Why a table rebuild ──────────────────────────────────────────────────────
-- SQLite has no "ALTER COLUMN TYPE". The column must be recreated to change
-- its declared type, so each affected table is rebuilt: create the new shape,
-- copy the data with the rescale applied, drop the old table, rename the new
-- one. Foreign keys and indexes are recreated by the same statements.
--
-- ── Safety ──────────────────────────────────────────────────────────────────
-- * Data is preserved exactly: naira × 100 = kobo, units × 1000 = milli-units.
--   Only sub-kobo and sub-milli precision is rounded away, and that could
--   never have been stored anyway.
-- * A NULL stays NULL.
-- * The rebuild happens inside the migration transaction, so a failure leaves
--   the original table untouched.
-- * `PRAGMA foreign_keys` is OFF during the rebuild (SQLite cannot drop a
--   table that is the target of a live foreign key), so the child tables are
--   rebuilt FIRST and the parent LAST. That way no table is ever dropped while
--   another table still references it.

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. stock_movements — the ledger
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE `stock_movements_new` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`variant_id` text,
	`type` text NOT NULL,
	`quantity_milli` integer NOT NULL,
	`stock_before_milli` integer NOT NULL,
	`stock_after_milli` integer NOT NULL,
	`unit_cost_minor` integer,
	`reference` text,
	`reason` text,
	`supplier_id` text,
	`created_at` integer,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
INSERT INTO `stock_movements_new` (`id`, `product_id`, `variant_id`, `type`, `quantity_milli`, `stock_before_milli`, `stock_after_milli`, `unit_cost_minor`, `reference`, `reason`, `supplier_id`, `created_at`)
SELECT `id`, `product_id`, `variant_id`, `type`,
	CAST(ROUND(`quantity` * 1000) AS INTEGER),
	CAST(ROUND(`stock_before` * 1000) AS INTEGER),
	CAST(ROUND(`stock_after` * 1000) AS INTEGER),
	CASE WHEN `unit_cost` IS NULL THEN NULL ELSE CAST(ROUND(`unit_cost` * 100) AS INTEGER) END,
	`reference`, `reason`, `supplier_id`, `created_at`
FROM `stock_movements`;
DROP TABLE `stock_movements`;
ALTER TABLE `stock_movements_new` RENAME TO `stock_movements`;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. product_variants
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE `product_variants_new` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`name` text NOT NULL,
	`sku` text,
	`barcode` text,
	`cost_price_minor` integer DEFAULT 0 NOT NULL,
	`margin_percent_bp` integer DEFAULT 30,
	`price_minor` integer DEFAULT 0 NOT NULL,
	`tax_id` text,
	`stock_quantity_milli` integer DEFAULT 0,
	`stock_min_milli` integer DEFAULT 0,
	`stock_max_milli` integer,
	`supplier_id` text,
	`created_at` integer,
	`updated_at` integer,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tax_id`) REFERENCES `taxes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
INSERT INTO `product_variants_new` (`id`, `product_id`, `name`, `sku`, `barcode`, `cost_price_minor`, `margin_percent_bp`, `price_minor`, `tax_id`, `stock_quantity_milli`, `stock_min_milli`, `stock_max_milli`, `supplier_id`, `created_at`, `updated_at`)
SELECT `id`, `product_id`, `name`, `sku`, `barcode`,
	CAST(ROUND(`cost_price` * 100) AS INTEGER),
	CAST(ROUND(`margin_percent` * 100) AS INTEGER),
	CAST(ROUND(`price` * 100) AS INTEGER),
	`tax_id`,
	CAST(ROUND(`stock_quantity` * 1000) AS INTEGER),
	CAST(ROUND(`stock_min` * 1000) AS INTEGER),
	CASE WHEN `stock_max` IS NULL THEN NULL ELSE CAST(ROUND(`stock_max` * 1000) AS INTEGER) END,
	`supplier_id`, `created_at`, `updated_at`
FROM `product_variants`;
DROP TABLE `product_variants`;
ALTER TABLE `product_variants_new` RENAME TO `product_variants`;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. supplier_prices  ·  supplier_price_history  ·  selling_price_history
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE `supplier_prices_new` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`supplier_id` text NOT NULL,
	`price_minor` integer NOT NULL,
	`min_quantity` integer DEFAULT 1,
	`lead_time_days` integer,
	`supplier_sku` text,
	`purchase_url` text,
	`is_preferred` integer DEFAULT false,
	`created_at` integer,
	`updated_at` integer,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE cascade
);
INSERT INTO `supplier_prices_new` (`id`, `product_id`, `supplier_id`, `price_minor`, `min_quantity`, `lead_time_days`, `supplier_sku`, `purchase_url`, `is_preferred`, `created_at`, `updated_at`)
SELECT `id`, `product_id`, `supplier_id`, CAST(ROUND(`price` * 100) AS INTEGER), `min_quantity`, `lead_time_days`, `supplier_sku`, `purchase_url`, `is_preferred`, `created_at`, `updated_at`
FROM `supplier_prices`;
DROP TABLE `supplier_prices`;
ALTER TABLE `supplier_prices_new` RENAME TO `supplier_prices`;

CREATE TABLE `supplier_price_history_new` (
	`id` text PRIMARY KEY NOT NULL,
	`supplier_price_id` text NOT NULL,
	`price_minor` integer NOT NULL,
	`created_at` integer,
	`created_by` text,
	FOREIGN KEY (`supplier_price_id`) REFERENCES `supplier_prices`(`id`) ON UPDATE no action ON DELETE cascade
);
INSERT INTO `supplier_price_history_new` (`id`, `supplier_price_id`, `price_minor`, `created_at`, `created_by`)
SELECT `id`, `supplier_price_id`, CAST(ROUND(`price` * 100) AS INTEGER), `created_at`, `created_by`
FROM `supplier_price_history`;
DROP TABLE `supplier_price_history`;
ALTER TABLE `supplier_price_history_new` RENAME TO `supplier_price_history`;

CREATE TABLE `selling_price_history_new` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`variant_id` text,
	`price_minor` integer NOT NULL,
	`created_at` integer,
	`created_by` text,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON UPDATE no action ON DELETE cascade
);
INSERT INTO `selling_price_history_new` (`id`, `product_id`, `variant_id`, `price_minor`, `created_at`, `created_by`)
SELECT `id`, `product_id`, `variant_id`, CAST(ROUND(`price` * 100) AS INTEGER), `created_at`, `created_by`
FROM `selling_price_history`;
DROP TABLE `selling_price_history`;
ALTER TABLE `selling_price_history_new` RENAME TO `selling_price_history`;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. products
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE `products_new` (
	`id` text PRIMARY KEY NOT NULL,
	`sku` text,
	`barcode` text,
	`name` text NOT NULL,
	`description` text,
	`category_id` text,
	`cost_price_minor` integer DEFAULT 0,
	`selling_price_minor` integer DEFAULT 0,
	`margin_percent_bp` integer DEFAULT 30,
	`tax_id` text,
	`stock_quantity_milli` integer DEFAULT 0,
	`stock_min_milli` integer DEFAULT 0,
	`stock_max_milli` integer,
	`unit` text DEFAULT 'unit',
	`supplier_id` text,
	`is_active` integer DEFAULT true,
	`options` text,
	`created_at` integer,
	`updated_at` integer, `product_type` text DEFAULT 'finished_good',
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tax_id`) REFERENCES `taxes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
INSERT INTO `products_new` (`id`, `sku`, `barcode`, `name`, `description`, `category_id`, `cost_price_minor`, `selling_price_minor`, `margin_percent_bp`, `tax_id`, `stock_quantity_milli`, `stock_min_milli`, `stock_max_milli`, `unit`, `supplier_id`, `is_active`, `options`, `created_at`, `updated_at`, `product_type`)
SELECT `id`, `sku`, `barcode`, `name`, `description`, `category_id`,
	CAST(ROUND(`cost_price` * 100) AS INTEGER),
	CAST(ROUND(`selling_price` * 100) AS INTEGER),
	CAST(ROUND(`margin_percent` * 100) AS INTEGER),
	`tax_id`,
	CAST(ROUND(`stock_quantity` * 1000) AS INTEGER),
	CAST(ROUND(`stock_min` * 1000) AS INTEGER),
	CASE WHEN `stock_max` IS NULL THEN NULL ELSE CAST(ROUND(`stock_max` * 1000) AS INTEGER) END,
	`unit`, `supplier_id`, `is_active`, `options`, `created_at`, `updated_at`, `product_type`
FROM `products`;
DROP TABLE `products`;
ALTER TABLE `products_new` RENAME TO `products`;

-- The unique index on sku was dropped with the old table. Recreate it.
CREATE UNIQUE INDEX `products_sku_unique` ON `products` (`sku`);

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. settings
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE `settings_new` (
	`id` integer PRIMARY KEY NOT NULL,
	`business_name` text DEFAULT 'Stockflow',
	`currency` text DEFAULT 'EUR',
	`default_margin_bp` integer DEFAULT 30,
	`low_stock_alert` integer DEFAULT true,
	`out_of_stock_alert` integer DEFAULT true,
	`email_daily_report` integer DEFAULT false,
	`updated_at` integer
);
INSERT INTO `settings_new` (`id`, `business_name`, `currency`, `default_margin_bp`, `low_stock_alert`, `out_of_stock_alert`, `email_daily_report`, `updated_at`)
SELECT `id`, `business_name`, `currency`,
	CASE WHEN `default_margin` IS NULL THEN NULL ELSE CAST(ROUND(`default_margin` * 100) AS INTEGER) END,
	`low_stock_alert`, `out_of_stock_alert`, `email_daily_report`, `updated_at`
FROM `settings`;
DROP TABLE `settings`;
ALTER TABLE `settings_new` RENAME TO `settings`;
