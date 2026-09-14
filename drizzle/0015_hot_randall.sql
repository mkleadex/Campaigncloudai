CREATE TABLE `partnerCommissionEarnings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`beneficiaryAccountId` int NOT NULL,
	`customerAccountId` int NOT NULL,
	`workspaceCampaignId` int NOT NULL,
	`sourceAmount` int NOT NULL,
	`commissionPercent` int NOT NULL,
	`amount` int NOT NULL,
	`status` enum('pending','credited','void') NOT NULL DEFAULT 'pending',
	`walletTransactionId` int,
	`creditedAt` timestamp,
	`note` varchar(280),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partnerCommissionEarnings_id` PRIMARY KEY(`id`),
	CONSTRAINT `partnerCommissionEarnings_workspaceCampaignId_unique` UNIQUE(`workspaceCampaignId`),
	CONSTRAINT `partnerCommissionEarnings_walletTransactionId_unique` UNIQUE(`walletTransactionId`)
);
--> statement-breakpoint
CREATE TABLE `partnerCustomerAssignments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`partnerAccountId` int NOT NULL,
	`customerAccountId` int NOT NULL,
	`assignedByAccountId` int NOT NULL,
	`note` varchar(280),
	`assignedAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `partnerCustomerAssignments_id` PRIMARY KEY(`id`),
	CONSTRAINT `partnerCustomerAssignments_customerAccountId_unique` UNIQUE(`customerAccountId`)
);
--> statement-breakpoint
CREATE TABLE `partnerMembershipProfiles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`accountId` int NOT NULL,
	`tier` enum('customer','agent','partner','super_partner') NOT NULL DEFAULT 'customer',
	`status` enum('active','suspended') NOT NULL DEFAULT 'active',
	`tags` text NOT NULL,
	`assignedCustomerViewOverride` enum('inherit','enabled','disabled') NOT NULL DEFAULT 'inherit',
	`commissionPercentOverride` int,
	`updatedByAccountId` int,
	`upgradedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `partnerMembershipProfiles_id` PRIMARY KEY(`id`),
	CONSTRAINT `partnerMembershipProfiles_accountId_unique` UNIQUE(`accountId`)
);
--> statement-breakpoint
CREATE TABLE `partnerProgramAudit` (
	`id` int AUTO_INCREMENT NOT NULL,
	`actorAccountId` int,
	`subjectAccountId` int,
	`action` varchar(80) NOT NULL,
	`detail` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partnerProgramAudit_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `partnerTierSettings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tier` enum('agent','partner','super_partner') NOT NULL,
	`label` varchar(80) NOT NULL,
	`upgradeFee` int NOT NULL,
	`commissionPercent` int NOT NULL DEFAULT 0,
	`active` enum('yes','no') NOT NULL DEFAULT 'yes',
	`allowAssignedCustomerView` enum('yes','no') NOT NULL DEFAULT 'yes',
	`autoCreditCommission` enum('yes','no') NOT NULL DEFAULT 'no',
	`updatedByAccountId` int,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partnerTierSettings_id` PRIMARY KEY(`id`),
	CONSTRAINT `partnerTierSettings_tier_unique` UNIQUE(`tier`)
);
--> statement-breakpoint
ALTER TABLE `walletTransactions` MODIFY COLUMN `type` enum('online_payment','coupon_credit','campaign_debit','manual_sms_debit','manual_sms_refund','partner_upgrade','partner_commission','admin_adjustment') NOT NULL;