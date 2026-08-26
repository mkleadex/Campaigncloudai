CREATE TABLE `dashboardShortcutPreferences` (
	`id` int AUTO_INCREMENT NOT NULL,
	`accountId` int NOT NULL,
	`shortcutOrder` text NOT NULL,
	`hiddenShortcutIds` text NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `dashboardShortcutPreferences_id` PRIMARY KEY(`id`),
	CONSTRAINT `dashboardShortcutPreferences_accountId_unique` UNIQUE(`accountId`)
);
--> statement-breakpoint
CREATE TABLE `manualSmsReportPresets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`accountId` int NOT NULL,
	`name` varchar(80) NOT NULL,
	`statusFilter` enum('all','undelivered','pending','delivered') NOT NULL DEFAULT 'all',
	`startDate` varchar(10),
	`endDate` varchar(10),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `manualSmsReportPresets_id` PRIMARY KEY(`id`)
);
