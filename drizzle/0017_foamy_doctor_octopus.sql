ALTER TABLE `partnerMembershipProfiles` MODIFY COLUMN `tier` enum('customer','agent','partner','super_partner','silver','gold','premium') NOT NULL DEFAULT 'customer';--> statement-breakpoint
ALTER TABLE `partnerTierSettings` MODIFY COLUMN `tier` enum('agent','partner','super_partner','silver','gold','premium') NOT NULL;--> statement-breakpoint
UPDATE `partnerTierSettings` SET `tier` = CASE `tier` WHEN 'agent' THEN 'silver' WHEN 'partner' THEN 'gold' WHEN 'super_partner' THEN 'premium' ELSE `tier` END, `label` = CASE `tier` WHEN 'agent' THEN 'Silver Partner' WHEN 'partner' THEN 'Gold Partner' WHEN 'super_partner' THEN 'Premium Partner' ELSE `label` END;--> statement-breakpoint
UPDATE `partnerMembershipProfiles` SET `tier` = CASE `tier` WHEN 'agent' THEN 'silver' WHEN 'partner' THEN 'gold' WHEN 'super_partner' THEN 'premium' ELSE `tier` END;--> statement-breakpoint
ALTER TABLE `partnerMembershipProfiles` MODIFY COLUMN `tier` enum('customer','silver','gold','premium') NOT NULL DEFAULT 'customer';--> statement-breakpoint
ALTER TABLE `partnerTierSettings` MODIFY COLUMN `tier` enum('silver','gold','premium') NOT NULL;--> statement-breakpoint
ALTER TABLE `partnerTierSettings` ADD `smsPricePerRecipient` int;--> statement-breakpoint
ALTER TABLE `partnerTierSettings` ADD `voicePricePerRecipient` int;--> statement-breakpoint
ALTER TABLE `partnerTierSettings` ADD `manualSmsPricePerPage` int;
