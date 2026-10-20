CREATE TABLE `media_blobs` (
	`media_id` text PRIMARY KEY NOT NULL,
	`data` blob NOT NULL,
	`size_bytes` integer NOT NULL,
	`created_at` integer,
	FOREIGN KEY (`media_id`) REFERENCES `product_media`(`id`) ON UPDATE no action ON DELETE cascade
);
