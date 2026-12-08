CREATE TABLE `friend_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`pair_key` text NOT NULL,
	`sender_id` text NOT NULL,
	`receiver_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`sender_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`receiver_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "friend_requests_no_self" CHECK("friend_requests"."sender_id" <> "friend_requests"."receiver_id"),
	CONSTRAINT "friend_requests_pair_key_non_empty" CHECK(length(trim("friend_requests"."pair_key")) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `friend_requests_pair_key_unique` ON `friend_requests` (`pair_key`);--> statement-breakpoint
CREATE INDEX `friend_requests_receiver_created_idx` ON `friend_requests` (`receiver_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `friend_requests_sender_created_idx` ON `friend_requests` (`sender_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `friend_requests_sender_receiver_unique` ON `friend_requests` (`sender_id`,`receiver_id`);--> statement-breakpoint
CREATE TABLE `friendships` (
	`user_low_id` text NOT NULL,
	`user_high_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_low_id`, `user_high_id`),
	FOREIGN KEY (`user_low_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_high_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "friendships_canonical_order" CHECK("friendships"."user_low_id" < "friendships"."user_high_id")
);
--> statement-breakpoint
CREATE INDEX `friendships_low_created_idx` ON `friendships` (`user_low_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `friendships_high_created_idx` ON `friendships` (`user_high_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `user_blocks` (
	`blocker_id` text NOT NULL,
	`blocked_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`blocker_id`, `blocked_id`),
	FOREIGN KEY (`blocker_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`blocked_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "user_blocks_no_self" CHECK("user_blocks"."blocker_id" <> "user_blocks"."blocked_id")
);
--> statement-breakpoint
CREATE INDEX `user_blocks_blocked_idx` ON `user_blocks` (`blocked_id`);--> statement-breakpoint
CREATE TABLE `user_statuses` (
	`user_id` text PRIMARY KEY NOT NULL,
	`presence_mode` text DEFAULT 'online' NOT NULL,
	`custom_text` text,
	`custom_text_expires_at` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "user_statuses_presence_mode_valid" CHECK("user_statuses"."presence_mode" IN ('online', 'idle', 'offline')),
	CONSTRAINT "user_statuses_custom_text_valid" CHECK("user_statuses"."custom_text" IS NULL OR (length(trim("user_statuses"."custom_text")) > 0 AND length("user_statuses"."custom_text") <= 80)),
	CONSTRAINT "user_statuses_custom_text_expiry_pair" CHECK((("user_statuses"."custom_text" IS NULL AND "user_statuses"."custom_text_expires_at" IS NULL) OR ("user_statuses"."custom_text" IS NOT NULL AND "user_statuses"."custom_text_expires_at" IS NOT NULL)))
);
--> statement-breakpoint
CREATE INDEX `user_statuses_expires_at_idx` ON `user_statuses` (`custom_text_expires_at`);--> statement-breakpoint
CREATE TABLE `conversation_members` (
	`conversation_id` text NOT NULL,
	`user_id` text NOT NULL,
	`is_muted` integer DEFAULT false NOT NULL,
	`joined_at` integer NOT NULL,
	PRIMARY KEY(`conversation_id`, `user_id`),
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `conversation_members_user_idx` ON `conversation_members` (`user_id`,`conversation_id`);--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text DEFAULT 'dm' NOT NULL,
	`dm_pair_key` text NOT NULL,
	`dm_user_low_id` text NOT NULL,
	`dm_user_high_id` text NOT NULL,
	`last_message_id` text,
	`last_message_preview` text,
	`last_message_sender_id` text,
	`last_message_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`dm_user_low_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`dm_user_high_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`last_message_sender_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "conversations_kind_valid" CHECK("conversations"."kind" IN ('dm')),
	CONSTRAINT "conversations_dm_canonical_order" CHECK("conversations"."dm_user_low_id" < "conversations"."dm_user_high_id"),
	CONSTRAINT "conversations_dm_pair_key_non_empty" CHECK(length(trim("conversations"."dm_pair_key")) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conversations_dm_pair_key_unique` ON `conversations` (`dm_pair_key`);--> statement-breakpoint
CREATE INDEX `conversations_low_idx` ON `conversations` (`dm_user_low_id`);--> statement-breakpoint
CREATE INDEX `conversations_high_idx` ON `conversations` (`dm_user_high_id`);--> statement-breakpoint
CREATE INDEX `conversations_last_message_at_idx` ON `conversations` (`last_message_at`);--> statement-breakpoint
CREATE TABLE `message_reactions` (
	`message_id` text NOT NULL,
	`user_id` text NOT NULL,
	`emoji` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`message_id`, `user_id`, `emoji`),
	FOREIGN KEY (`message_id`) REFERENCES `messages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "message_reactions_emoji_valid" CHECK(length("message_reactions"."emoji") >= 1 AND length("message_reactions"."emoji") <= 32)
);
--> statement-breakpoint
CREATE INDEX `message_reactions_message_emoji_idx` ON `message_reactions` (`message_id`,`emoji`);--> statement-breakpoint
CREATE INDEX `message_reactions_user_idx` ON `message_reactions` (`user_id`);--> statement-breakpoint
CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`sender_id` text NOT NULL,
	`kind` text DEFAULT 'text' NOT NULL,
	`body` text NOT NULL,
	`client_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sender_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "messages_kind_valid" CHECK("messages"."kind" IN ('text')),
	CONSTRAINT "messages_body_valid" CHECK(length(trim("messages"."body")) > 0 AND length("messages"."body") <= 2000)
);
--> statement-breakpoint
CREATE INDEX `messages_conversation_created_id_idx` ON `messages` (`conversation_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `messages_sender_idx` ON `messages` (`sender_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `messages_sender_client_id_unique` ON `messages` (`sender_id`,`client_id`);