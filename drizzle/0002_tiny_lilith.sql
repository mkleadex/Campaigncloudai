CREATE TABLE `paymentWebhookEvents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`provider` varchar(40) NOT NULL,
	`providerReference` varchar(160),
	`eventType` varchar(80),
	`processingStatus` enum('received','verified','rejected','processed','ignored') NOT NULL,
	`walletTransactionId` int,
	`payload` text,
	`verificationPayload` text,
	`detail` varchar(280),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `paymentWebhookEvents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `walletTransactions` ADD `campaignId` int;--> statement-breakpoint
ALTER TABLE `walletTransactions` ADD `provider` varchar(40);--> statement-breakpoint
ALTER TABLE `walletTransactions` ADD `providerReference` varchar(160);