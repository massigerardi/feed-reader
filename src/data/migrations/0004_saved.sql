ALTER TABLE `articles` ADD `is_starred` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `articles` ADD `starred_at` integer;