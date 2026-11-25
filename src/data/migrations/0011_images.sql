CREATE TABLE `image_cache` (
	`url` text NOT NULL,
	`kind` text NOT NULL,
	`data_uri` text,
	`bytes` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`fetched_at` integer NOT NULL,
	`last_used_at` integer NOT NULL,
	PRIMARY KEY(`url`, `kind`)
);
--> statement-breakpoint
CREATE INDEX `idx_image_cache_last_used` ON `image_cache` (`last_used_at`);