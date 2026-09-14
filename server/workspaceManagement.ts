/**
 * Shared CampaignCloud AI operations. All mutable records live in the database
 * so administrator changes are reflected for every signed-in workspace user.
 */
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { campaignLgas, campaignPricingTiers, campaignStates, contactConversations, contactMessages, dashboardShortcutPreferences, dedicatedCampaignNumbers, manualSmsCampaigns, manualSmsDeliveryRefunds, manualSmsDeliveryReports, manualSmsPricing, manualSmsProviderBatches, manualSmsRecipientRecords, manualSmsReportPresets, paymentSettings, paymentWebhookEvents, trainingGuidance, trainingVideoProgress, trainingVideos, walletCoupons, walletTransactions, workspaceAccounts, workspaceCampaigns, workspaceNotifications, workspaceSessions, workspaceWallets } from "../drizzle/schema";
import { getDb, getWorkspaceAccountForSession } from "./db";
import { storagePut } from "./storage";
import { hashSessionToken, WORKSPACE_SESSION_COOKIE } from "./workspaceAuth";
import { publicProcedure, router } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";
import { createBolddCheckout, newBolddReference } from "./bolddPayments";
import { getManualSmsPricing, pollManualSmsDeliveryReports, submitManualSmsCampaign } from "./manualSms";
import { decryptManualSmsRecipient } from "./manualSmsRecipientCrypto";
import { assignCustomerToPartner, assignedCustomerViewsForPartner, bootstrapPartnerProgram, creditPartnerCommission, partnerProgrammeForAccount, partnerProgramAdminDashboard, recordPartnerCommissionForPaidCampaign, savePartnerTierSetting, setPartnerMembershipByAdmin, unassignCustomerFromPartner, upgradePartnerMembership } from "./partnerProgram";

const campaignKind = z.enum(["SMS", "Voice"]);
const paymentStatus = z.enum(["unpaid", "pending_online", "paid"]);
const reviewStatus = z.enum(["not_submitted", "pending_review", "approved", "rejected"]);
const deliveryStatus = z.enum(["not_scheduled", "scheduled", "completed"]);
const campaignScheduleType = z.enum(["standard", "urgent"]);
const storedAudioUrl = z.string().regex(/^\/manus-storage\/workspace-audio\/\d+\//, "Audio must be a stored workspace recording.");
const reportPresetStatus = z.enum(["all", "undelivered", "pending", "delivered"]);
const reportPresetDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid report date.").nullable().optional();
const contactStatus = z.enum(["open", "resolved", "closed"]);
const contactPhone = z.string().trim().min(7, "Enter a valid contact phone number.").max(64).regex(/^[+()\-\s\d]+$/, "Enter a valid contact phone number.");
const contactMessageBody = z.string().trim().min(10, "Write a message of at least 10 characters.").max(4_000, "Keep your message under 4,000 characters.");
const DASHBOARD_SHORTCUT_IDS = ["new-sms", "manual-sms", "manual-sms-history", "new-voice", "campaigns", "wallet", "transactions", "how-to", "contact", "partner-program"] as const;
const dashboardShortcutId = z.enum(DASHBOARD_SHORTCUT_IDS);
const trainingVideoUploadTypes = z.enum(["video/mp4", "video/webm", "video/ogg", "video/quicktime"]);
const trainingThumbnailUploadTypes = z.enum(["image/jpeg", "image/png", "image/webp"]);
const storedTrainingVideoUrl = z.string().regex(/^\/manus-storage\/training-library\/\d+\/videos\//, "Video must be a stored training-library upload.");
const storedTrainingThumbnailUrl = z.string().regex(/^\/manus-storage\/training-library\/\d+\/thumbnails\//, "Thumbnail must be a stored training-library upload.");
const partnerMembershipTier = z.enum(["customer", "agent", "partner", "super_partner"]);
const upgradeablePartnerTier = z.enum(["agent", "partner", "super_partner"]);
const partnerProfileStatus = z.enum(["active", "suspended"]);
const partnerViewOverride = z.enum(["inherit", "enabled", "disabled"]);
const partnerTags = z.array(z.string().trim().min(2).max(40)).max(8);
export const STANDARD_CAMPAIGN_LEAD_MS = 48 * 60 * 60 * 1_000;

const DEFAULT_GEOGRAPHY = [
  { name: "Lagos", lgas: [{ name: "Ikeja", estimatedReach: 20000 }, { name: "Surulere", estimatedReach: 18000 }] },
  { name: "Federal Capital Territory", lgas: [{ name: "Abuja Municipal", estimatedReach: 25000 }] },
] as const;

function cookieValue(cookieHeader: string | undefined, name: string) {
  return cookieHeader?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

async function accountForRequest(ctx: TrpcContext) {
  const token = cookieValue(ctx.req.headers.cookie, WORKSPACE_SESSION_COOKIE);
  if (!token) throw new TRPCError({ code: "UNAUTHORIZED", message: "Please sign in to continue." });
  const account = await getWorkspaceAccountForSession(hashSessionToken(decodeURIComponent(token)));
  if (!account) throw new TRPCError({ code: "UNAUTHORIZED", message: "Your session has expired. Please sign in again." });
  if (account.accessStatus === "blocked") throw new TRPCError({ code: "FORBIDDEN", message: "This workspace has been blocked. Contact CampaignCloud AI support for assistance." });
  return account;
}

async function adminForRequest(ctx: TrpcContext) {
  const account = await accountForRequest(ctx);
  if (account.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Administrator access is required." });
  return account;
}

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The workspace database is unavailable." });
  return db;
}

async function ensureWallet(accountId: number) {
  const db = await dbOrThrow();
  await db.insert(workspaceWallets).values({ accountId, balance: 0 }).onDuplicateKeyUpdate({ set: { accountId } });
  const wallet = await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, accountId)).limit(1);
  return wallet[0]!;
}

function normalizedShortcutPreferences(orderInput: string[], hiddenInput: string[]) {
  const order = Array.from(new Set(orderInput.filter((id): id is typeof DASHBOARD_SHORTCUT_IDS[number] => DASHBOARD_SHORTCUT_IDS.includes(id as typeof DASHBOARD_SHORTCUT_IDS[number]))));
  const hiddenIds = Array.from(new Set(hiddenInput.filter((id): id is typeof DASHBOARD_SHORTCUT_IDS[number] => DASHBOARD_SHORTCUT_IDS.includes(id as typeof DASHBOARD_SHORTCUT_IDS[number]))));
  return { order: [...order, ...DASHBOARD_SHORTCUT_IDS.filter((id) => !order.includes(id))], hiddenIds };
}

function storedShortcutList(value: string) {
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) && parsed.every((entry) => typeof entry === "string") ? parsed : []; } catch { return []; }
}

async function shortcutPreferencesFor(accountId: number) {
  const db = await dbOrThrow();
  const row = await db.select().from(dashboardShortcutPreferences).where(eq(dashboardShortcutPreferences.accountId, accountId)).limit(1);
  return row[0] ? normalizedShortcutPreferences(storedShortcutList(row[0].shortcutOrder), storedShortcutList(row[0].hiddenShortcutIds)) : normalizedShortcutPreferences([...DASHBOARD_SHORTCUT_IDS], []);
}

const DEFAULT_PRICING = [
  { label: "Starter reach", minQuantity: 1, maxQuantity: 4_999, pricePerRecipient: 100, discountPercent: 0 },
  { label: "Community reach", minQuantity: 5_000, maxQuantity: 19_999, pricePerRecipient: 95, discountPercent: 0 },
  { label: "Regional reach", minQuantity: 20_000, maxQuantity: 49_999, pricePerRecipient: 85, discountPercent: 0 },
  { label: "High-volume reach", minQuantity: 50_000, maxQuantity: null, pricePerRecipient: 80, discountPercent: 0 },
] as const;

async function bootstrapPricing() {
  const db = await dbOrThrow();
  const current = await db.select().from(campaignPricingTiers).limit(1);
  if (current.length) return;
  await db.insert(campaignPricingTiers).values(DEFAULT_PRICING.map((tier) => ({ ...tier, status: "active" as const })));
}

async function pricingRows(activeOnly = false) {
  const db = await dbOrThrow();
  const rows = activeOnly ? await db.select().from(campaignPricingTiers).where(eq(campaignPricingTiers.status, "active")).orderBy(campaignPricingTiers.minQuantity) : await db.select().from(campaignPricingTiers).orderBy(campaignPricingTiers.minQuantity);
  return rows;
}

export function effectiveTierRate(tier: { pricePerRecipient: number; discountPercent: number }) {
  return Math.round(tier.pricePerRecipient * (100 - tier.discountPercent) / 100);
}

async function pricingForQuantity(quantity: number) {
  await bootstrapPricing();
  const tier = (await pricingRows(true)).find((item) => quantity >= item.minQuantity && (item.maxQuantity === null || quantity <= item.maxQuantity));
  if (!tier) throw new TRPCError({ code: "BAD_REQUEST", message: "No active administrator pricing tier covers this campaign quantity." });
  const effectiveRate = effectiveTierRate(tier);
  return { tier, effectiveRate };
}

export function hasActivePricingOverlap(input: { minQuantity: number; maxQuantity: number | null }, rows: Array<{ id: number | string; minQuantity: number; maxQuantity: number | null; status: "active" | "inactive" }>, excludingId?: number) {
  const candidateMax = input.maxQuantity ?? Number.MAX_SAFE_INTEGER;
  return rows.some((tier) => Number(tier.id) !== Number(excludingId) && tier.status === "active" && input.minQuantity <= (tier.maxQuantity ?? Number.MAX_SAFE_INTEGER) && tier.minQuantity <= candidateMax);
}

export function wouldRemoveLastActivePricingTier(status: "active" | "inactive", activeTierCount: number) {
  return status === "active" && activeTierCount <= 1;
}

async function assertPricingRange(input: { minQuantity: number; maxQuantity: number | null }, excludingId?: number) {
  const rows = await pricingRows();
  const overlaps = hasActivePricingOverlap(input, rows, excludingId);
  if (overlaps) throw new TRPCError({ code: "BAD_REQUEST", message: "Active pricing tiers cannot overlap. Adjust the quantity range first." });
}

function campaignReference(id: number) {
  return `CC-${String(id).padStart(6, "0")}`;
}

function managementReference(prefix: string) {
  return `${prefix}-${randomBytes(8).toString("hex").toUpperCase()}`;
}

export function validateCampaignSchedule(input: { scheduledFor: string; urgentRequest: boolean; urgentReason?: string }, now = new Date()) {
  const scheduledFor = new Date(input.scheduledFor);
  if (Number.isNaN(scheduledFor.getTime())) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a valid campaign delivery date and time." });
  if (scheduledFor.getTime() <= now.getTime()) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a future campaign delivery date and time." });
  const urgentReason = input.urgentReason?.trim() ?? "";
  if (input.urgentRequest) {
    if (urgentReason.length < 10) throw new TRPCError({ code: "BAD_REQUEST", message: "Briefly explain why this urgent request needs same-day handling." });
    return { scheduledFor, scheduleType: "urgent" as const, urgentReason };
  }
  if (scheduledFor.getTime() < now.getTime() + STANDARD_CAMPAIGN_LEAD_MS) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Standard campaigns must be scheduled at least 48 hours in advance. Use the urgent request option if same-day handling is needed." });
  }
  return { scheduledFor, scheduleType: "standard" as const, urgentReason: null };
}

export function normalizeTrainingVideoUrl(value: string) {
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid HTTPS video link." }); }
  if (url.protocol !== "https:" || url.username || url.password) throw new TRPCError({ code: "BAD_REQUEST", message: "Use a secure HTTPS video link." });
  const host = url.hostname.toLowerCase();
  const videoId = (candidate: string | null) => candidate && /^[A-Za-z0-9_-]{6,32}$/.test(candidate) ? candidate : null;
  if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)) {
    const candidate = url.pathname === "/watch" ? url.searchParams.get("v") : url.pathname.split("/").filter(Boolean).at(-1) ?? null;
    const id = videoId(candidate);
    if (!id) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a complete YouTube video link." });
    return `https://www.youtube.com/embed/${id}`;
  }
  if (host === "youtu.be") {
    const id = videoId(url.pathname.split("/").filter(Boolean)[0] ?? null);
    if (!id) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a complete YouTube video link." });
    return `https://www.youtube.com/embed/${id}`;
  }
  if (["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(host)) {
    const id = url.pathname.split("/").filter(Boolean).find((part) => /^\d{1,20}$/.test(part));
    if (!id) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a complete Vimeo video link." });
    return `https://player.vimeo.com/video/${id}`;
  }
  return url.toString();
}

async function createNotification(input: { recipientAccountId: number; title: string; body: string; type: "admin" | "payment" | "campaign" | "account"; createdByAccountId?: number | null }) {
  const db = await dbOrThrow();
  await db.insert(workspaceNotifications).values(input);
}

async function contactConversationsWithMessages(conversations: Array<typeof contactConversations.$inferSelect>) {
  if (!conversations.length) return [];
  const db = await dbOrThrow();
  const conversationIds = conversations.map((conversation) => conversation.id);
  const messages = await db.select().from(contactMessages).where(inArray(contactMessages.contactConversationId, conversationIds)).orderBy(contactMessages.createdAt);
  return conversations.map((conversation) => ({ ...conversation, messages: messages.filter((message) => message.contactConversationId === conversation.id) }));
}

async function contactConversationsForAccount(accountId: number) {
  const db = await dbOrThrow();
  const conversations = await db.select().from(contactConversations).where(eq(contactConversations.accountId, accountId)).orderBy(desc(contactConversations.lastMessageAt)).limit(100);
  return contactConversationsWithMessages(conversations);
}

async function contactConversationsForAdmin() {
  const db = await dbOrThrow();
  const conversations = await db.select().from(contactConversations).orderBy(desc(contactConversations.lastMessageAt)).limit(200);
  return contactConversationsWithMessages(conversations);
}

async function notifyAdministratorsOfContact(conversation: { id: number; fullName: string; source: "public" | "workspace" }) {
  const db = await dbOrThrow();
  const administrators = await db.select({ id: workspaceAccounts.id }).from(workspaceAccounts).where(and(eq(workspaceAccounts.role, "admin"), eq(workspaceAccounts.accessStatus, "active")));
  if (!administrators.length) return;
  await db.insert(workspaceNotifications).values(administrators.map((administrator) => ({ recipientAccountId: administrator.id, title: "New Contact Us message", body: `${conversation.fullName} sent a ${conversation.source === "workspace" ? "workspace" : "website"} contact message. Open Contact Us in the administrator console to reply.`, type: "admin" as const })));
}

async function accountByIdentifier(identifier: string) {
  const db = await dbOrThrow();
  const value = identifier.trim();
  const accounts = await db.select().from(workspaceAccounts).where(or(eq(workspaceAccounts.email, value.toLowerCase()), eq(workspaceAccounts.phone, value))).limit(1);
  return accounts[0] ?? null;
}

function requestOrigin(ctx: TrpcContext) {
  const forwarded = ctx.req.headers["x-forwarded-proto"];
  const protocol = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0] || ctx.req.protocol || "https";
  const host = ctx.req.get("host");
  if (!host) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to establish the payment return address." });
  return `${protocol}://${host}`;
}

async function geographyRows() {
  const db = await dbOrThrow();
  const states = await db.select().from(campaignStates).orderBy(campaignStates.name);
  const lgas = await db.select().from(campaignLgas).orderBy(campaignLgas.name);
  return states.map((state) => ({ ...state, lgas: lgas.filter((lga) => lga.stateId === state.id) }));
}

async function bootstrapGeography() {
  const db = await dbOrThrow();
  const current = await db.select().from(campaignStates).limit(1);
  if (current.length) return;
  for (const state of DEFAULT_GEOGRAPHY) {
    const result = await db.insert(campaignStates).values({ name: state.name });
    const stateId = Number(result[0].insertId);
    await db.insert(campaignLgas).values(state.lgas.map((lga) => ({ stateId, name: lga.name, estimatedReach: lga.estimatedReach })));
  }
}

async function paymentLink() {
  const db = await dbOrThrow();
  const setting = await db.select().from(paymentSettings).orderBy(desc(paymentSettings.updatedAt)).limit(1);
  return setting[0]?.paymentLink ?? null;
}

async function latestTrainingGuidance(includeInactive = false) {
  const db = await dbOrThrow();
  const row = (await db.select().from(trainingGuidance).orderBy(desc(trainingGuidance.updatedAt)).limit(1))[0] ?? null;
  return row && (includeInactive || row.active === "yes") ? row : null;
}

async function trainingVideosForAccount(accountId: number) {
  const db = await dbOrThrow();
  const [videos, progressRows] = await Promise.all([
    db.select().from(trainingVideos).where(eq(trainingVideos.active, "yes")).orderBy(trainingVideos.sortOrder, desc(trainingVideos.updatedAt)),
    db.select().from(trainingVideoProgress).where(eq(trainingVideoProgress.accountId, accountId)),
  ]);
  return videos.map((video) => ({ ...video, completedAt: progressRows.find((progress) => progress.trainingVideoId === video.id)?.completedAt ?? null }));
}

async function trainingVideosForAdmin() {
  const db = await dbOrThrow();
  return db.select().from(trainingVideos).orderBy(trainingVideos.sortOrder, desc(trainingVideos.updatedAt));
}

function uploadBytes(dataUrl: string, maximumBytes: number, message: string) {
  const base64 = dataUrl.includes(",") ? dataUrl.slice(dataUrl.indexOf(",") + 1) : dataUrl;
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length || bytes.length > maximumBytes) throw new TRPCError({ code: "BAD_REQUEST", message });
  return bytes;
}

function storedTrainingAssetBelongsToAdmin(url: string, key: string, adminId: number, kind: "videos" | "thumbnails") {
  return key.startsWith(`training-library/${adminId}/${kind}/`) && url.includes(key);
}

async function campaignsFor(accountId: number, all = false) {
  const db = await dbOrThrow();
  const rows = all ? await db.select().from(workspaceCampaigns).orderBy(desc(workspaceCampaigns.createdAt)) : await db.select().from(workspaceCampaigns).where(eq(workspaceCampaigns.accountId, accountId)).orderBy(desc(workspaceCampaigns.createdAt));
  const states = await db.select().from(campaignStates);
  const lgas = await db.select().from(campaignLgas);
  const accounts = all ? await db.select({ id: workspaceAccounts.id, fullName: workspaceAccounts.fullName, email: workspaceAccounts.email }).from(workspaceAccounts) : [];
  const numbers = await db.select().from(dedicatedCampaignNumbers);
  return rows.map((row) => ({
    ...row,
    reference: campaignReference(row.id),
    stateName: states.find((state) => state.id === row.stateId)?.name ?? "Removed state",
    lgaName: lgas.find((lga) => lga.id === row.lgaId)?.name ?? "Removed local government",
    dedicatedNumberValue: row.dedicatedNumberId ? numbers.find((number) => number.id === row.dedicatedNumberId)?.number ?? "Assigned number removed" : null,
    account: all ? accounts.find((account) => account.id === row.accountId) ?? null : undefined,
  }));
}

async function manualSmsSummariesFor(accountId: number, all = false) {
  const db = await dbOrThrow();
  const rows = all ? await db.select().from(manualSmsCampaigns).orderBy(desc(manualSmsCampaigns.createdAt)).limit(200) : await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.accountId, accountId)).orderBy(desc(manualSmsCampaigns.createdAt)).limit(100);
  const [batches, reports, deliveryRefunds, refundTransactions, accounts] = await Promise.all([
    db.select().from(manualSmsProviderBatches),
    db.select().from(manualSmsDeliveryReports),
    db.select().from(manualSmsDeliveryRefunds),
    db.select().from(walletTransactions).where(and(eq(walletTransactions.type, "manual_sms_refund"), eq(walletTransactions.status, "confirmed"))),
    all ? db.select({ id: workspaceAccounts.id, fullName: workspaceAccounts.fullName, email: workspaceAccounts.email }).from(workspaceAccounts) : Promise.resolve([]),
  ]);
  return rows.map((campaign) => {
    const campaignBatches = batches.filter((batch) => batch.manualSmsCampaignId === campaign.id);
    const batchIds = campaignBatches.map((batch) => batch.id);
    const campaignReports = reports.filter((report) => batchIds.includes(report.manualSmsProviderBatchId));
    const campaignRefunds = refundTransactions.filter((transaction) => transaction.manualSmsCampaignId === campaign.id);
    const deliveryFailureRefundAmount = deliveryRefunds.filter((refund) => refund.manualSmsCampaignId === campaign.id).reduce((total, refund) => total + refund.amount, 0);
    const refundedAmount = campaignRefunds.reduce((total, refund) => total + refund.amount, 0);
    return {
      id: campaign.id,
      senderId: campaign.senderId,
      ...(all ? {} : { message: campaign.message }),
      recipientCount: campaign.recipientCount,
      messagePages: campaign.messagePages,
      pricePerPage: campaign.pricePerPage,
      amount: campaign.amount,
      refundedAmount,
      deliveryFailureRefundAmount,
      netChargedAmount: Math.max(0, campaign.amount - refundedAmount),
      status: campaign.status,
      statusDetail: campaign.statusDetail,
      createdAt: campaign.createdAt,
      acceptedCount: campaignBatches.reduce((total, batch) => total + batch.acceptedRecipientCount, 0),
      deliveredCount: campaignReports.filter((report) => report.status === "DELIVRD").length,
      reportCount: campaignReports.length,
      ...(all ? {} : {
        providerBatches: campaignBatches.map((batch) => ({ batchIndex: batch.batchIndex, recipientCount: batch.recipientCount, acceptedRecipientCount: batch.acceptedRecipientCount, status: batch.status, submittedAt: batch.submittedAt })),
        deliveryReports: campaignReports.map((report) => ({ recipientMasked: report.recipientMasked, status: report.status, statusCode: report.statusCode, operator: report.operator, providerCost: report.providerCost, completedAt: report.completedAt, lastPolledAt: report.lastPolledAt })),
      }),
      ...(all ? { account: accounts.find((account) => account.id === campaign.accountId) ?? null } : {}),
    };
  });
}

async function manualSmsRecipientExportFor(accountId: number, input: { campaignId?: number; startDate?: string; endDate?: string }) {
  const db = await dbOrThrow();
  const campaignRows = await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.accountId, accountId)).orderBy(desc(manualSmsCampaigns.createdAt));
  const start = input.startDate ? new Date(`${input.startDate}T00:00:00.000Z`) : null;
  const end = input.endDate ? new Date(`${input.endDate}T23:59:59.999Z`) : null;
  const eligibleCampaigns = campaignRows.filter((campaign) => (!input.campaignId || campaign.id === input.campaignId) && (!start || campaign.createdAt >= start) && (!end || campaign.createdAt <= end));
  const campaignIds = eligibleCampaigns.map((campaign) => campaign.id);
  if (!campaignIds.length) return { rows: [], legacyCampaignCount: 0 };
  const [recipientRows, reports] = await Promise.all([
    db.select().from(manualSmsRecipientRecords).where(and(eq(manualSmsRecipientRecords.accountId, accountId), inArray(manualSmsRecipientRecords.manualSmsCampaignId, campaignIds))),
    db.select().from(manualSmsDeliveryReports),
  ]);
  const recipientCampaignIds = new Set(recipientRows.map((row) => row.manualSmsCampaignId));
  return {
    rows: recipientRows.map((record) => {
      const campaign = eligibleCampaigns.find((item) => item.id === record.manualSmsCampaignId)!;
      const report = record.providerMessageId ? reports.find((item) => item.providerMessageId === record.providerMessageId) ?? null : null;
      return { campaignId: campaign.id, createdAt: campaign.createdAt, senderId: campaign.senderId, campaignStatus: campaign.status, recipient: decryptManualSmsRecipient(record.recipientCiphertext), submissionStatus: record.submissionStatus, deliveryStatus: report?.status ?? "", statusCode: report?.statusCode ?? "", operator: report?.operator ?? "", providerCost: report?.providerCost ?? "", completedAt: report?.completedAt ?? null };
    }),
    legacyCampaignCount: eligibleCampaigns.filter((campaign) => !recipientCampaignIds.has(campaign.id)).length,
  };
}

async function walletFundingSummary() {
  const db = await dbOrThrow();
  const [accounts, wallets, transactions] = await Promise.all([
    db.select({ id: workspaceAccounts.id, fullName: workspaceAccounts.fullName, organization: workspaceAccounts.organization, email: workspaceAccounts.email, phone: workspaceAccounts.phone, accessStatus: workspaceAccounts.accessStatus, createdAt: workspaceAccounts.createdAt }).from(workspaceAccounts).orderBy(desc(workspaceAccounts.createdAt)),
    db.select().from(workspaceWallets),
    db.select().from(walletTransactions).where(eq(walletTransactions.status, "confirmed")).orderBy(desc(walletTransactions.createdAt)),
  ]);
  const isFunding = (transaction: typeof transactions[number]) => transaction.amount > 0 && ["online_payment", "coupon_credit", "admin_adjustment"].includes(transaction.type);
  const users = accounts.map((account) => {
    const accountTransactions = transactions.filter((transaction) => transaction.accountId === account.id);
    const funding = accountTransactions.filter(isFunding);
    const byType = (type: "online_payment" | "coupon_credit" | "admin_adjustment") => funding.filter((transaction) => transaction.type === type).reduce((total, transaction) => total + transaction.amount, 0);
    const totalFunding = funding.reduce((total, transaction) => total + transaction.amount, 0);
    const totalSpend = accountTransactions.filter((transaction) => transaction.amount < 0).reduce((total, transaction) => total + Math.abs(transaction.amount), 0);
    const lastFunding = funding[0] ?? null;
    return { account, balance: wallets.find((wallet) => wallet.accountId === account.id)?.balance ?? 0, totalFunding, onlineFunding: byType("online_payment"), couponFunding: byType("coupon_credit"), administratorFunding: byType("admin_adjustment"), totalSpend, fundingCount: funding.length, lastFunding: lastFunding ? { amount: lastFunding.amount, type: lastFunding.type, createdAt: lastFunding.createdAt } : null };
  });
  const recentFundings = transactions.filter(isFunding).slice(0, 100).map((transaction) => ({ id: transaction.id, account: accounts.find((account) => account.id === transaction.accountId) ?? null, amount: transaction.amount, type: transaction.type, note: transaction.note, provider: transaction.provider, reference: transaction.reference, createdAt: transaction.createdAt }));
  return { totals: { registeredUsers: users.length, walletBalance: users.reduce((total, user) => total + user.balance, 0), totalFunding: users.reduce((total, user) => total + user.totalFunding, 0), onlineFunding: users.reduce((total, user) => total + user.onlineFunding, 0), couponFunding: users.reduce((total, user) => total + user.couponFunding, 0), administratorFunding: users.reduce((total, user) => total + user.administratorFunding, 0) }, users, recentFundings };
}

export const workspaceManagementRouter = router({
  bootstrap: publicProcedure.mutation(async ({ ctx }) => {
    await accountForRequest(ctx);
    await bootstrapGeography();
    await bootstrapPricing();
    await bootstrapPartnerProgram();
    return { success: true };
  }),
  overview: publicProcedure.query(async ({ ctx }) => {
    const account = await accountForRequest(ctx);
    await bootstrapGeography();
    await bootstrapPricing();
    await bootstrapPartnerProgram();
    const wallet = await ensureWallet(account.id);
    const [geography, campaigns, transactions, link, notifications, dedicatedNumbers, pricingTiers, manualSmsPricingRow, manualSmsCampaigns, reportPresets, shortcutPreferences, trainingLibrary, contactConversations, partnerProgram, assignedCustomers] = await Promise.all([
      geographyRows(),
      campaignsFor(account.id),
      (await dbOrThrow()).select().from(walletTransactions).where(eq(walletTransactions.accountId, account.id)).orderBy(desc(walletTransactions.createdAt)).limit(25),
      paymentLink(),
      (await dbOrThrow()).select().from(workspaceNotifications).where(eq(workspaceNotifications.recipientAccountId, account.id)).orderBy(desc(workspaceNotifications.createdAt)).limit(50),
      (await dbOrThrow()).select().from(dedicatedCampaignNumbers).where(and(eq(dedicatedCampaignNumbers.assignedAccountId, account.id), eq(dedicatedCampaignNumbers.status, "assigned"))).orderBy(desc(dedicatedCampaignNumbers.createdAt)),
      pricingRows(true),
      getManualSmsPricing(),
      manualSmsSummariesFor(account.id),
      (await dbOrThrow()).select().from(manualSmsReportPresets).where(eq(manualSmsReportPresets.accountId, account.id)).orderBy(desc(manualSmsReportPresets.updatedAt)).limit(30),
      shortcutPreferencesFor(account.id),
      trainingVideosForAccount(account.id),
      contactConversationsForAccount(account.id),
      partnerProgrammeForAccount(account.id),
      assignedCustomerViewsForPartner(account.id),
    ]);
    return { geography, campaigns, transactions, paymentLink: link, wallet, notifications, dedicatedNumbers, pricingTiers, manualSmsPricing: manualSmsPricingRow, manualSmsCampaigns, reportPresets, shortcutPreferences, trainingVideos: trainingLibrary, contactConversations, partnerProgram, assignedCustomers, profile: { fullName: account.fullName, organization: account.organization, email: account.email, phone: account.phone, role: account.role, accessStatus: account.accessStatus } };
  }),
  updateProfile: publicProcedure.input(z.object({ organization: z.string().trim().max(200) })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    const organization = input.organization || "Individual workspace";
    await db.update(workspaceAccounts).set({ organization }).where(eq(workspaceAccounts.id, account.id));
    return { organization };
  }),
  createCampaign: publicProcedure.input(z.object({ type: campaignKind, stateId: z.number().int().positive(), lgaId: z.number().int().positive(), requestedQuantity: z.number().int().positive(), senderId: z.string().trim().max(32).optional(), message: z.string().trim().max(1600).optional(), dedicatedNumber: z.boolean().optional(), requestDedicatedNumber: z.boolean().optional(), dedicatedNumberId: z.number().int().positive().optional(), scheduledFor: z.string().datetime(), urgentRequest: z.boolean().default(false), urgentReason: z.string().trim().max(500).optional(), audioKey: z.string().max(512).optional(), audioUrl: z.union([z.string().url().max(1024), storedAudioUrl.max(1024)]).optional(), audioDurationSeconds: z.number().int().min(1).max(30).optional() })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    const lga = await db.select().from(campaignLgas).where(and(eq(campaignLgas.id, input.lgaId), eq(campaignLgas.stateId, input.stateId))).limit(1);
    if (!lga[0]) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose an active state and local government." });
    if (input.requestedQuantity > lga[0].estimatedReach) throw new TRPCError({ code: "BAD_REQUEST", message: "The requested quantity exceeds the configured aggregate reach." });
    if (input.type === "SMS" && !input.senderId) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a sender ID before submitting an SMS campaign." });
    if (input.type === "SMS" && !input.message) throw new TRPCError({ code: "BAD_REQUEST", message: "Write a message before submitting an SMS campaign." });
    const schedule = validateCampaignSchedule(input);
    if (input.type === "Voice" && (!input.audioKey || !input.audioUrl || !input.audioDurationSeconds)) throw new TRPCError({ code: "BAD_REQUEST", message: "Upload a voice recording of 30 seconds or less before submitting a Voice campaign." });
    if (input.type === "Voice" && (!input.audioKey?.startsWith(`workspace-audio/${account.id}/`) || !input.audioUrl?.includes(input.audioKey))) throw new TRPCError({ code: "BAD_REQUEST", message: "The uploaded voice recording does not belong to this workspace." });
    const requestDedicatedNumber = input.requestDedicatedNumber ?? input.dedicatedNumber ?? false;
    let assignedNumberId: number | null = null;
    if (input.dedicatedNumberId) {
      if (input.type !== "Voice") throw new TRPCError({ code: "BAD_REQUEST", message: "Dedicated campaign numbers are available only for Voice campaigns." });
      const assigned = await db.select().from(dedicatedCampaignNumbers).where(and(eq(dedicatedCampaignNumbers.id, input.dedicatedNumberId), eq(dedicatedCampaignNumbers.assignedAccountId, account.id), eq(dedicatedCampaignNumbers.status, "assigned"))).limit(1);
      if (!assigned[0]) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose an active dedicated number assigned to this workspace." });
      assignedNumberId = assigned[0].id;
    }
    if (assignedNumberId && requestDedicatedNumber) throw new TRPCError({ code: "BAD_REQUEST", message: "Select an assigned number or request a new number, not both." });
    const pricing = await pricingForQuantity(input.requestedQuantity);
    const amount = input.requestedQuantity * pricing.effectiveRate + (input.type === "Voice" && requestDedicatedNumber ? 95_000 : 0);
    const result = await db.insert(workspaceCampaigns).values({ accountId: account.id, type: input.type, stateId: input.stateId, lgaId: input.lgaId, requestedQuantity: input.requestedQuantity, amount, senderId: input.senderId || null, message: input.message || null, dedicatedNumber: requestDedicatedNumber ? "yes" : "no", dedicatedNumberId: assignedNumberId, scheduledFor: schedule.scheduledFor, scheduleType: schedule.scheduleType, urgentReason: schedule.urgentReason, audioKey: input.audioKey || null, audioUrl: input.audioUrl || null, audioDurationSeconds: input.audioDurationSeconds ?? null, paymentStatus: "unpaid", reviewStatus: "not_submitted", deliveryStatus: "not_scheduled" });
    return { id: Number(result[0].insertId), amount, rate: pricing.effectiveRate, pricingTierId: pricing.tier.id, paymentStatus: "unpaid" as const };
  }),
  cancelUnpaidCampaign: publicProcedure.input(z.object({ campaignId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    const campaign = (await db.select().from(workspaceCampaigns).where(and(eq(workspaceCampaigns.id, input.campaignId), eq(workspaceCampaigns.accountId, account.id))).limit(1))[0];
    if (!campaign) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign request not found." });
    if (campaign.paymentStatus !== "unpaid" || campaign.reviewStatus !== "not_submitted" || campaign.deliveryStatus !== "not_scheduled") throw new TRPCError({ code: "BAD_REQUEST", message: "Only unpaid campaign requests that have not entered review or delivery can be cancelled." });
    await db.delete(workspaceCampaigns).where(and(eq(workspaceCampaigns.id, campaign.id), eq(workspaceCampaigns.accountId, account.id), eq(workspaceCampaigns.paymentStatus, "unpaid"), eq(workspaceCampaigns.reviewStatus, "not_submitted"), eq(workspaceCampaigns.deliveryStatus, "not_scheduled")));
    return { success: true };
  }),
  uploadVoice: publicProcedure.input(z.object({ fileName: z.string().trim().min(1).max(180), contentType: z.enum(["audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4", "audio/webm"]), dataUrl: z.string().min(30).max(20_000_000), durationSeconds: z.number().int().min(1).max(30) })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const base64 = input.dataUrl.includes(",") ? input.dataUrl.slice(input.dataUrl.indexOf(",") + 1) : input.dataUrl;
    const bytes = Buffer.from(base64, "base64");
    if (!bytes.length || bytes.length > 12 * 1024 * 1024) throw new TRPCError({ code: "BAD_REQUEST", message: "Upload an audio file smaller than 12 MB." });
    const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const stored = await storagePut(`workspace-audio/${account.id}/${Date.now()}-${safeName}`, bytes, input.contentType);
    return { ...stored, durationSeconds: input.durationSeconds };
  }),
  uploadTrainingVideo: publicProcedure.input(z.object({ fileName: z.string().trim().min(1).max(180), contentType: trainingVideoUploadTypes, dataUrl: z.string().min(30).max(36_000_000) })).mutation(async ({ ctx, input }) => {
    const admin = await adminForRequest(ctx);
    const bytes = uploadBytes(input.dataUrl, 25 * 1024 * 1024, "Upload a training video smaller than 25 MB.");
    const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    return storagePut(`training-library/${admin.id}/videos/${Date.now()}-${safeName}`, bytes, input.contentType);
  }),
  uploadTrainingThumbnail: publicProcedure.input(z.object({ fileName: z.string().trim().min(1).max(180), contentType: trainingThumbnailUploadTypes, dataUrl: z.string().min(30).max(8_000_000) })).mutation(async ({ ctx, input }) => {
    const admin = await adminForRequest(ctx);
    const bytes = uploadBytes(input.dataUrl, 5 * 1024 * 1024, "Upload a thumbnail image smaller than 5 MB.");
    const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    return storagePut(`training-library/${admin.id}/thumbnails/${Date.now()}-${safeName}`, bytes, input.contentType);
  }),
  payCampaignFromWallet: publicProcedure.input(z.object({ campaignId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    const campaign = await db.select().from(workspaceCampaigns).where(and(eq(workspaceCampaigns.id, input.campaignId), eq(workspaceCampaigns.accountId, account.id))).limit(1);
    if (!campaign[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign request not found." });
    if (campaign[0].paymentStatus === "paid") throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign has already been paid." });
    if (campaign[0].paymentStatus === "pending_online") throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign is awaiting Boldd payment verification. Please wait before choosing another payment method." });
    const wallet = await ensureWallet(account.id);
    if (wallet.balance < campaign[0].amount) throw new TRPCError({ code: "BAD_REQUEST", message: "Your wallet balance is too low. Fund the wallet or redeem a coupon first." });
    await db.update(workspaceWallets).set({ balance: wallet.balance - campaign[0].amount }).where(eq(workspaceWallets.accountId, account.id));
    await db.update(workspaceCampaigns).set({ paymentStatus: "paid", reviewStatus: "pending_review" }).where(eq(workspaceCampaigns.id, input.campaignId));
    await db.insert(walletTransactions).values({ accountId: account.id, amount: -campaign[0].amount, type: "campaign_debit", status: "confirmed", reference: `CMP-${campaignReference(campaign[0].id)}`, note: `Payment for ${campaignReference(campaign[0].id)}` });
    await recordPartnerCommissionForPaidCampaign(campaign[0].id).catch((error: unknown) => console.error("[Partner commission] wallet-payment record failed", error));
    return { success: true };
  }),
  partnerProgramme: publicProcedure.query(async ({ ctx }) => {
    const account = await accountForRequest(ctx);
    return partnerProgrammeForAccount(account.id);
  }),
  upgradePartnerMembership: publicProcedure.input(z.object({ targetTier: upgradeablePartnerTier })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    try {
      return await upgradePartnerMembership({ accountId: account.id, targetTier: input.targetTier });
    } catch (error) {
      throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "The membership upgrade could not be completed." });
    }
  }),
  assignedCustomerViews: publicProcedure.query(async ({ ctx }) => {
    const account = await accountForRequest(ctx);
    return assignedCustomerViewsForPartner(account.id);
  }),
  createOnlinePaymentIntent: publicProcedure.input(z.object({ amount: z.number().int().positive().max(50_000_000).optional(), campaignId: z.number().int().positive().optional() }).refine((input) => Boolean(input.campaignId || input.amount), { message: "Enter an amount or choose a campaign to pay." })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const link = await paymentLink();
    if (!link) throw new TRPCError({ code: "BAD_REQUEST", message: "Online funding is not configured yet. Contact the administrator for a payment link or coupon." });
    const db = await dbOrThrow();
    const campaign = input.campaignId ? (await db.select().from(workspaceCampaigns).where(and(eq(workspaceCampaigns.id, input.campaignId), eq(workspaceCampaigns.accountId, account.id))).limit(1))[0] : null;
    if (input.campaignId && !campaign) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign request not found." });
    if (campaign?.paymentStatus === "paid") throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign has already been paid." });
    if (campaign?.paymentStatus === "pending_online") throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign is already awaiting payment confirmation." });
    const amount = campaign?.amount ?? input.amount!;
    const reference = newBolddReference();
    const checkout = await createBolddCheckout({ fullName: account.fullName, email: account.email, phone: account.phone, amount, reference, redirectUrl: `${requestOrigin(ctx)}/dashboard/${campaign ? "campaigns" : "wallet"}?payment=return` }).catch((error: unknown) => { throw new TRPCError({ code: "BAD_GATEWAY", message: error instanceof Error ? error.message : "Unable to begin the secure Boldd checkout." }); });
    await ensureWallet(account.id);
    await db.insert(walletTransactions).values({ accountId: account.id, campaignId: campaign?.id ?? null, amount, type: "online_payment", status: "pending", reference, provider: "boldd", providerReference: checkout.providerReference, note: campaign ? `Awaiting Boldd payment for ${campaignReference(campaign.id)}` : "Awaiting Boldd wallet funding confirmation" });
    if (campaign) await db.update(workspaceCampaigns).set({ paymentStatus: "pending_online" }).where(eq(workspaceCampaigns.id, campaign.id));
    return { reference, checkoutUrl: checkout.checkoutUrl };
  }),
  redeemCoupon: publicProcedure.input(z.object({ code: z.string().trim().min(4).max(64) })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    const coupon = await db.select().from(walletCoupons).where(eq(walletCoupons.code, input.code.trim().toUpperCase())).limit(1);
    if (!coupon[0] || coupon[0].status !== "active") throw new TRPCError({ code: "BAD_REQUEST", message: "This coupon is invalid, redeemed, or no longer active." });
    const wallet = await ensureWallet(account.id);
    await db.update(walletCoupons).set({ status: "redeemed", redeemedByAccountId: account.id, redeemedAt: new Date() }).where(eq(walletCoupons.id, coupon[0].id));
    await db.update(workspaceWallets).set({ balance: wallet.balance + coupon[0].amount }).where(eq(workspaceWallets.accountId, account.id));
    await db.insert(walletTransactions).values({ accountId: account.id, amount: coupon[0].amount, type: "coupon_credit", status: "confirmed", reference: `CPN-${coupon[0].code}`, note: "Coupon wallet funding" });
    return { amount: coupon[0].amount };
  }),
  submitManualSms: publicProcedure.input(z.object({ recipients: z.string().min(8).max(200_000), senderId: z.string().trim().min(1).max(32), message: z.string().trim().min(1).max(905), consentConfirmed: z.literal(true) })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    try {
      return await submitManualSmsCampaign({ accountId: account.id, recipientsInput: input.recipients, senderId: input.senderId, message: input.message, origin: requestOrigin(ctx) });
    } catch (error) {
      throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Manual SMS could not be submitted." });
    }
  }),
  refreshManualSmsDelivery: publicProcedure.input(z.object({ campaignId: z.number().int().positive().optional() })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    try {
      return await pollManualSmsDeliveryReports({ accountId: account.id, campaignId: input.campaignId, limit: 25 });
    } catch (error) {
      throw new TRPCError({ code: "BAD_GATEWAY", message: error instanceof Error ? error.message : "Manual SMS delivery status could not be refreshed." });
    }
  }),
  manualSmsRecipientExport: publicProcedure.input(z.object({ campaignId: z.number().int().positive().optional(), startDate: reportPresetDate, endDate: reportPresetDate }).refine((input) => !input.startDate || !input.endDate || input.startDate <= input.endDate, { message: "Report start date cannot be after the end date." })).query(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    return manualSmsRecipientExportFor(account.id, { campaignId: input.campaignId, startDate: input.startDate ?? undefined, endDate: input.endDate ?? undefined });
  }),
  markTrainingGuidanceComplete: publicProcedure.input(z.object({ guidanceId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const guidance = await latestTrainingGuidance();
    if (!guidance || guidance.id !== input.guidanceId) throw new TRPCError({ code: "NOT_FOUND", message: "This training video is no longer active." });
    const db = await dbOrThrow();
    const existing = (await db.select().from(trainingVideoProgress).where(and(eq(trainingVideoProgress.accountId, account.id), eq(trainingVideoProgress.trainingGuidanceId, guidance.id))).limit(1))[0];
    if (!existing) await db.insert(trainingVideoProgress).values({ accountId: account.id, trainingGuidanceId: guidance.id });
    return { completedAt: existing?.completedAt ?? new Date() };
  }),
  markTrainingVideoComplete: publicProcedure.input(z.object({ videoId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    const video = (await db.select().from(trainingVideos).where(and(eq(trainingVideos.id, input.videoId), eq(trainingVideos.active, "yes"))).limit(1))[0];
    if (!video) throw new TRPCError({ code: "NOT_FOUND", message: "This training video is no longer available." });
    const existing = (await db.select().from(trainingVideoProgress).where(and(eq(trainingVideoProgress.accountId, account.id), eq(trainingVideoProgress.trainingVideoId, video.id))).limit(1))[0];
    if (!existing) await db.insert(trainingVideoProgress).values({ accountId: account.id, trainingGuidanceId: video.legacyGuidanceId ?? 0, trainingVideoId: video.id });
    return { completedAt: existing?.completedAt ?? new Date() };
  }),
  saveManualSmsReportPreset: publicProcedure.input(z.object({ presetId: z.number().int().positive().optional(), name: z.string().trim().min(2).max(80), statusFilter: reportPresetStatus, startDate: reportPresetDate, endDate: reportPresetDate }).refine((input) => !input.startDate || !input.endDate || input.startDate <= input.endDate, { message: "Report start date cannot be after the end date." })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    const values = { name: input.name, statusFilter: input.statusFilter, startDate: input.startDate ?? null, endDate: input.endDate ?? null };
    if (input.presetId) {
      const existing = await db.select().from(manualSmsReportPresets).where(and(eq(manualSmsReportPresets.id, input.presetId), eq(manualSmsReportPresets.accountId, account.id))).limit(1);
      if (!existing[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Report preset not found." });
      await db.update(manualSmsReportPresets).set(values).where(eq(manualSmsReportPresets.id, input.presetId));
      return { id: input.presetId };
    }
    const result = await db.insert(manualSmsReportPresets).values({ accountId: account.id, ...values });
    return { id: Number(result[0].insertId) };
  }),
  deleteManualSmsReportPreset: publicProcedure.input(z.object({ presetId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx); const db = await dbOrThrow();
    await db.delete(manualSmsReportPresets).where(and(eq(manualSmsReportPresets.id, input.presetId), eq(manualSmsReportPresets.accountId, account.id)));
    return { success: true };
  }),
  updateDashboardShortcutPreferences: publicProcedure.input(z.object({ order: z.array(dashboardShortcutId).max(DASHBOARD_SHORTCUT_IDS.length), hiddenIds: z.array(dashboardShortcutId).max(DASHBOARD_SHORTCUT_IDS.length) })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx); const db = await dbOrThrow(); const preferences = normalizedShortcutPreferences(input.order, input.hiddenIds);
    await db.insert(dashboardShortcutPreferences).values({ accountId: account.id, shortcutOrder: JSON.stringify(preferences.order), hiddenShortcutIds: JSON.stringify(preferences.hiddenIds) }).onDuplicateKeyUpdate({ set: { shortcutOrder: JSON.stringify(preferences.order), hiddenShortcutIds: JSON.stringify(preferences.hiddenIds) } });
    return preferences;
  }),
  submitPublicContactMessage: publicProcedure.input(z.object({ fullName: z.string().trim().min(2, "Enter your full name.").max(200), email: z.string().trim().email("Enter a valid email address.").max(320), phone: contactPhone, message: contactMessageBody })).mutation(async ({ input }) => {
    const db = await dbOrThrow();
    const now = new Date();
    const result = await db.insert(contactConversations).values({ fullName: input.fullName, email: input.email.toLowerCase(), phone: input.phone, source: "public", status: "open", lastMessageAt: now });
    const conversationId = Number(result[0].insertId);
    await db.insert(contactMessages).values({ contactConversationId: conversationId, senderType: "visitor", body: input.message });
    await notifyAdministratorsOfContact({ id: conversationId, fullName: input.fullName, source: "public" });
    return { conversationId };
  }),
  submitWorkspaceContactMessage: publicProcedure.input(z.object({ phone: contactPhone, message: contactMessageBody, conversationId: z.number().int().positive().optional() })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    const now = new Date();
    if (input.conversationId) {
      const existing = (await db.select().from(contactConversations).where(and(eq(contactConversations.id, input.conversationId), eq(contactConversations.accountId, account.id))).limit(1))[0];
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Contact conversation not found." });
      if (existing.status === "closed") throw new TRPCError({ code: "BAD_REQUEST", message: "This contact conversation is closed. Start a new message if you still need help." });
      await db.transaction(async (tx) => {
        await tx.insert(contactMessages).values({ contactConversationId: existing.id, senderType: "user", senderAccountId: account.id, body: input.message });
        await tx.update(contactConversations).set({ phone: input.phone, status: "open", lastMessageAt: now }).where(eq(contactConversations.id, existing.id));
      });
      await notifyAdministratorsOfContact({ id: existing.id, fullName: account.fullName, source: "workspace" });
      return { conversationId: existing.id };
    }
    const result = await db.insert(contactConversations).values({ accountId: account.id, fullName: account.fullName, email: account.email, phone: input.phone, source: "workspace", status: "open", lastMessageAt: now });
    const conversationId = Number(result[0].insertId);
    await db.insert(contactMessages).values({ contactConversationId: conversationId, senderType: "user", senderAccountId: account.id, body: input.message });
    await notifyAdministratorsOfContact({ id: conversationId, fullName: account.fullName, source: "workspace" });
    return { conversationId };
  }),
  contactConversations: publicProcedure.query(async ({ ctx }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    const conversations = await contactConversationsForAccount(account.id);
    const conversationIds = conversations.map((conversation) => conversation.id);
    if (conversationIds.length) await db.update(contactMessages).set({ readAt: new Date() }).where(and(inArray(contactMessages.contactConversationId, conversationIds), eq(contactMessages.senderType, "admin"), sql`${contactMessages.readAt} IS NULL`));
    return conversations;
  }),
  notifications: publicProcedure.query(async ({ ctx }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    return db.select().from(workspaceNotifications).where(eq(workspaceNotifications.recipientAccountId, account.id)).orderBy(desc(workspaceNotifications.createdAt)).limit(100);
  }),
  markNotificationRead: publicProcedure.input(z.object({ notificationId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    await db.update(workspaceNotifications).set({ readAt: new Date() }).where(and(eq(workspaceNotifications.id, input.notificationId), eq(workspaceNotifications.recipientAccountId, account.id)));
    return { success: true };
  }),
  markAllNotificationsRead: publicProcedure.mutation(async ({ ctx }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    await db.update(workspaceNotifications).set({ readAt: new Date() }).where(and(eq(workspaceNotifications.recipientAccountId, account.id), sql`${workspaceNotifications.readAt} IS NULL`));
    return { success: true };
  }),
  admin: router({
    dashboard: publicProcedure.query(async ({ ctx }) => {
      await adminForRequest(ctx);
      await bootstrapGeography();
      await bootstrapPricing();
      await bootstrapPartnerProgram();
      const db = await dbOrThrow();
      const [users, geography, campaigns, coupons, setting, numbers, pricingTiers, manualSmsPricingRow, manualSmsCampaigns, trainingLibrary, contactConversations, partnerProgram] = await Promise.all([
        db.select({ id: workspaceAccounts.id, fullName: workspaceAccounts.fullName, organization: workspaceAccounts.organization, email: workspaceAccounts.email, phone: workspaceAccounts.phone, role: workspaceAccounts.role, accessStatus: workspaceAccounts.accessStatus, blockedReason: workspaceAccounts.blockedReason, createdAt: workspaceAccounts.createdAt, lastSignedIn: workspaceAccounts.lastSignedIn }).from(workspaceAccounts).orderBy(desc(workspaceAccounts.createdAt)),
        geographyRows(),
        campaignsFor(0, true),
        db.select().from(walletCoupons).orderBy(desc(walletCoupons.createdAt)).limit(30),
        db.select().from(paymentSettings).orderBy(desc(paymentSettings.updatedAt)).limit(1),
        db.select().from(dedicatedCampaignNumbers).orderBy(desc(dedicatedCampaignNumbers.createdAt)),
        pricingRows(),
        getManualSmsPricing(),
        manualSmsSummariesFor(0, true),
        trainingVideosForAdmin(),
        contactConversationsForAdmin(),
        partnerProgramAdminDashboard(),
      ]);
      return { users, geography, campaigns, coupons, dedicatedNumbers: numbers, pricingTiers, manualSmsPricing: manualSmsPricingRow, manualSmsCampaigns, trainingVideos: trainingLibrary, contactConversations, partnerProgram, paymentLink: setting[0]?.paymentLink ?? "" };
    }),
    savePartnerTierSetting: publicProcedure.input(z.object({ tier: upgradeablePartnerTier, label: z.string().trim().min(2).max(80), upgradeFee: z.number().int().min(0).max(50_000_000), commissionPercent: z.number().int().min(0).max(100), active: z.enum(["yes", "no"]), allowAssignedCustomerView: z.enum(["yes", "no"]), autoCreditCommission: z.enum(["yes", "no"]) })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      await savePartnerTierSetting({ actorAccountId: admin.id, ...input });
      return { success: true };
    }),
    setPartnerMembership: publicProcedure.input(z.object({ accountId: z.number().int().positive(), tier: partnerMembershipTier, status: partnerProfileStatus, tags: partnerTags, assignedCustomerViewOverride: partnerViewOverride, commissionPercentOverride: z.number().int().min(0).max(100).nullable().optional() })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      if (input.accountId === admin.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Your administrator access is separate from programme membership and cannot be changed here." });
      try {
        return await setPartnerMembershipByAdmin({ actorAccountId: admin.id, ...input });
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "The programme membership could not be updated." });
      }
    }),
    assignCustomerToPartner: publicProcedure.input(z.object({ customerAccountId: z.number().int().positive(), partnerAccountId: z.number().int().positive(), note: z.string().trim().max(280).optional() })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      try {
        return await assignCustomerToPartner({ actorAccountId: admin.id, ...input });
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "The customer assignment could not be saved." });
      }
    }),
    unassignCustomerFromPartner: publicProcedure.input(z.object({ customerAccountId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      return unassignCustomerFromPartner({ actorAccountId: admin.id, customerAccountId: input.customerAccountId });
    }),
    creditPartnerCommission: publicProcedure.input(z.object({ earningId: z.number().int().positive(), note: z.string().trim().min(3).max(280).optional() })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      try {
        const result = await creditPartnerCommission({ earningId: input.earningId, actorAccountId: admin.id, note: input.note });
        return { success: true, credited: result.credited };
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "The commission credit could not be completed." });
      }
    }),
    addPricingTier: publicProcedure.input(z.object({ label: z.string().trim().min(2).max(100), minQuantity: z.number().int().positive(), maxQuantity: z.number().int().positive().nullable(), pricePerRecipient: z.number().int().positive().max(10_000_000), discountPercent: z.number().int().min(0).max(100).default(0) }).refine((input) => input.maxQuantity === null || input.maxQuantity >= input.minQuantity, { message: "Maximum quantity must be equal to or greater than minimum quantity." })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      await bootstrapPricing();
      await assertPricingRange(input);
      const db = await dbOrThrow();
      const result = await db.insert(campaignPricingTiers).values({ ...input, status: "active" });
      return { id: Number(result[0].insertId) };
    }),
    updatePricingTier: publicProcedure.input(z.object({ tierId: z.number().int().positive(), label: z.string().trim().min(2).max(100), minQuantity: z.number().int().positive(), maxQuantity: z.number().int().positive().nullable(), pricePerRecipient: z.number().int().positive().max(10_000_000), discountPercent: z.number().int().min(0).max(100), status: z.enum(["active", "inactive"]) }).refine((input) => input.maxQuantity === null || input.maxQuantity >= input.minQuantity, { message: "Maximum quantity must be equal to or greater than minimum quantity." })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      await bootstrapPricing();
      if (input.status === "active") await assertPricingRange(input, input.tierId);
      const db = await dbOrThrow();
      const existing = await db.select().from(campaignPricingTiers).where(eq(campaignPricingTiers.id, input.tierId)).limit(1);
      if (!existing[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Pricing tier not found." });
      if (existing[0].status === "active" && input.status === "inactive" && wouldRemoveLastActivePricingTier(existing[0].status, (await pricingRows(true)).length)) throw new TRPCError({ code: "BAD_REQUEST", message: "Keep at least one active pricing tier available for campaign estimates." });
      await db.update(campaignPricingTiers).set({ label: input.label, minQuantity: input.minQuantity, maxQuantity: input.maxQuantity, pricePerRecipient: input.pricePerRecipient, discountPercent: input.discountPercent, status: input.status }).where(eq(campaignPricingTiers.id, input.tierId));
      return { success: true };
    }),
    deletePricingTier: publicProcedure.input(z.object({ tierId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      await bootstrapPricing();
      const db = await dbOrThrow();
      const tier = await db.select().from(campaignPricingTiers).where(eq(campaignPricingTiers.id, input.tierId)).limit(1);
      if (!tier[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Pricing tier not found." });
      if (wouldRemoveLastActivePricingTier(tier[0].status, (await pricingRows(true)).length)) throw new TRPCError({ code: "BAD_REQUEST", message: "Keep at least one active pricing tier available for campaign estimates." });
      await db.delete(campaignPricingTiers).where(eq(campaignPricingTiers.id, input.tierId));
      return { success: true };
    }),
    setManualSmsPricing: publicProcedure.input(z.object({ pricePerPage: z.number().int().min(0).max(10_000_000), status: z.enum(["active", "inactive"]) }).refine((input) => input.status === "inactive" || input.pricePerPage > 0, { message: "Set a positive Manual SMS page price before activating the service." })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      const db = await dbOrThrow();
      const existing = await db.select().from(manualSmsPricing).orderBy(desc(manualSmsPricing.updatedAt)).limit(1);
      if (existing[0]) await db.update(manualSmsPricing).set({ pricePerPage: input.pricePerPage, status: input.status, updatedByAccountId: admin.id }).where(eq(manualSmsPricing.id, existing[0].id));
      else await db.insert(manualSmsPricing).values({ pricePerPage: input.pricePerPage, status: input.status, updatedByAccountId: admin.id });
      return { success: true };
    }),
    saveTrainingGuidance: publicProcedure.input(z.object({ title: z.string().trim().min(3).max(160), description: z.string().trim().min(10).max(4_000), videoUrl: z.string().trim().max(1024), active: z.enum(["yes", "no"]) })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      const db = await dbOrThrow();
      const videoUrl = normalizeTrainingVideoUrl(input.videoUrl);
      const existing = await latestTrainingGuidance(true);
      const values = { title: input.title, description: input.description, videoUrl, active: input.active, updatedByAccountId: admin.id };
      if (existing) await db.update(trainingGuidance).set(values).where(eq(trainingGuidance.id, existing.id));
      else await db.insert(trainingGuidance).values(values);
      return { success: true, videoUrl };
    }),
    saveTrainingVideo: publicProcedure.input(z.object({ videoId: z.number().int().positive().optional(), title: z.string().trim().min(3).max(160), description: z.string().trim().min(10).max(4_000), sourceType: z.enum(["link", "upload"]), videoUrl: z.string().trim().max(1024).optional(), videoStorageKey: z.string().trim().max(512).optional(), thumbnailUrl: z.union([z.string().trim().max(1024), z.null()]).optional(), thumbnailStorageKey: z.union([z.string().trim().max(512), z.null()]).optional(), active: z.enum(["yes", "no"]), sortOrder: z.number().int().min(0).max(10_000) })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      const db = await dbOrThrow();
      const isUpload = input.sourceType === "upload";
      const videoUrl = isUpload ? input.videoUrl ?? "" : normalizeTrainingVideoUrl(input.videoUrl ?? "");
      const videoStorageKey = isUpload ? input.videoStorageKey?.trim() ?? null : null;
      if (isUpload && (!videoUrl || !videoStorageKey || !storedTrainingVideoUrl.safeParse(videoUrl).success || !storedTrainingAssetBelongsToAdmin(videoUrl, videoStorageKey, admin.id, "videos"))) throw new TRPCError({ code: "BAD_REQUEST", message: "Upload the training video from this administrator session before saving it." });
      const thumbnailUrl = input.thumbnailUrl?.trim() || null;
      const thumbnailStorageKey = input.thumbnailStorageKey?.trim() || null;
      if ((thumbnailUrl || thumbnailStorageKey) && (!thumbnailUrl || !thumbnailStorageKey || !storedTrainingThumbnailUrl.safeParse(thumbnailUrl).success || !storedTrainingAssetBelongsToAdmin(thumbnailUrl, thumbnailStorageKey, admin.id, "thumbnails"))) throw new TRPCError({ code: "BAD_REQUEST", message: "Upload the thumbnail from this administrator session before saving it." });
      const values = { title: input.title, description: input.description, sourceType: input.sourceType, videoUrl, videoStorageKey, thumbnailUrl, thumbnailStorageKey, active: input.active, sortOrder: input.sortOrder, updatedByAccountId: admin.id };
      if (input.videoId) {
        const existing = (await db.select().from(trainingVideos).where(eq(trainingVideos.id, input.videoId)).limit(1))[0];
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Training video not found." });
        await db.update(trainingVideos).set(values).where(eq(trainingVideos.id, existing.id));
        return { id: existing.id, videoUrl };
      }
      const result = await db.insert(trainingVideos).values(values);
      return { id: Number(result[0].insertId), videoUrl };
    }),
    deleteTrainingVideo: publicProcedure.input(z.object({ videoId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.delete(trainingVideoProgress).where(eq(trainingVideoProgress.trainingVideoId, input.videoId));
      await db.delete(trainingVideos).where(eq(trainingVideos.id, input.videoId));
      return { success: true };
    }),
    clearTrainingVideoThumbnail: publicProcedure.input(z.object({ videoId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.update(trainingVideos).set({ thumbnailUrl: null, thumbnailStorageKey: null }).where(eq(trainingVideos.id, input.videoId));
      return { success: true };
    }),
    replyToContactConversation: publicProcedure.input(z.object({ conversationId: z.number().int().positive(), message: contactMessageBody })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      const db = await dbOrThrow();
      const conversation = (await db.select().from(contactConversations).where(eq(contactConversations.id, input.conversationId)).limit(1))[0];
      if (!conversation) throw new TRPCError({ code: "NOT_FOUND", message: "Contact conversation not found." });
      const now = new Date();
      await db.transaction(async (tx) => {
        await tx.insert(contactMessages).values({ contactConversationId: conversation.id, senderType: "admin", senderAccountId: admin.id, body: input.message });
        await tx.update(contactConversations).set({ status: "open", lastMessageAt: now, lastAdminReplyAt: now }).where(eq(contactConversations.id, conversation.id));
        if (conversation.accountId) await tx.insert(workspaceNotifications).values({ recipientAccountId: conversation.accountId, title: "Contact Us reply", body: "An administrator replied to your Contact Us message. Open Contact Us in your dashboard to read it.", type: "admin", createdByAccountId: admin.id });
      });
      return { success: true };
    }),
    setContactConversationStatus: publicProcedure.input(z.object({ conversationId: z.number().int().positive(), status: contactStatus })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      const existing = (await db.select({ id: contactConversations.id }).from(contactConversations).where(eq(contactConversations.id, input.conversationId)).limit(1))[0];
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Contact conversation not found." });
      await db.update(contactConversations).set({ status: input.status }).where(eq(contactConversations.id, input.conversationId));
      return { success: true };
    }),
    financeAudit: publicProcedure.query(async ({ ctx }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      const [transactions, events, accounts] = await Promise.all([
        db.select().from(walletTransactions).orderBy(desc(walletTransactions.createdAt)).limit(250),
        db.select().from(paymentWebhookEvents).orderBy(desc(paymentWebhookEvents.createdAt)).limit(250),
        db.select({ id: workspaceAccounts.id, fullName: workspaceAccounts.fullName, email: workspaceAccounts.email, phone: workspaceAccounts.phone }).from(workspaceAccounts),
      ]);
      return { transactions: transactions.map((transaction) => ({ ...transaction, account: accounts.find((account) => account.id === transaction.accountId) ?? null })), events };
    }),
    walletSummary: publicProcedure.query(async ({ ctx }) => {
      await adminForRequest(ctx);
      return walletFundingSummary();
    }),
    adjustWallet: publicProcedure.input(z.object({ identifier: z.string().trim().min(5).max(320), amount: z.number().int().min(-50_000_000).max(50_000_000).refine((amount) => amount !== 0), note: z.string().trim().min(3).max(200) })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      const account = await accountByIdentifier(input.identifier);
      if (!account) throw new TRPCError({ code: "NOT_FOUND", message: "No registered user matches that email address or phone number." });
      const wallet = await ensureWallet(account.id);
      if (wallet.balance + input.amount < 0) throw new TRPCError({ code: "BAD_REQUEST", message: "This debit exceeds the user’s available wallet balance." });
      const db = await dbOrThrow();
      await db.transaction(async (tx) => {
        await tx.update(workspaceWallets).set({ balance: wallet.balance + input.amount }).where(eq(workspaceWallets.accountId, account.id));
        await tx.insert(walletTransactions).values({ accountId: account.id, amount: input.amount, type: "admin_adjustment", status: "confirmed", reference: managementReference("ADJ"), note: input.note });
        await tx.insert(workspaceNotifications).values({ recipientAccountId: account.id, title: input.amount > 0 ? "Wallet credited" : "Wallet debited", body: `${input.amount > 0 ? `₦${input.amount.toLocaleString("en-NG")} was added to` : `₦${Math.abs(input.amount).toLocaleString("en-NG")} was deducted from`} your wallet. Note: ${input.note}`, type: "payment", createdByAccountId: admin.id });
      });
      return { balance: wallet.balance + input.amount, fullName: account.fullName };
    }),
    setAccountAccess: publicProcedure.input(z.object({ accountId: z.number().int().positive(), accessStatus: z.enum(["active", "blocked"]), reason: z.string().trim().max(280).optional() })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      if (input.accountId === admin.id) throw new TRPCError({ code: "BAD_REQUEST", message: "You cannot block your own administrator account." });
      const db = await dbOrThrow();
      const account = await db.select().from(workspaceAccounts).where(eq(workspaceAccounts.id, input.accountId)).limit(1);
      if (!account[0]) throw new TRPCError({ code: "NOT_FOUND", message: "User account not found." });
      await db.transaction(async (tx) => {
        await tx.update(workspaceAccounts).set({ accessStatus: input.accessStatus, blockedReason: input.accessStatus === "blocked" ? input.reason || "Account access suspended by an administrator." : null, blockedAt: input.accessStatus === "blocked" ? new Date() : null }).where(eq(workspaceAccounts.id, input.accountId));
        if (input.accessStatus === "blocked") await tx.delete(workspaceSessions).where(eq(workspaceSessions.accountId, input.accountId));
        await tx.insert(workspaceNotifications).values({ recipientAccountId: input.accountId, title: input.accessStatus === "blocked" ? "Workspace access suspended" : "Workspace access restored", body: input.accessStatus === "blocked" ? input.reason || "An administrator has suspended this workspace. Contact support for assistance." : "An administrator has restored your workspace access.", type: "account", createdByAccountId: admin.id });
      });
      return { success: true };
    }),
    sendNotification: publicProcedure.input(z.object({ audience: z.enum(["all", "specific"]), identifier: z.string().trim().max(320).optional(), title: z.string().trim().min(3).max(140), body: z.string().trim().min(3).max(4000) })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      const db = await dbOrThrow();
      let recipients: { id: number }[];
      if (input.audience === "all") recipients = await db.select({ id: workspaceAccounts.id }).from(workspaceAccounts).where(eq(workspaceAccounts.accessStatus, "active"));
      else {
        if (!input.identifier) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter the recipient’s registered email address or phone number." });
        const account = await accountByIdentifier(input.identifier);
        if (!account) throw new TRPCError({ code: "NOT_FOUND", message: "No registered user matches that email address or phone number." });
        recipients = [{ id: account.id }];
      }
      if (!recipients.length) throw new TRPCError({ code: "BAD_REQUEST", message: "No active users are available for this notification." });
      await db.insert(workspaceNotifications).values(recipients.map((recipient) => ({ recipientAccountId: recipient.id, title: input.title, body: input.body, type: "admin" as const, createdByAccountId: admin.id })));
      return { count: recipients.length };
    }),
    updateCampaignStatus: publicProcedure.input(z.object({ campaignId: z.number().int().positive(), reviewStatus: reviewStatus.optional(), deliveryStatus: deliveryStatus.optional() }).refine((input) => Boolean(input.reviewStatus || input.deliveryStatus), { message: "Choose a review or delivery status." })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      const db = await dbOrThrow();
      const campaign = await db.select().from(workspaceCampaigns).where(eq(workspaceCampaigns.id, input.campaignId)).limit(1);
      if (!campaign[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign request not found." });
      const current = campaign[0];
      const nextReview = input.reviewStatus ?? current.reviewStatus;
      const nextDelivery = input.deliveryStatus ?? current.deliveryStatus;
      if ((nextReview === "approved" || nextDelivery === "scheduled" || nextDelivery === "completed") && current.paymentStatus !== "paid") throw new TRPCError({ code: "BAD_REQUEST", message: "Only paid campaigns can be approved, scheduled, or completed." });
      if (nextDelivery === "completed" && nextReview !== "approved") throw new TRPCError({ code: "BAD_REQUEST", message: "Approve the campaign before marking delivery complete." });
      await db.transaction(async (tx) => {
        await tx.update(workspaceCampaigns).set({ reviewStatus: nextReview, deliveryStatus: nextDelivery }).where(eq(workspaceCampaigns.id, current.id));
        await tx.insert(workspaceNotifications).values({ recipientAccountId: current.accountId, title: "Campaign status updated", body: `${campaignReference(current.id)} is now ${nextDelivery !== current.deliveryStatus ? nextDelivery.replace("_", " ") : nextReview.replace("_", " ")}.`, type: "campaign", createdByAccountId: admin.id });
      });
      return { success: true };
    }),
    addDedicatedNumber: publicProcedure.input(z.object({ number: z.string().trim().min(5).max(32), label: z.string().trim().max(100).optional() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      const result = await db.insert(dedicatedCampaignNumbers).values({ number: input.number, label: input.label || null, status: "available" });
      return { id: Number(result[0].insertId) };
    }),
    assignDedicatedNumber: publicProcedure.input(z.object({ numberId: z.number().int().positive(), accountId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const admin = await adminForRequest(ctx);
      const db = await dbOrThrow();
      const [number, account] = await Promise.all([db.select().from(dedicatedCampaignNumbers).where(eq(dedicatedCampaignNumbers.id, input.numberId)).limit(1), db.select().from(workspaceAccounts).where(eq(workspaceAccounts.id, input.accountId)).limit(1)]);
      if (!number[0] || !account[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Dedicated number or registered user not found." });
      if (account[0].accessStatus === "blocked") throw new TRPCError({ code: "BAD_REQUEST", message: "Restore the user’s access before assigning a dedicated number." });
      await db.transaction(async (tx) => {
        await tx.update(dedicatedCampaignNumbers).set({ status: "assigned", assignedAccountId: account[0].id, assignedByAccountId: admin.id, assignedAt: new Date() }).where(eq(dedicatedCampaignNumbers.id, number[0].id));
        await tx.insert(workspaceNotifications).values({ recipientAccountId: account[0].id, title: "Dedicated campaign number assigned", body: `${number[0].number} is now available for your Voice campaigns without a new-number request fee.`, type: "admin", createdByAccountId: admin.id });
      });
      return { success: true };
    }),
    unassignDedicatedNumber: publicProcedure.input(z.object({ numberId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.update(dedicatedCampaignNumbers).set({ status: "available", assignedAccountId: null, assignedByAccountId: null, assignedAt: null }).where(eq(dedicatedCampaignNumbers.id, input.numberId));
      return { success: true };
    }),
    setPaymentLink: publicProcedure.input(z.object({ paymentLink: z.string().trim().url().max(1024) })).mutation(async ({ ctx, input }) => {
      const account = await adminForRequest(ctx);
      const db = await dbOrThrow();
      const settings = await db.select().from(paymentSettings).limit(1);
      if (settings[0]) await db.update(paymentSettings).set({ paymentLink: input.paymentLink, updatedByAccountId: account.id }).where(eq(paymentSettings.id, settings[0].id));
      else await db.insert(paymentSettings).values({ paymentLink: input.paymentLink, updatedByAccountId: account.id });
      return { paymentLink: input.paymentLink };
    }),
    createCoupon: publicProcedure.input(z.object({ amount: z.number().int().positive().max(50_000_000) })).mutation(async ({ ctx, input }) => {
      const account = await adminForRequest(ctx);
      const db = await dbOrThrow();
      const code = `CC-${randomBytes(5).toString("hex").toUpperCase()}`;
      await db.insert(walletCoupons).values({ code, amount: input.amount, createdByAccountId: account.id, status: "active" });
      return { code, amount: input.amount };
    }),
    voidCoupon: publicProcedure.input(z.object({ couponId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.update(walletCoupons).set({ status: "void" }).where(and(eq(walletCoupons.id, input.couponId), eq(walletCoupons.status, "active")));
      return { success: true };
    }),
    addState: publicProcedure.input(z.object({ name: z.string().trim().min(2).max(120) })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      const result = await db.insert(campaignStates).values({ name: input.name.trim() });
      return { id: Number(result[0].insertId) };
    }),
    deleteState: publicProcedure.input(z.object({ stateId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.delete(campaignLgas).where(eq(campaignLgas.stateId, input.stateId));
      await db.delete(campaignStates).where(eq(campaignStates.id, input.stateId));
      return { success: true };
    }),
    addLga: publicProcedure.input(z.object({ stateId: z.number().int().positive(), name: z.string().trim().min(2).max(120), estimatedReach: z.number().int().min(0).max(100_000_000) })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      const result = await db.insert(campaignLgas).values(input);
      return { id: Number(result[0].insertId) };
    }),
    updateReach: publicProcedure.input(z.object({ lgaId: z.number().int().positive(), estimatedReach: z.number().int().min(0).max(100_000_000) })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.update(campaignLgas).set({ estimatedReach: input.estimatedReach }).where(eq(campaignLgas.id, input.lgaId));
      return { success: true };
    }),
    deleteLga: publicProcedure.input(z.object({ lgaId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.delete(campaignLgas).where(eq(campaignLgas.id, input.lgaId));
      return { success: true };
    }),
    deleteCampaign: publicProcedure.input(z.object({ campaignId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.delete(workspaceCampaigns).where(eq(workspaceCampaigns.id, input.campaignId));
      return { success: true };
    }),
  }),
});
