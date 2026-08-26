CREATE TABLE `dedicatedCampaignNumbers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`number` varchar(32) NOT NULL,
	`label` varchar(100),
	`status` enum('available','assigned','inactive') NOT NULL DEFAULT 'available',
	`assignedAccountId` int,
	`assignedByAccountId` int,
	`assignedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `dedicatedCampaignNumbers_id` PRIMARY KEY(`id`),
	CONSTRAINT `dedicatedCampaignNumbers_number_unique` UNIQUE(`number`)
);
--> statement-breakpoint
CREATE TABLE `workspaceNotifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`recipientAccountId` int NOT NULL,
	`title` varchar(140) NOT NULL,
	`body` text NOT NULL,
	`type` enum('admin','payment','campaign','account') NOT NULL DEFAULT 'admin',
	`readAt` timestamp,
	`createdByAccountId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `workspaceNotifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `workspaceAccounts` ADD `accessStatus` enum('active','blocked') DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE `workspaceAccounts` ADD `blockedReason` varchar(280);--> statement-breakpoint
ALTER TABLE `workspaceAccounts` ADD `blockedAt` timestamp;--> statement-breakpoint
ALTER TABLE `workspaceCampaigns` ADD `dedicatedNumberId` int;