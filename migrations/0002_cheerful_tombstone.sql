CREATE TABLE `product_media` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`sku` text NOT NULL,
	`kind` text DEFAULT 'image' NOT NULL,
	`visibility` text DEFAULT 'public' NOT NULL,
	`r2_key` text NOT NULL,
	`url` text,
	`content_type` text,
	`size_bytes` integer,
	`position` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer,
	`deleted_at` integer,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_product_media_product` ON `product_media` (`product_id`);--> statement-breakpoint
CREATE INDEX `idx_product_media_sku` ON `product_media` (`sku`);--> statement-breakpoint
CREATE INDEX `idx_product_media_r2_key` ON `product_media` (`r2_key`);