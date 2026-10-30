-- Remove tax support.
--
-- ── What changes ─────────────────────────────────────────────────────────────
--   * `products.tax_id` and `product_variants.tax_id` are dropped.
--   * The `taxes` table is dropped (all tax_id values are NULL).
--
-- ── Why the tables are rebuilt ───────────────────────────────────────────────
-- SQLite cannot DROP a column that participates in a FOREIGN KEY constraint,
-- so both tables are recreated without `tax_id` and their rows copied across.
--
-- ── The cascade problem, and why the children are snapshotted ────────────────
-- Production D1 enforces foreign keys by default. `DROP TABLE products` performs
-- an implicit DELETE, which fires every ON DELETE CASCADE:
--
--   products        → product_variants, product_media, stock_movements,
--                     supplier_prices, selling_price_history
--   product_variants→ selling_price_history, variant_supplier_exclusions
--   product_media   → media_blobs
--   supplier_prices → supplier_price_history, variant_supplier_exclusions
--
-- `PRAGMA defer_foreign_keys` does NOT stop those cascades (D1 documents this).
-- So each cascading table is copied to a `_tax_rm_bak_*` snapshot first, and
-- restored afterwards. Without this, the ledger and media rows would be lost.
--
-- ── Order matters ────────────────────────────────────────────────────────────
-- `products` is rebuilt BEFORE `product_variants`. Rebuilding variants first
-- would put rows into the new variants table, and the later DROP of the old
-- products table would cascade them straight back out.
--
-- ── Safety ──────────────────────────────────────────────────────────────────
-- * Every copied value is preserved byte-for-byte. No money, quantity or text
--   is recomputed.
-- * The child tables are emptied before restore, so the result is identical
--   whether FK enforcement is ON (children already cascaded) or OFF (children
--   survived). Restoration is parent-first, so references resolve.
-- * `products_sku_unique` is recreated; it is dropped with the old table.
-- * Everything runs in the single transaction NuxtHub uses for a migration.

PRAGMA defer_foreign_keys = on;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. Snapshot every table a cascade could delete
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE `_tax_rm_bak_product_variants` AS SELECT * FROM `product_variants`;
CREATE TABLE `_tax_rm_bak_product_media` AS SELECT * FROM `product_media`;
CREATE TABLE `_tax_rm_bak_media_blobs` AS SELECT * FROM `media_blobs`;
CREATE TABLE `_tax_rm_bak_stock_movements` AS SELECT * FROM `stock_movements`;
CREATE TABLE `_tax_rm_bak_selling_price_history` AS SELECT * FROM `selling_price_history`;
CREATE TABLE `_tax_rm_bak_supplier_prices` AS SELECT * FROM `supplier_prices`;
CREATE TABLE `_tax_rm_bak_supplier_price_history` AS SELECT * FROM `supplier_price_history`;
CREATE TABLE `_tax_rm_bak_variant_supplier_exclusions` AS SELECT * FROM `variant_supplier_exclusions`;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. products — drop tax_id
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
	`stock_quantity_milli` integer DEFAULT 0,
	`stock_min_milli` integer DEFAULT 0,
	`stock_max_milli` integer,
	`unit` text DEFAULT 'unit',
	`supplier_id` text,
	`is_active` integer DEFAULT true,
	`options` text,
	`created_at` integer,
	`updated_at` integer,
	`product_type` text DEFAULT 'finished_good',
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
INSERT INTO `products_new` (`id`, `sku`, `barcode`, `name`, `description`, `category_id`, `cost_price_minor`, `selling_price_minor`, `margin_percent_bp`, `stock_quantity_milli`, `stock_min_milli`, `stock_max_milli`, `unit`, `supplier_id`, `is_active`, `options`, `created_at`, `updated_at`, `product_type`)
SELECT `id`, `sku`, `barcode`, `name`, `description`, `category_id`, `cost_price_minor`, `selling_price_minor`, `margin_percent_bp`, `stock_quantity_milli`, `stock_min_milli`, `stock_max_milli`, `unit`, `supplier_id`, `is_active`, `options`, `created_at`, `updated_at`, `product_type`
FROM `products`;
DROP TABLE `products`;
ALTER TABLE `products_new` RENAME TO `products`;

-- The unique index on sku was dropped with the old table. Recreate it.
CREATE UNIQUE INDEX `products_sku_unique` ON `products` (`sku`);

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. product_variants — drop tax_id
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
	`stock_quantity_milli` integer DEFAULT 0,
	`stock_min_milli` integer DEFAULT 0,
	`stock_max_milli` integer,
	`supplier_id` text,
	`created_at` integer,
	`updated_at` integer,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
INSERT INTO `product_variants_new` (`id`, `product_id`, `name`, `sku`, `barcode`, `cost_price_minor`, `margin_percent_bp`, `price_minor`, `stock_quantity_milli`, `stock_min_milli`, `stock_max_milli`, `supplier_id`, `created_at`, `updated_at`)
SELECT `id`, `product_id`, `name`, `sku`, `barcode`, `cost_price_minor`, `margin_percent_bp`, `price_minor`, `stock_quantity_milli`, `stock_min_milli`, `stock_max_milli`, `supplier_id`, `created_at`, `updated_at`
FROM `_tax_rm_bak_product_variants`;
DROP TABLE `product_variants`;
ALTER TABLE `product_variants_new` RENAME TO `product_variants`;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. Restore every cascaded child (parent-first)
-- ═══════════════════════════════════════════════════════════════════════════
DELETE FROM `stock_movements`;
INSERT INTO `stock_movements` (`id`, `product_id`, `variant_id`, `type`, `quantity_milli`, `stock_before_milli`, `stock_after_milli`, `unit_cost_minor`, `reference`, `reason`, `supplier_id`, `created_at`)
SELECT `id`, `product_id`, `variant_id`, `type`, `quantity_milli`, `stock_before_milli`, `stock_after_milli`, `unit_cost_minor`, `reference`, `reason`, `supplier_id`, `created_at`
FROM `_tax_rm_bak_stock_movements`;

DELETE FROM `selling_price_history`;
INSERT INTO `selling_price_history` (`id`, `product_id`, `variant_id`, `price_minor`, `created_at`, `created_by`)
SELECT `id`, `product_id`, `variant_id`, `price_minor`, `created_at`, `created_by`
FROM `_tax_rm_bak_selling_price_history`;

DELETE FROM `supplier_prices`;
INSERT INTO `supplier_prices` (`id`, `product_id`, `supplier_id`, `price_minor`, `min_quantity`, `lead_time_days`, `supplier_sku`, `purchase_url`, `is_preferred`, `created_at`, `updated_at`)
SELECT `id`, `product_id`, `supplier_id`, `price_minor`, `min_quantity`, `lead_time_days`, `supplier_sku`, `purchase_url`, `is_preferred`, `created_at`, `updated_at`
FROM `_tax_rm_bak_supplier_prices`;

DELETE FROM `supplier_price_history`;
INSERT INTO `supplier_price_history` (`id`, `supplier_price_id`, `price_minor`, `created_at`, `created_by`)
SELECT `id`, `supplier_price_id`, `price_minor`, `created_at`, `created_by`
FROM `_tax_rm_bak_supplier_price_history`;

DELETE FROM `product_media`;
INSERT INTO `product_media` (`id`, `product_id`, `sku`, `kind`, `visibility`, `r2_key`, `url`, `content_type`, `size_bytes`, `position`, `status`, `created_at`, `deleted_at`)
SELECT `id`, `product_id`, `sku`, `kind`, `visibility`, `r2_key`, `url`, `content_type`, `size_bytes`, `position`, `status`, `created_at`, `deleted_at`
FROM `_tax_rm_bak_product_media`;

DELETE FROM `media_blobs`;
INSERT INTO `media_blobs` (`media_id`, `data`, `size_bytes`, `created_at`)
SELECT `media_id`, `data`, `size_bytes`, `created_at`
FROM `_tax_rm_bak_media_blobs`;

DELETE FROM `variant_supplier_exclusions`;
INSERT INTO `variant_supplier_exclusions` (`id`, `variant_id`, `supplier_price_id`, `created_at`)
SELECT `id`, `variant_id`, `supplier_price_id`, `created_at`
FROM `_tax_rm_bak_variant_supplier_exclusions`;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. Drop the snapshots
-- ═══════════════════════════════════════════════════════════════════════════
DROP TABLE `_tax_rm_bak_product_variants`;
DROP TABLE `_tax_rm_bak_product_media`;
DROP TABLE `_tax_rm_bak_media_blobs`;
DROP TABLE `_tax_rm_bak_stock_movements`;
DROP TABLE `_tax_rm_bak_selling_price_history`;
DROP TABLE `_tax_rm_bak_supplier_prices`;
DROP TABLE `_tax_rm_bak_supplier_price_history`;
DROP TABLE `_tax_rm_bak_variant_supplier_exclusions`;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. taxes — nothing references it any more
-- ═══════════════════════════════════════════════════════════════════════════
DROP TABLE `taxes`;
