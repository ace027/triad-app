CREATE TABLE `personas` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`role_prompt` text NOT NULL,
	`backend` text NOT NULL,
	`model` text NOT NULL,
	`allowed_tools` text DEFAULT '[]' NOT NULL,
	`max_parallel` integer DEFAULT 1 NOT NULL,
	`is_orchestrator` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `personas_name_unique` ON `personas` (`name`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
