CREATE TABLE `campaignLgas` (
	`id` int AUTO_INCREMENT NOT NULL,
	`stateId` int NOT NULL,
	`name` varchar(120) NOT NULL,
	`estimatedReach` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `campaignLgas_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `campaignStates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(120) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `campaignStates_id` PRIMARY KEY(`id`),
	CONSTRAINT `campaignStates_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `paymentSettings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`paymentLink` varchar(1024),
	`updatedByAccountId` int,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `paymentSettings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `walletCoupons` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(64) NOT NULL,
	`amount` int NOT NULL,
	`status` enum('active','redeemed','void') NOT NULL DEFAULT 'active',
	`createdByAccountId` int NOT NULL,
	`redeemedByAccountId` int,
	`redeemedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `walletCoupons_id` PRIMARY KEY(`id`),
	CONSTRAINT `walletCoupons_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `walletTransactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`accountId` int NOT NULL,
	`amount` int NOT NULL,
	`type` enum('online_payment','coupon_credit','campaign_debit','admin_adjustment') NOT NULL,
	`status` enum('pending','confirmed','void') NOT NULL DEFAULT 'pending',
	`reference` varchar(128) NOT NULL,
	`note` varchar(280),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `walletTransactions_id` PRIMARY KEY(`id`),
	CONSTRAINT `walletTransactions_reference_unique` UNIQUE(`reference`)
);
--> statement-breakpoint
CREATE TABLE `workspaceCampaigns` (
	`id` int AUTO_INCREMENT NOT NULL,
	`accountId` int NOT NULL,
	`type` enum('SMS','Voice') NOT NULL,
	`stateId` int NOT NULL,
	`lgaId` int NOT NULL,
	`requestedQuantity` int NOT NULL,
	`amount` int NOT NULL,
	`senderId` varchar(32),
	`message` text,
	`dedicatedNumber` enum('yes','no') NOT NULL DEFAULT 'no',
	`audioKey` varchar(512),
	`audioUrl` varchar(1024),
	`audioDurationSeconds` int,
	`paymentStatus` enum('unpaid','pending_online','paid') NOT NULL DEFAULT 'unpaid',
	`reviewStatus` enum('not_submitted','pending_review','approved','rejected') NOT NULL DEFAULT 'not_submitted',
	`deliveryStatus` enum('not_scheduled','scheduled','completed') NOT NULL DEFAULT 'not_scheduled',
	`scheduledFor` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `workspaceCampaigns_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workspaceWallets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`accountId` int NOT NULL,
	`balance` int NOT NULL DEFAULT 0,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `workspaceWallets_id` PRIMARY KEY(`id`),
	CONSTRAINT `workspaceWallets_accountId_unique` UNIQUE(`accountId`)
);
