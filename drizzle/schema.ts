import { int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Email/password accounts used by CampaignCloud AI workspace access. These are
 * separate from Manus OAuth users so existing product access can persist across
 * ordinary browsers without exposing password material to the client.
 */
export const workspaceAccounts = mysqlTable("workspaceAccounts", {
  id: int("id").autoincrement().primaryKey(),
  fullName: varchar("fullName", { length: 200 }).notNull(),
  organization: varchar("organization", { length: 200 }).notNull(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  phone: varchar("phone", { length: 64 }).notNull(),
  passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  accessStatus: mysqlEnum("accessStatus", ["active", "blocked"]).default("active").notNull(),
  blockedReason: varchar("blockedReason", { length: 280 }),
  blockedAt: timestamp("blockedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

/** Administrator-managed terms for Silver, Gold, and Premium Partner memberships. */
export const partnerTierSettings = mysqlTable("partnerTierSettings", {
  id: int("id").autoincrement().primaryKey(),
  tier: mysqlEnum("tier", ["silver", "gold", "premium"]).notNull().unique(),
  label: varchar("label", { length: 80 }).notNull(),
  upgradeFee: int("upgradeFee").notNull(),
  smsPricePerRecipient: int("smsPricePerRecipient"),
  voicePricePerRecipient: int("voicePricePerRecipient"),
  manualSmsPricePerPage: int("manualSmsPricePerPage"),
  commissionPercent: int("commissionPercent").notNull().default(0),
  active: mysqlEnum("active", ["yes", "no"]).notNull().default("yes"),
  allowAssignedCustomerView: mysqlEnum("allowAssignedCustomerView", ["yes", "no"]).notNull().default("yes"),
  autoCreditCommission: mysqlEnum("autoCreditCommission", ["yes", "no"]).notNull().default("no"),
  updatedByAccountId: int("updatedByAccountId"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** One membership profile per workspace account; application administration remains a separate, protected role. */
export const partnerMembershipProfiles = mysqlTable("partnerMembershipProfiles", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId").notNull().unique(),
  tier: mysqlEnum("tier", ["customer", "silver", "gold", "premium"]).notNull().default("customer"),
  status: mysqlEnum("status", ["active", "suspended"]).notNull().default("active"),
  tags: text("tags").notNull(),
  assignedCustomerViewOverride: mysqlEnum("assignedCustomerViewOverride", ["inherit", "enabled", "disabled"]).notNull().default("inherit"),
  commissionPercentOverride: int("commissionPercentOverride"),
  updatedByAccountId: int("updatedByAccountId"),
  upgradedAt: timestamp("upgradedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** A customer may have one designated programme representative at a time. */
export const partnerCustomerAssignments = mysqlTable("partnerCustomerAssignments", {
  id: int("id").autoincrement().primaryKey(),
  partnerAccountId: int("partnerAccountId").notNull(),
  customerAccountId: int("customerAccountId").notNull().unique(),
  assignedByAccountId: int("assignedByAccountId").notNull(),
  note: varchar("note", { length: 280 }),
  assignedAt: timestamp("assignedAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** One immutable commission decision per approved programme transaction source. */
export const partnerCommissionEarnings = mysqlTable("partnerCommissionEarnings", {
  id: int("id").autoincrement().primaryKey(),
  beneficiaryAccountId: int("beneficiaryAccountId").notNull(),
  customerAccountId: int("customerAccountId").notNull(),
  workspaceCampaignId: int("workspaceCampaignId").notNull().unique(),
  sourceAmount: int("sourceAmount").notNull(),
  commissionPercent: int("commissionPercent").notNull(),
  amount: int("amount").notNull(),
  status: mysqlEnum("status", ["pending", "credited", "void"]).notNull().default("pending"),
  walletTransactionId: int("walletTransactionId").unique(),
  creditedAt: timestamp("creditedAt"),
  note: varchar("note", { length: 280 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Append-only programme administration history for membership, settings, assignments, and earnings decisions. */
export const partnerProgramAudit = mysqlTable("partnerProgramAudit", {
  id: int("id").autoincrement().primaryKey(),
  actorAccountId: int("actorAccountId"),
  subjectAccountId: int("subjectAccountId"),
  action: varchar("action", { length: 80 }).notNull(),
  detail: text("detail"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Persistent in-app notifications created by administrators for one user or all users. */
export const workspaceNotifications = mysqlTable("workspaceNotifications", {
  id: int("id").autoincrement().primaryKey(),
  recipientAccountId: int("recipientAccountId").notNull(),
  title: varchar("title", { length: 140 }).notNull(),
  body: text("body").notNull(),
  type: mysqlEnum("type", ["admin", "payment", "campaign", "account"]).notNull().default("admin"),
  priority: mysqlEnum("priority", ["standard", "important", "urgent"]).notNull().default("standard"),
  actionPath: varchar("actionPath", { length: 120 }),
  readAt: timestamp("readAt"),
  createdByAccountId: int("createdByAccountId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Private support conversations from public visitors or signed-in workspace users. */
export const contactConversations = mysqlTable("contactConversations", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId"),
  fullName: varchar("fullName", { length: 200 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  phone: varchar("phone", { length: 64 }).notNull(),
  source: mysqlEnum("source", ["public", "workspace"]).notNull(),
  status: mysqlEnum("status", ["open", "resolved", "closed"]).notNull().default("open"),
  lastMessageAt: timestamp("lastMessageAt").defaultNow().notNull(),
  lastAdminReplyAt: timestamp("lastAdminReplyAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** Individual messages for a contact conversation. Only its workspace owner and administrators may read them. */
export const contactMessages = mysqlTable("contactMessages", {
  id: int("id").autoincrement().primaryKey(),
  contactConversationId: int("contactConversationId").notNull(),
  senderType: mysqlEnum("senderType", ["visitor", "user", "admin"]).notNull(),
  senderAccountId: int("senderAccountId"),
  body: text("body").notNull(),
  readAt: timestamp("readAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Administrator-controlled dedicated campaign numbers, optionally assigned to a workspace user. */
export const dedicatedCampaignNumbers = mysqlTable("dedicatedCampaignNumbers", {
  id: int("id").autoincrement().primaryKey(),
  number: varchar("number", { length: 32 }).notNull().unique(),
  label: varchar("label", { length: 100 }),
  status: mysqlEnum("status", ["available", "assigned", "inactive"]).notNull().default("available"),
  assignedAccountId: int("assignedAccountId"),
  assignedByAccountId: int("assignedByAccountId"),
  assignedAt: timestamp("assignedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Shared administrator-controlled recipient pricing, with an optional upper range and discount. */
export const campaignPricingTiers = mysqlTable("campaignPricingTiers", {
  id: int("id").autoincrement().primaryKey(),
  label: varchar("label", { length: 100 }).notNull(),
  minQuantity: int("minQuantity").notNull(),
  maxQuantity: int("maxQuantity"),
  pricePerRecipient: int("pricePerRecipient").notNull(),
  discountPercent: int("discountPercent").notNull().default(0),
  status: mysqlEnum("status", ["active", "inactive"]).notNull().default("active"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** Singleton administrator-controlled price for user-supplied-recipient Manual SMS. */
export const manualSmsPricing = mysqlTable("manualSmsPricing", {
  id: int("id").autoincrement().primaryKey(),
  pricePerPage: int("pricePerPage").notNull(),
  status: mysqlEnum("status", ["active", "inactive"]).notNull().default("inactive"),
  updatedByAccountId: int("updatedByAccountId"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Singleton configuration for the project-owned Manual SMS delivery reconciliation job. */
export const manualSmsPollingSettings = mysqlTable("manualSmsPollingSettings", {
  id: int("id").autoincrement().primaryKey(),
  scheduleCronTaskUid: varchar("scheduleCronTaskUid", { length: 65 }).unique(),
  enabled: mysqlEnum("enabled", ["yes", "no"]).notNull().default("yes"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** User-owned reusable filters for privacy-safe Manual SMS CSV reporting. */
export const manualSmsReportPresets = mysqlTable("manualSmsReportPresets", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId").notNull(),
  name: varchar("name", { length: 80 }).notNull(),
  statusFilter: mysqlEnum("statusFilter", ["all", "undelivered", "pending", "delivered"]).notNull().default("all"),
  startDate: varchar("startDate", { length: 10 }),
  endDate: varchar("endDate", { length: 10 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** One durable dashboard-shortcut preference record per workspace user. */
export const dashboardShortcutPreferences = mysqlTable("dashboardShortcutPreferences", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId").notNull().unique(),
  shortcutOrder: text("shortcutOrder").notNull(),
  hiddenShortcutIds: text("hiddenShortcutIds").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** User-created recipient-upload SMS jobs. Raw recipient lists are never persisted here. */
export const manualSmsCampaigns = mysqlTable("manualSmsCampaigns", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId").notNull(),
  senderId: varchar("senderId", { length: 32 }).notNull(),
  message: text("message").notNull(),
  recipientCount: int("recipientCount").notNull(),
  messagePages: int("messagePages").notNull(),
  pricePerPage: int("pricePerPage").notNull(),
  amount: int("amount").notNull(),
  consentConfirmed: mysqlEnum("consentConfirmed", ["yes", "no"]).notNull().default("no"),
  status: mysqlEnum("status", ["processing", "submitted", "partial", "failed", "completed"]).notNull().default("processing"),
  statusDetail: varchar("statusDetail", { length: 280 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** One HollaTags call for up to 500 recipients; recipient phone lists are intentionally not retained. */
export const manualSmsProviderBatches = mysqlTable("manualSmsProviderBatches", {
  id: int("id").autoincrement().primaryKey(),
  manualSmsCampaignId: int("manualSmsCampaignId").notNull(),
  batchIndex: int("batchIndex").notNull(),
  recipientCount: int("recipientCount").notNull(),
  acceptedRecipientCount: int("acceptedRecipientCount").notNull().default(0),
  messageUuid: varchar("messageUuid", { length: 64 }).notNull().unique(),
  callbackToken: varchar("callbackToken", { length: 96 }).notNull().unique(),
  status: mysqlEnum("status", ["pending", "accepted", "failed"]).notNull().default("pending"),
  providerResponse: text("providerResponse"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  submittedAt: timestamp("submittedAt"),
});

/** Encrypted recipient values used only for an owning customer's recipient-level CSV report. */
export const manualSmsRecipientRecords = mysqlTable("manualSmsRecipientRecords", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId").notNull(),
  manualSmsCampaignId: int("manualSmsCampaignId").notNull(),
  manualSmsProviderBatchId: int("manualSmsProviderBatchId"),
  providerMessageId: varchar("providerMessageId", { length: 128 }).unique(),
  recipientMasked: varchar("recipientMasked", { length: 24 }).notNull(),
  recipientLookupHash: varchar("recipientLookupHash", { length: 64 }).notNull(),
  recipientCiphertext: text("recipientCiphertext").notNull(),
  submissionStatus: varchar("submissionStatus", { length: 40 }).notNull().default("PENDING"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** Delivery reports retain only masked recipient identifiers; raw values live encrypted in the owner-scoped record above. */
export const manualSmsDeliveryReports = mysqlTable("manualSmsDeliveryReports", {
  id: int("id").autoincrement().primaryKey(),
  manualSmsProviderBatchId: int("manualSmsProviderBatchId").notNull(),
  providerMessageId: varchar("providerMessageId", { length: 128 }).notNull().unique(),
  recipientMasked: varchar("recipientMasked", { length: 24 }).notNull(),
  status: varchar("status", { length: 40 }).notNull().default("SUBMITTED"),
  statusCode: varchar("statusCode", { length: 40 }),
  operator: varchar("operator", { length: 120 }),
  providerCost: varchar("providerCost", { length: 40 }),
  completedAt: timestamp("completedAt"),
  lastPolledAt: timestamp("lastPolledAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** One immutable, idempotent wallet-refund decision for a provider-confirmed failed delivery report. */
export const manualSmsDeliveryRefunds = mysqlTable("manualSmsDeliveryRefunds", {
  id: int("id").autoincrement().primaryKey(),
  manualSmsCampaignId: int("manualSmsCampaignId").notNull(),
  manualSmsDeliveryReportId: int("manualSmsDeliveryReportId").notNull().unique(),
  accountId: int("accountId").notNull(),
  amount: int("amount").notNull(),
  status: mysqlEnum("status", ["confirmed"]).notNull().default("confirmed"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Opaque, hashed browser sessions for password-based workspace accounts. */
export const workspaceSessions = mysqlTable("workspaceSessions", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId").notNull(),
  tokenHash: varchar("tokenHash", { length: 128 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Shared administrator-managed campaign geography and aggregate reach. */
export const campaignStates = mysqlTable("campaignStates", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 120 }).notNull().unique(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const campaignLgas = mysqlTable("campaignLgas", {
  id: int("id").autoincrement().primaryKey(),
  stateId: int("stateId").notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  estimatedReach: int("estimatedReach").notNull().default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** One account balance per registered workspace. Amounts are stored in naira. */
export const workspaceWallets = mysqlTable("workspaceWallets", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId").notNull().unique(),
  balance: int("balance").notNull().default(0),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const walletTransactions = mysqlTable("walletTransactions", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId").notNull(),
  campaignId: int("campaignId"),
  manualSmsCampaignId: int("manualSmsCampaignId"),
  amount: int("amount").notNull(),
  type: mysqlEnum("type", ["online_payment", "coupon_credit", "campaign_debit", "manual_sms_debit", "manual_sms_refund", "partner_upgrade", "partner_commission", "admin_adjustment"]).notNull(),
  status: mysqlEnum("status", ["pending", "confirmed", "void"]).notNull().default("pending"),
  reference: varchar("reference", { length: 128 }).notNull().unique(),
  provider: varchar("provider", { length: 40 }),
  providerReference: varchar("providerReference", { length: 160 }),
  note: varchar("note", { length: 280 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Immutable delivery trail for provider callbacks and their server-side verification outcome. */
export const paymentWebhookEvents = mysqlTable("paymentWebhookEvents", {
  id: int("id").autoincrement().primaryKey(),
  provider: varchar("provider", { length: 40 }).notNull(),
  providerReference: varchar("providerReference", { length: 160 }),
  eventType: varchar("eventType", { length: 80 }),
  processingStatus: mysqlEnum("processingStatus", ["received", "verified", "rejected", "processed", "ignored"]).notNull(),
  walletTransactionId: int("walletTransactionId"),
  payload: text("payload"),
  verificationPayload: text("verificationPayload"),
  detail: varchar("detail", { length: 280 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Administrator-generated prepaid coupon codes for controlled wallet funding. */
export const walletCoupons = mysqlTable("walletCoupons", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  amount: int("amount").notNull(),
  status: mysqlEnum("status", ["active", "redeemed", "void"]).notNull().default("active"),
  createdByAccountId: int("createdByAccountId").notNull(),
  redeemedByAccountId: int("redeemedByAccountId"),
  redeemedAt: timestamp("redeemedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Singleton configurable payment destination. It never marks a payment paid by itself. */
export const paymentSettings = mysqlTable("paymentSettings", {
  id: int("id").autoincrement().primaryKey(),
  paymentLink: varchar("paymentLink", { length: 1024 }),
  updatedByAccountId: int("updatedByAccountId"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** Legacy singleton administrator-managed campaign guidance retained only to migrate existing content safely. */
export const trainingGuidance = mysqlTable("trainingGuidance", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 160 }).notNull(),
  description: text("description").notNull(),
  videoUrl: varchar("videoUrl", { length: 1024 }).notNull(),
  active: mysqlEnum("active", ["yes", "no"]).notNull().default("no"),
  updatedByAccountId: int("updatedByAccountId").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Administrator-managed library of reusable CampaignCloud AI training videos. */
export const trainingVideos = mysqlTable("trainingVideos", {
  id: int("id").autoincrement().primaryKey(),
  legacyGuidanceId: int("legacyGuidanceId").unique(),
  title: varchar("title", { length: 160 }).notNull(),
  description: text("description").notNull(),
  sourceType: mysqlEnum("sourceType", ["link", "upload"]).notNull(),
  videoUrl: varchar("videoUrl", { length: 1024 }).notNull(),
  videoStorageKey: varchar("videoStorageKey", { length: 512 }),
  thumbnailUrl: varchar("thumbnailUrl", { length: 1024 }),
  thumbnailStorageKey: varchar("thumbnailStorageKey", { length: 512 }),
  active: mysqlEnum("active", ["yes", "no"]).notNull().default("no"),
  sortOrder: int("sortOrder").notNull().default(0),
  updatedByAccountId: int("updatedByAccountId").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** One completed training-video record per customer and published library video. */
export const trainingVideoProgress = mysqlTable("trainingVideoProgress", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId").notNull(),
  trainingGuidanceId: int("trainingGuidanceId").notNull(),
  trainingVideoId: int("trainingVideoId"),
  completedAt: timestamp("completedAt").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** User-submitted campaign requests and optional securely stored voice-recording metadata. */
export const workspaceCampaigns = mysqlTable("workspaceCampaigns", {
  id: int("id").autoincrement().primaryKey(),
  accountId: int("accountId").notNull(),
  type: mysqlEnum("type", ["SMS", "Voice"]).notNull(),
  stateId: int("stateId").notNull(),
  lgaId: int("lgaId").notNull(),
  requestedQuantity: int("requestedQuantity").notNull(),
  amount: int("amount").notNull(),
  senderId: varchar("senderId", { length: 32 }),
  message: text("message"),
  dedicatedNumber: mysqlEnum("dedicatedNumber", ["yes", "no"]).notNull().default("no"),
  dedicatedNumberId: int("dedicatedNumberId"),
  audioKey: varchar("audioKey", { length: 512 }),
  audioUrl: varchar("audioUrl", { length: 1024 }),
  audioDurationSeconds: int("audioDurationSeconds"),
  paymentStatus: mysqlEnum("paymentStatus", ["unpaid", "pending_online", "paid"]).notNull().default("unpaid"),
  reviewStatus: mysqlEnum("reviewStatus", ["not_submitted", "pending_review", "approved", "rejected"]).notNull().default("not_submitted"),
  deliveryStatus: mysqlEnum("deliveryStatus", ["not_scheduled", "scheduled", "completed"]).notNull().default("not_scheduled"),
  scheduledFor: timestamp("scheduledFor"),
  scheduleType: mysqlEnum("scheduleType", ["standard", "urgent"]).notNull().default("standard"),
  urgentReason: varchar("urgentReason", { length: 500 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type WorkspaceAccount = typeof workspaceAccounts.$inferSelect;
export type InsertWorkspaceAccount = typeof workspaceAccounts.$inferInsert;
export type PartnerTierSetting = typeof partnerTierSettings.$inferSelect;
export type PartnerMembershipProfile = typeof partnerMembershipProfiles.$inferSelect;
export type PartnerCustomerAssignment = typeof partnerCustomerAssignments.$inferSelect;
export type PartnerCommissionEarning = typeof partnerCommissionEarnings.$inferSelect;
export type PartnerProgramAuditRecord = typeof partnerProgramAudit.$inferSelect;
export type WorkspaceSession = typeof workspaceSessions.$inferSelect;
export type CampaignState = typeof campaignStates.$inferSelect;
export type CampaignLga = typeof campaignLgas.$inferSelect;
export type WorkspaceWallet = typeof workspaceWallets.$inferSelect;
export type WorkspaceNotification = typeof workspaceNotifications.$inferSelect;
export type DedicatedCampaignNumber = typeof dedicatedCampaignNumbers.$inferSelect;
export type CampaignPricingTier = typeof campaignPricingTiers.$inferSelect;
export type ManualSmsPricing = typeof manualSmsPricing.$inferSelect;
export type ManualSmsPollingSettings = typeof manualSmsPollingSettings.$inferSelect;
export type ManualSmsCampaign = typeof manualSmsCampaigns.$inferSelect;
export type ManualSmsProviderBatch = typeof manualSmsProviderBatches.$inferSelect;
export type ManualSmsRecipientRecord = typeof manualSmsRecipientRecords.$inferSelect;
export type ManualSmsDeliveryReport = typeof manualSmsDeliveryReports.$inferSelect;
export type ManualSmsDeliveryRefund = typeof manualSmsDeliveryRefunds.$inferSelect;
export type WalletTransaction = typeof walletTransactions.$inferSelect;
export type PaymentWebhookEvent = typeof paymentWebhookEvents.$inferSelect;
export type WalletCoupon = typeof walletCoupons.$inferSelect;
export type TrainingGuidance = typeof trainingGuidance.$inferSelect;
export type TrainingVideo = typeof trainingVideos.$inferSelect;
export type TrainingVideoProgress = typeof trainingVideoProgress.$inferSelect;
export type WorkspaceCampaign = typeof workspaceCampaigns.$inferSelect;
