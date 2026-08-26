ALTER TABLE `manualSmsCampaigns` RENAME COLUMN `pricePerRecipient` TO `pricePerPage`;--> statement-breakpoint
ALTER TABLE `manualSmsPricing` RENAME COLUMN `pricePerRecipient` TO `pricePerPage`;--> statement-breakpoint
ALTER TABLE `manualSmsCampaigns` ADD `messagePages` int NOT NULL DEFAULT 1;
