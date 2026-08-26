CREATE TABLE `campaignPricingTiers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`label` varchar(100) NOT NULL,
	`minQuantity` int NOT NULL,
	`maxQuantity` int,
	`pricePerRecipient` int NOT NULL,
	`discountPercent` int NOT NULL DEFAULT 0,
	`status` enum('active','inactive') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `campaignPricingTiers_id` PRIMARY KEY(`id`)
);
