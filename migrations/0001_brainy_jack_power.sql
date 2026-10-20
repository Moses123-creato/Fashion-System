PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`business_name` text DEFAULT 'Stockflow',
	`currency` text DEFAULT 'EUR',
	`default_margin` real DEFAULT 30,
	`low_stock_alert` integer DEFAULT true,
	`out_of_stock_alert` integer DEFAULT true,
	`email_daily_report` integer DEFAULT false,
	`updated_at` integer
);
--> statement-breakpoint
INSERT INTO `__new_settings`("id", "business_name", "currency", "default_margin", "low_stock_alert", "out_of_stock_alert", "email_daily_report", "updated_at") SELECT "id", "business_name", "currency", "default_margin", "low_stock_alert", "out_of_stock_alert", "email_daily_report", "updated_at" FROM `settings`;--> statement-breakpoint
DROP TABLE `settings`;--> statement-breakpoint
ALTER TABLE `__new_settings` RENAME TO `settings`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `products` ADD `product_type` text DEFAULT 'finished_good';