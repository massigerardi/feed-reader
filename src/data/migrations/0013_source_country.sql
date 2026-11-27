ALTER TABLE `article_classification` ADD `source_country` text;--> statement-breakpoint
ALTER TABLE `feeds` ADD `language` text;--> statement-breakpoint
ALTER TABLE `feeds` ADD `source_country` text;--> statement-breakpoint
ALTER TABLE `feeds` ADD `source_country_chosen` integer DEFAULT false NOT NULL;