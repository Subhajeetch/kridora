ALTER TABLE `notifications` ADD `actor_user_id` text REFERENCES user(id) ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX `notifications_actor_user_idx` ON `notifications` (`actor_user_id`);--> statement-breakpoint
UPDATE `notifications`
SET `actor_user_id` = (
  SELECT `pp`.`user_id`
  FROM `player_profiles` AS `pp`
  WHERE '/user/' || `pp`.`numeric_id` = `notifications`.`followup_link`
  LIMIT 1
)
WHERE `actor_user_id` IS NULL
  AND `reference_type` IN ('friend_request', 'friendship')
  AND `followup_link` LIKE '/user/%'
  AND EXISTS (
    SELECT 1
    FROM `player_profiles` AS `pp`
    WHERE '/user/' || `pp`.`numeric_id` = `notifications`.`followup_link`
  );--> statement-breakpoint
UPDATE `notifications`
SET `image_url` = NULL
WHERE `actor_user_id` IS NOT NULL
  AND `image_url` IS NOT NULL;