ALTER TABLE `workspaceNotifications` ADD `priority` enum('standard','important','urgent') DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE `workspaceNotifications` ADD `priority` enum('standard','important','urgent') NOT NULL DEFAULT 'standard';
ALTER TABLE `workspaceNotifications` ADD `actionPath` varchar(120);
