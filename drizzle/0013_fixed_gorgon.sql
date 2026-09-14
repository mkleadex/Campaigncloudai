CREATE TABLE `manualSmsDeliveryRefunds` (
	`id` int AUTO_INCREMENT NOT NULL,
	`manualSmsCampaignId` int NOT NULL,
	`manualSmsDeliveryReportId` int NOT NULL,
	`accountId` int NOT NULL,
	`amount` int NOT NULL,
	`status` enum('confirmed') NOT NULL DEFAULT 'confirmed',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `manualSmsDeliveryRefunds_id` PRIMARY KEY(`id`),
	CONSTRAINT `manualSmsDeliveryRefunds_manualSmsDeliveryReportId_unique` UNIQUE(`manualSmsDeliveryReportId`)
);
