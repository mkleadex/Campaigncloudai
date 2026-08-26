CREATE TABLE `manualSmsCampaigns` (
	`id` int AUTO_INCREMENT NOT NULL,
	`accountId` int NOT NULL,
	`senderId` varchar(32) NOT NULL,
	`message` text NOT NULL,
	`recipientCount` int NOT NULL,
	`pricePerRecipient` int NOT NULL,
	`amount` int NOT NULL,
	`consentConfirmed` enum('yes','no') NOT NULL DEFAULT 'no',
	`status` enum('processing','submitted','partial','failed','completed') NOT NULL DEFAULT 'processing',
	`statusDetail` varchar(280),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `manualSmsCampaigns_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `manualSmsDeliveryReports` (
	`id` int AUTO_INCREMENT NOT NULL,
	`manualSmsProviderBatchId` int NOT NULL,
	`providerMessageId` varchar(128) NOT NULL,
	`recipientMasked` varchar(24) NOT NULL,
	`status` varchar(40) NOT NULL DEFAULT 'SUBMITTED',
	`statusCode` varchar(40),
	`operator` varchar(120),
	`providerCost` varchar(40),
	`completedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `manualSmsDeliveryReports_id` PRIMARY KEY(`id`),
	CONSTRAINT `manualSmsDeliveryReports_providerMessageId_unique` UNIQUE(`providerMessageId`)
);
--> statement-breakpoint
CREATE TABLE `manualSmsPricing` (
	`id` int AUTO_INCREMENT NOT NULL,
	`pricePerRecipient` int NOT NULL,
	`status` enum('active','inactive') NOT NULL DEFAULT 'inactive',
	`updatedByAccountId` int,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `manualSmsPricing_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `manualSmsProviderBatches` (
	`id` int AUTO_INCREMENT NOT NULL,
	`manualSmsCampaignId` int NOT NULL,
	`batchIndex` int NOT NULL,
	`recipientCount` int NOT NULL,
	`acceptedRecipientCount` int NOT NULL DEFAULT 0,
	`messageUuid` varchar(64) NOT NULL,
	`callbackToken` varchar(96) NOT NULL,
	`status` enum('pending','accepted','failed') NOT NULL DEFAULT 'pending',
	`providerResponse` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`submittedAt` timestamp,
	CONSTRAINT `manualSmsProviderBatches_id` PRIMARY KEY(`id`),
	CONSTRAINT `manualSmsProviderBatches_messageUuid_unique` UNIQUE(`messageUuid`),
	CONSTRAINT `manualSmsProviderBatches_callbackToken_unique` UNIQUE(`callbackToken`)
);
--> statement-breakpoint
ALTER TABLE `walletTransactions` MODIFY COLUMN `type` enum('online_payment','coupon_credit','campaign_debit','manual_sms_debit','manual_sms_refund','admin_adjustment') NOT NULL;--> statement-breakpoint
ALTER TABLE `walletTransactions` ADD `manualSmsCampaignId` int;