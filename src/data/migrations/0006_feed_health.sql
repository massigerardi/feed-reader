ALTER TABLE `feeds` ADD `last_fetched_at` integer;--> statement-breakpoint
ALTER TABLE `feeds` ADD `last_error` text;--> statement-breakpoint
ALTER TABLE `feeds` ADD `last_error_status` integer;--> statement-breakpoint
ALTER TABLE `feeds` ADD `last_new_article_at` integer;