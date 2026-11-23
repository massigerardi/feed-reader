CREATE TABLE `article_content` (
	`article_id` integer PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`html` text,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `articles` (
	`id` integer PRIMARY KEY NOT NULL,
	`feed_id` integer NOT NULL,
	`identity_key` text NOT NULL,
	`guid` text,
	`link` text,
	`title` text NOT NULL,
	`author` text,
	`summary` text,
	`published_at` integer,
	`fetched_at` integer NOT NULL,
	FOREIGN KEY (`feed_id`) REFERENCES `feeds`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_articles_published_at` ON `articles` (`published_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `articles_feed_id_identity_key_unique` ON `articles` (`feed_id`,`identity_key`);--> statement-breakpoint
CREATE TABLE `feeds` (
	`id` integer PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`url_key` text NOT NULL,
	`title` text NOT NULL,
	`site_url` text,
	`favicon` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `feeds_url_key_unique` ON `feeds` (`url_key`);