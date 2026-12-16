PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`ingest_cron` text NOT NULL,
	`curate_cron` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_categories`("id", "slug", "name", "ingest_cron", "curate_cron", "created_at") SELECT "id", "slug", "name", "ingest_cron", "curate_cron", "created_at" FROM `categories`;--> statement-breakpoint
DROP TABLE `categories`;--> statement-breakpoint
ALTER TABLE `__new_categories` RENAME TO `categories`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `categories_slug_unique` ON `categories` (`slug`);--> statement-breakpoint
CREATE TABLE `__new_content_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_id` integer NOT NULL,
	`external_id` text NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`summary` text,
	`url` text NOT NULL,
	`author` text,
	`thumbnail_url` text,
	`metadata` text DEFAULT '{}' NOT NULL,
	`embedding` blob,
	`fetched_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`published_at` text,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_content_items`("id", "source_id", "external_id", "type", "title", "summary", "url", "author", "thumbnail_url", "metadata", "embedding", "fetched_at", "published_at") SELECT "id", "source_id", "external_id", "type", "title", "summary", "url", "author", "thumbnail_url", "metadata", "embedding", "fetched_at", "published_at" FROM `content_items`;--> statement-breakpoint
DROP TABLE `content_items`;--> statement-breakpoint
ALTER TABLE `__new_content_items` RENAME TO `content_items`;--> statement-breakpoint
CREATE UNIQUE INDEX `content_source_external` ON `content_items` (`source_id`,`external_id`);--> statement-breakpoint
CREATE TABLE `__new_curated_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`content_item_id` integer NOT NULL,
	`score` real NOT NULL,
	`explanation` text NOT NULL,
	`reason` text DEFAULT 'topic_match' NOT NULL,
	`digest_date` text NOT NULL,
	`position` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`content_item_id`) REFERENCES `content_items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_curated_items`("id", "user_id", "content_item_id", "score", "explanation", "reason", "digest_date", "position", "created_at") SELECT "id", "user_id", "content_item_id", "score", "explanation", "reason", "digest_date", "position", "created_at" FROM `curated_items`;--> statement-breakpoint
DROP TABLE `curated_items`;--> statement-breakpoint
ALTER TABLE `__new_curated_items` RENAME TO `curated_items`;--> statement-breakpoint
CREATE UNIQUE INDEX `curated_unique` ON `curated_items` (`user_id`,`content_item_id`,`digest_date`);--> statement-breakpoint
CREATE TABLE `__new_interactions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`content_item_id` integer NOT NULL,
	`type` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`content_item_id`) REFERENCES `content_items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_interactions`("id", "user_id", "content_item_id", "type", "created_at") SELECT "id", "user_id", "content_item_id", "type", "created_at" FROM `interactions`;--> statement-breakpoint
DROP TABLE `interactions`;--> statement-breakpoint
ALTER TABLE `__new_interactions` RENAME TO `interactions`;--> statement-breakpoint
CREATE UNIQUE INDEX `interaction_state_unique` ON `interactions` (`user_id`,`content_item_id`) WHERE type IN ('save', 'less_like_this');--> statement-breakpoint
CREATE TABLE `__new_sources` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`url` text,
	`config` text DEFAULT '{}' NOT NULL,
	`is_default` integer DEFAULT 0 NOT NULL,
	`vetted` integer DEFAULT 1 NOT NULL,
	`description` text,
	`category` text DEFAULT 'tech',
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_sources`("id", "slug", "name", "type", "url", "config", "is_default", "vetted", "description", "category", "created_at") SELECT "id", "slug", "name", "type", "url", "config", "is_default", "vetted", "description", "category", "created_at" FROM `sources`;--> statement-breakpoint
DROP TABLE `sources`;--> statement-breakpoint
ALTER TABLE `__new_sources` RENAME TO `sources`;--> statement-breakpoint
CREATE UNIQUE INDEX `sources_slug_unique` ON `sources` (`slug`);--> statement-breakpoint
CREATE TABLE `__new_user_preferences` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`topics` text DEFAULT '[]' NOT NULL,
	`content_types` text DEFAULT '[]' NOT NULL,
	`digest_size` integer DEFAULT 20 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_user_preferences`("id", "user_id", "topics", "content_types", "digest_size", "created_at", "updated_at") SELECT "id", "user_id", "topics", "content_types", "digest_size", "created_at", "updated_at" FROM `user_preferences`;--> statement-breakpoint
DROP TABLE `user_preferences`;--> statement-breakpoint
ALTER TABLE `__new_user_preferences` RENAME TO `user_preferences`;--> statement-breakpoint
CREATE TABLE `__new_user_sources` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`source_id` integer NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL,
	`added_by_user` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_user_sources`("id", "user_id", "source_id", "enabled", "added_by_user", "created_at") SELECT "id", "user_id", "source_id", "enabled", "added_by_user", "created_at" FROM `user_sources`;--> statement-breakpoint
DROP TABLE `user_sources`;--> statement-breakpoint
ALTER TABLE `__new_user_sources` RENAME TO `user_sources`;--> statement-breakpoint
CREATE UNIQUE INDEX `user_source_unique` ON `user_sources` (`user_id`,`source_id`);--> statement-breakpoint
CREATE TABLE `__new_users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`name` text,
	`onboarded` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_users`("id", "email", "name", "onboarded", "created_at") SELECT "id", "email", "name", "onboarded", "created_at" FROM `users`;--> statement-breakpoint
DROP TABLE `users`;--> statement-breakpoint
ALTER TABLE `__new_users` RENAME TO `users`;--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);