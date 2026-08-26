CREATE TABLE `manualSmsRecipientRecords` (
	`id` int AUTO_INCREMENT NOT NULL,
	`accountId` int NOT NULL,
	`manualSmsCampaignId` int NOT NULL,
	`manualSmsProviderBatchId` int,
	`providerMessageId` varchar(128),
	`recipientMasked` varchar(24) NOT NULL,
	`recipientCiphertext` text NOT NULL,
	`submissionStatus` varchar(40) NOT NULL DEFAULT 'PENDING',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `manualSmsRecipientRecords_id` PRIMARY KEY(`id`),
	CONSTRAINT `manualSmsRecipientRecords_providerMessageId_unique` UNIQUE(`providerMessageId`)
);
--> statement-breakpoint
CREATE TABLE `trainingVideoProgress` (
	`id` int AUTO_INCREMENT NOT NULL,
	`accountId` int NOT NULL,
	`trainingGuidanceId` int NOT NULL,
	`completedAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `trainingVideoProgress_id` PRIMARY KEY(`id`)
);
