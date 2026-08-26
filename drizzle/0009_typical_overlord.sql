CREATE TABLE `trainingGuidance` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(160) NOT NULL,
	`description` text NOT NULL,
	`videoUrl` varchar(1024) NOT NULL,
	`active` enum('yes','no') NOT NULL DEFAULT 'no',
	`updatedByAccountId` int NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `trainingGuidance_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `workspaceCampaigns` ADD `scheduleType` enum('standard','urgent') DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE `workspaceCampaigns` ADD `urgentReason` varchar(500);