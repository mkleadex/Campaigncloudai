CREATE TABLE `trainingVideos` (
	`id` int AUTO_INCREMENT NOT NULL,
	`legacyGuidanceId` int,
	`title` varchar(160) NOT NULL,
	`description` text NOT NULL,
	`sourceType` enum('link','upload') NOT NULL,
	`videoUrl` varchar(1024) NOT NULL,
	`videoStorageKey` varchar(512),
	`thumbnailUrl` varchar(1024),
	`thumbnailStorageKey` varchar(512),
	`active` enum('yes','no') NOT NULL DEFAULT 'no',
	`sortOrder` int NOT NULL DEFAULT 0,
	`updatedByAccountId` int NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `trainingVideos_id` PRIMARY KEY(`id`),
	CONSTRAINT `trainingVideos_legacyGuidanceId_unique` UNIQUE(`legacyGuidanceId`)
);
--> statement-breakpoint
ALTER TABLE `trainingVideoProgress` ADD `trainingVideoId` int;
--> statement-breakpoint
INSERT INTO `trainingVideos` (`legacyGuidanceId`, `title`, `description`, `sourceType`, `videoUrl`, `active`, `sortOrder`, `updatedByAccountId`, `updatedAt`, `createdAt`)
SELECT `id`, `title`, `description`, 'link', `videoUrl`, `active`, 0, `updatedByAccountId`, `updatedAt`, `createdAt`
FROM `trainingGuidance`;
--> statement-breakpoint
UPDATE `trainingVideoProgress` AS `progress`
INNER JOIN `trainingVideos` AS `video` ON `video`.`legacyGuidanceId` = `progress`.`trainingGuidanceId`
SET `progress`.`trainingVideoId` = `video`.`id`;
