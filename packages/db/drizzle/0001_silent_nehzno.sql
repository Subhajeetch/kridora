CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`category` text DEFAULT 'system' NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`more_info` text,
	`followup_link` text,
	`action_buttons` text DEFAULT '[]' NOT NULL,
	`acted_button_id` text,
	`acted_at` integer,
	`is_read` integer DEFAULT false NOT NULL,
	`read_at` integer,
	`icon` text,
	`image_url` text,
	`badge_text` text,
	`idempotency_key` text,
	`reference_type` text,
	`reference_id` text,
	`metadata` text DEFAULT '{}' NOT NULL,
	`expires_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "notifications_title_non_empty" CHECK(length(trim("notifications"."title")) > 0),
	CONSTRAINT "notifications_message_non_empty" CHECK(length(trim("notifications"."message")) > 0),
	CONSTRAINT "notifications_max_action_buttons" CHECK(json_array_length("notifications"."action_buttons") <= 2),
	CONSTRAINT "notifications_followup_or_actions_exclusive" CHECK(NOT ("notifications"."followup_link" IS NOT NULL AND json_array_length("notifications"."action_buttons") > 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_idempotency_key_unique` ON `notifications` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `notifications_user_created_id_idx` ON `notifications` (`user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `notifications_user_unread_idx` ON `notifications` (`user_id`,`is_read`);