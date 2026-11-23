CREATE TABLE `analysis_state` (
	`article_id` integer PRIMARY KEY NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` integer,
	`last_error` text,
	`skipped_reason` text,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `article_classification` (
	`article_id` integer PRIMARY KEY NOT NULL,
	`category_key` text,
	`confidence` real,
	`detected_lang` text,
	`provider_id` text NOT NULL,
	`model_id` text NOT NULL,
	`prompt_version` integer NOT NULL,
	`taxonomy_version` integer NOT NULL,
	`analyzed_at` integer NOT NULL,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `article_override` (
	`article_id` integer PRIMARY KEY NOT NULL,
	`visibility` text,
	`category_key` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `criteria` (
	`id` integer PRIMARY KEY NOT NULL,
	`text` text NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE TABLE `criterion_matches` (
	`article_id` integer NOT NULL,
	`criterion_id` integer NOT NULL,
	`matched` integer NOT NULL,
	`reason` text,
	`provider_id` text NOT NULL,
	`model_id` text NOT NULL,
	`prompt_version` integer NOT NULL,
	`evaluated_at` integer NOT NULL,
	PRIMARY KEY(`article_id`, `criterion_id`),
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`criterion_id`) REFERENCES `criteria`(`id`) ON UPDATE no action ON DELETE no action
);
