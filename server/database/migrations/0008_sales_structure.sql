-- B4 — sales tables.
--
-- Additive only: no existing table is rebuilt and no existing row is touched.
-- Money is integer kobo (`*_minor`); quantities are integer milli-units
-- (`*_milli`). Order lines snapshot names, SKUs and prices so history survives a
-- product rename or reprice.

CREATE TABLE `customers` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `email` text,
  `phone` text,
  `notes` text,
  `marketing_opt_in` integer DEFAULT 0 NOT NULL,
  `first_order_at` integer,
  `last_order_at` integer,
  `order_count` integer DEFAULT 0 NOT NULL,
  `total_spent_minor` integer DEFAULT 0 NOT NULL,
  `created_at` integer,
  `updated_at` integer
);
CREATE UNIQUE INDEX `idx_customers_email` ON `customers` (`email`);
CREATE INDEX `idx_customers_phone` ON `customers` (`phone`);
CREATE INDEX `idx_customers_last_order` ON `customers` (`last_order_at`);

CREATE TABLE `addresses` (
  `id` text PRIMARY KEY NOT NULL,
  `customer_id` text NOT NULL,
  `line1` text NOT NULL,
  `line2` text,
  `city` text NOT NULL,
  `state` text NOT NULL,
  `postcode` text,
  `country` text DEFAULT 'NG' NOT NULL,
  `is_default` integer DEFAULT 0 NOT NULL,
  `created_at` integer,
  `updated_at` integer,
  FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE cascade
);
CREATE INDEX `idx_addresses_customer` ON `addresses` (`customer_id`);
CREATE INDEX `idx_addresses_default` ON `addresses` (`customer_id`, `is_default`);

CREATE TABLE `discounts` (
  `id` text PRIMARY KEY NOT NULL,
  `code` text NOT NULL UNIQUE,
  `type` text DEFAULT 'percent' NOT NULL,
  `percent_bp` integer,
  `amount_minor` integer,
  `min_order_minor` integer DEFAULT 0 NOT NULL,
  `usage_limit` integer,
  `used_count` integer DEFAULT 0 NOT NULL,
  `starts_at` integer,
  `expires_at` integer,
  `is_active` integer DEFAULT 1 NOT NULL,
  `created_at` integer,
  `updated_at` integer
);
CREATE INDEX `idx_discounts_active` ON `discounts` (`is_active`);

CREATE TABLE `orders` (
  `id` text PRIMARY KEY NOT NULL,
  `order_number` text NOT NULL UNIQUE,
  `external_id` text UNIQUE,
  `customer_id` text,
  `delivery_address_id` text,
  `delivery_address_json` text,
  `status` text DEFAULT 'pending' NOT NULL,
  `channel` text DEFAULT 'storefront' NOT NULL,
  `payment_status` text DEFAULT 'pending' NOT NULL,
  `payment_provider` text,
  `session_id` text,
  `discount_id` text,
  `currency` text DEFAULT 'NGN' NOT NULL,
  `subtotal_minor` integer DEFAULT 0 NOT NULL,
  `discount_minor` integer DEFAULT 0 NOT NULL,
  `delivery_minor` integer DEFAULT 0 NOT NULL,
  `total_minor` integer DEFAULT 0 NOT NULL,
  `amount_mismatch` integer DEFAULT 0 NOT NULL,
  `notes` text,
  `fulfilled_at` integer,
  `cancelled_at` integer,
  `created_at` integer,
  `updated_at` integer,
  FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE set null,
  FOREIGN KEY (`delivery_address_id`) REFERENCES `addresses`(`id`) ON DELETE set null,
  FOREIGN KEY (`discount_id`) REFERENCES `discounts`(`id`) ON DELETE set null
);
CREATE INDEX `idx_orders_customer` ON `orders` (`customer_id`);
CREATE INDEX `idx_orders_status` ON `orders` (`status`);
CREATE INDEX `idx_orders_payment_status` ON `orders` (`payment_status`);
CREATE INDEX `idx_orders_created` ON `orders` (`created_at`);

CREATE TABLE `order_items` (
  `id` text PRIMARY KEY NOT NULL,
  `order_id` text NOT NULL,
  `product_id` text,
  `variant_id` text,
  `product_name` text NOT NULL,
  `variant_name` text,
  `sku` text,
  `quantity_milli` integer NOT NULL,
  `unit_price_minor` integer NOT NULL,
  `line_total_minor` integer NOT NULL,
  `cost_price_minor` integer,
  `created_at` integer,
  FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade,
  FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE set null,
  FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON DELETE set null
);
CREATE INDEX `idx_order_items_order` ON `order_items` (`order_id`);
CREATE INDEX `idx_order_items_product` ON `order_items` (`product_id`);
CREATE INDEX `idx_order_items_variant` ON `order_items` (`variant_id`);

CREATE TABLE `payments` (
  `id` text PRIMARY KEY NOT NULL,
  `order_id` text NOT NULL,
  `customer_id` text,
  `provider` text DEFAULT 'paystack' NOT NULL,
  `reference` text NOT NULL UNIQUE,
  `amount_minor` integer NOT NULL,
  `currency` text DEFAULT 'NGN' NOT NULL,
  `status` text DEFAULT 'succeeded' NOT NULL,
  `channel` text,
  `paid_at` integer,
  `raw_payload` text,
  `created_at` integer,
  FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade,
  FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE set null
);
CREATE INDEX `idx_payments_order` ON `payments` (`order_id`);
CREATE INDEX `idx_payments_customer` ON `payments` (`customer_id`);

CREATE TABLE `returns` (
  `id` text PRIMARY KEY NOT NULL,
  `order_id` text NOT NULL,
  `reason` text,
  `status` text DEFAULT 'requested' NOT NULL,
  `refund_amount_minor` integer DEFAULT 0 NOT NULL,
  `created_by` text,
  `created_at` integer,
  `updated_at` integer,
  FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade,
  FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null
);
CREATE INDEX `idx_returns_order` ON `returns` (`order_id`);
CREATE INDEX `idx_returns_status` ON `returns` (`status`);

CREATE TABLE `return_items` (
  `id` text PRIMARY KEY NOT NULL,
  `return_id` text NOT NULL,
  `order_item_id` text NOT NULL,
  `quantity_milli` integer NOT NULL,
  `restock` integer DEFAULT 0 NOT NULL,
  `created_at` integer,
  FOREIGN KEY (`return_id`) REFERENCES `returns`(`id`) ON DELETE cascade,
  FOREIGN KEY (`order_item_id`) REFERENCES `order_items`(`id`) ON DELETE cascade
);
CREATE INDEX `idx_return_items_return` ON `return_items` (`return_id`);
CREATE INDEX `idx_return_items_order_item` ON `return_items` (`order_item_id`);
