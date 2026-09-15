/**
 * HollaTags-powered Manual SMS. Recipient lists are kept in request memory for
 * sending and encrypted at rest only for the submitting customer's CSV report.
 * Shared/admin records retain aggregates and masked delivery details only.
 */
import type { Request, Response } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import { randomBytes, randomUUID } from "node:crypto";
import { manualSmsCampaigns, manualSmsDeliveryRefunds, manualSmsDeliveryReports, manualSmsPollingSettings, manualSmsPricing, manualSmsProviderBatches, manualSmsRecipientRecords, walletTransactions, workspaceWallets } from "../drizzle/schema";
import { getDb } from "./db";
import { ENV } from "./_core/env";
import { sdk } from "./_core/sdk";
import { encryptManualSmsRecipient, manualSmsRecipientLookupHash } from "./manualSmsRecipientCrypto";
import { partnerCampaignPriceForAccount } from "./partnerMembership";

const HOLLATAGS_SEND = "https://sms.hollatags.com/api/send";
const HOLLATAGS_REPORT = "https://sms.hollatags.com/api/report/";
const PROVIDER = "hollatags";
const PROVIDER_BATCH_SIZE = 500;
const MAX_RECIPIENTS_PER_CAMPAIGN = 5_000;

type HollaRecipient = { number: string; masked: string; lookupHash: string };
type ParsedProviderResponse = { accepted: HollaRecipient[]; messageIds: Array<{ recipientMasked: string; recipientLookupHash: string; providerMessageId: string }>; response: string; error: string | null };
const inProgressDeliveryStatuses = new Set(["SUBMITTED", "SUBMIT", "ACCEPTED", "ACCEPTD", "PENDING", "PROCESSING", "PROCESSED"]);
const refundableDeliveryFailureStatuses = new Set(["UNDELIV", "UNDELIVERED", "EXPIRED", "REJECTD", "REJECTED", "FAILED", "FAILURE"]);

function secureToken() {
  return randomBytes(32).toString("hex");
}

function chunks<T>(items: T[], size: number) {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

export function maskManualRecipient(number: string) {
  return `${number.slice(0, 5)}••••${number.slice(-3)}`;
}

export function normalizeManualRecipients(value: string) {
  const unique = new Map<string, HollaRecipient>();
  for (const item of value.split(/[\s,;\n\r]+/)) {
    const raw = item.replace(/[()\-+]/g, "").trim();
    if (!raw) continue;
    const normalized = /^0\d{10}$/.test(raw) ? `234${raw.slice(1)}` : raw;
    if (!/^\d{8,15}$/.test(normalized)) throw new Error(`Invalid phone number format: ${item}. Use international format such as 2348030000000.`);
    unique.set(normalized, { number: normalized, masked: maskManualRecipient(normalized), lookupHash: manualSmsRecipientLookupHash(normalized) });
  }
  const recipients = Array.from(unique.values());
  if (!recipients.length) throw new Error("Enter at least one recipient phone number.");
  if (recipients.length > MAX_RECIPIENTS_PER_CAMPAIGN) throw new Error(`Manual SMS supports up to ${MAX_RECIPIENTS_PER_CAMPAIGN.toLocaleString()} unique recipients per campaign.`);
  return recipients;
}

export function validateManualSenderId(senderId: string) {
  const value = senderId.trim();
  if (/^\d+$/.test(value) && value.length <= 16) return value;
  if (/^[A-Za-z0-9 ]{1,11}$/.test(value) && /[A-Za-z0-9]/.test(value)) return value;
  throw new Error("Sender ID must be up to 11 alphanumeric characters (or up to 16 numeric characters).");
}

export function manualSmsPageCount(message: string) {
  return Math.max(1, Math.ceil(message.trim().length / 160));
}

export function shouldCompleteManualSms(campaignStatus: string, acceptedCount: number, reportStatuses: string[]) {
  return campaignStatus === "submitted" && acceptedCount > 0 && reportStatuses.length >= acceptedCount && reportStatuses.every((status) => status === "DELIVRD");
}

export function isManualSmsFinalDeliveryStatus(status: string) {
  return Boolean(status) && !inProgressDeliveryStatuses.has(status.toUpperCase());
}

/** Only explicit provider-confirmed non-delivery states qualify; pending and unknown states never trigger a refund. */
export function isManualSmsRefundableDeliveryStatus(status: string) {
  return refundableDeliveryFailureStatuses.has(status.trim().toUpperCase());
}

export function normalizeHollaTagsDeliveryStatus(response: string) {
  const value = response.trim().toUpperCase().replace(/\s+/g, " ");
  if (!value || value.startsWith("ERROR_") || value === "ERROR") return null;
  const token = value.match(/^[A-Z][A-Z0-9_-]{1,39}/)?.[0] ?? null;
  return token;
}

export function redactProviderResponse(value: string) {
  return value.replace(/\b(?:234\d{10}|0\d{10})\b/g, (number) => maskManualRecipient(/^0\d{10}$/.test(number) ? `234${number.slice(1)}` : number)).slice(0, 60_000);
}

export function parseHollaTagsSubmissionResponse(response: string, recipients: HollaRecipient[]): ParsedProviderResponse {
  const trimmed = response.trim();
  const safeResponse = redactProviderResponse(trimmed);
  const normalized = trimmed.toLowerCase();
  if (normalized === "sent") return { accepted: recipients, messageIds: [], response: safeResponse, error: null };
  if (normalized.startsWith("error_")) return { accepted: [], messageIds: [], response: safeResponse, error: trimmed };

  const recipientByNumber = new Map(recipients.map((item) => [item.number, item]));
  const messageIds = trimmed.split("~").map((entry) => entry.split(",").map((part) => part.trim())).flatMap(([recipient, providerMessageId]) => {
    const match = recipientByNumber.get(recipient);
    return match && providerMessageId ? [{ recipientMasked: match.masked, recipientLookupHash: match.lookupHash, providerMessageId }] : [];
  });
  if (messageIds.length) return { accepted: recipients.filter((item) => messageIds.some((entry) => entry.recipientMasked === item.masked)), messageIds, response: safeResponse, error: null };
  return { accepted: [], messageIds: [], response: safeResponse, error: "HollaTags returned an unrecognized submission response." };
}

async function hollaTagsSend(input: { senderId: string; recipients: HollaRecipient[]; message: string; callbackUrl: string; messageUuid: string }) {
  if (!ENV.hollatagsUsername || !ENV.hollatagsPassword) throw new Error("Manual SMS provider credentials are not configured.");
  const body = new URLSearchParams({
    user: ENV.hollatagsUsername,
    pass: ENV.hollatagsPassword,
    from: input.senderId,
    to: input.recipients.map((item) => item.number).join(","),
    msg: input.message,
    type: "0",
    callback_url: input.callbackUrl,
    enable_msg_id: "true",
    message_uuid: input.messageUuid,
  });
  const response = await fetch(HOLLATAGS_SEND, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "text/plain" }, body });
  const text = (await response.text()).trim();
  if (!response.ok) throw new Error(`HollaTags request failed (${response.status}).`);
  return parseHollaTagsSubmissionResponse(text, input.recipients);
}

async function hollaTagsReport(providerMessageId: string) {
  if (!ENV.hollatagsUsername || !ENV.hollatagsPassword) throw new Error("Manual SMS provider credentials are not configured.");
  const body = new URLSearchParams({ user: ENV.hollatagsUsername, pass: ENV.hollatagsPassword, msgid: providerMessageId });
  const response = await fetch(HOLLATAGS_REPORT, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "text/plain" }, body });
  const text = (await response.text()).trim();
  if (!response.ok) throw new Error(`HollaTags status request failed (${response.status}).`);
  return normalizeHollaTagsDeliveryStatus(text);
}

function isDuplicateKeyError(error: unknown) {
  return Boolean(error && typeof error === "object" && ("code" in error && (error as { code?: string }).code === "ER_DUP_ENTRY" || "errno" in error && (error as { errno?: number }).errno === 1062));
}

/** Credits one message-page charge at most once for a provider-confirmed failed final delivery. */
async function refundManualSmsDeliveryFailure(input: { campaignId: number; accountId: number; deliveryReportId: number; status: string; messagePages: number; pricePerPage: number }) {
  if (!isManualSmsRefundableDeliveryStatus(input.status)) return 0;
  const amount = input.messagePages * input.pricePerPage;
  if (amount <= 0) return 0;
  const db = await getDb();
  if (!db) throw new Error("Database unavailable.");

  try {
    return await db.transaction(async (tx) => {
      const existing = (await tx.select({ id: manualSmsDeliveryRefunds.id }).from(manualSmsDeliveryRefunds).where(eq(manualSmsDeliveryRefunds.manualSmsDeliveryReportId, input.deliveryReportId)).limit(1))[0];
      if (existing) return 0;
      await tx.insert(manualSmsDeliveryRefunds).values({ manualSmsCampaignId: input.campaignId, manualSmsDeliveryReportId: input.deliveryReportId, accountId: input.accountId, amount, status: "confirmed" });
      await tx.update(workspaceWallets).set({ balance: sql`${workspaceWallets.balance} + ${amount}` }).where(eq(workspaceWallets.accountId, input.accountId));
      await tx.insert(walletTransactions).values({ accountId: input.accountId, manualSmsCampaignId: input.campaignId, amount, type: "manual_sms_refund", status: "confirmed", reference: `MSMS-DLR-R-${input.deliveryReportId}`, provider: PROVIDER, note: `Automatic Manual SMS refund for confirmed ${input.status.trim().toUpperCase()} delivery` });
      return amount;
    });
  } catch (error) {
    // The database unique key on delivery-report ID protects concurrent callbacks and cron retries.
    if (isDuplicateKeyError(error)) return 0;
    throw error;
  }
}

async function refreshManualSmsCampaignOutcome(campaignId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable.");
  const campaign = (await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.id, campaignId)).limit(1))[0];
  if (!campaign || campaign.status !== "submitted") return campaign?.status ?? null;
  const batches = await db.select().from(manualSmsProviderBatches).where(eq(manualSmsProviderBatches.manualSmsCampaignId, campaignId));
  const acceptedCount = batches.reduce((total, batch) => total + batch.acceptedRecipientCount, 0);
  const batchIds = batches.map((batch) => batch.id);
  const reports = batchIds.length ? (await db.select().from(manualSmsDeliveryReports)).filter((report) => batchIds.includes(report.manualSmsProviderBatchId)) : [];
  const statuses = reports.map((report) => report.status);
  if (shouldCompleteManualSms(campaign.status, acceptedCount, statuses)) {
    await db.update(manualSmsCampaigns).set({ status: "completed", statusDetail: null }).where(eq(manualSmsCampaigns.id, campaignId));
    return "completed";
  }
  if (acceptedCount > 0 && statuses.length >= acceptedCount && statuses.every(isManualSmsFinalDeliveryStatus)) {
    const undeliveredCount = statuses.filter((status) => status !== "DELIVRD").length;
    const refunds = await db.select().from(manualSmsDeliveryRefunds).where(eq(manualSmsDeliveryRefunds.manualSmsCampaignId, campaignId));
    const refundedAmount = refunds.reduce((total, refund) => total + refund.amount, 0);
    const refundedCount = refunds.length;
    const refundDetail = refundedAmount > 0 ? ` Automatic wallet refund of ₦${refundedAmount.toLocaleString("en-NG")} issued for ${refundedCount} confirmed failed deliver${refundedCount === 1 ? "y" : "ies"}.` : "";
    await db.update(manualSmsCampaigns).set({ status: "partial", statusDetail: `${undeliveredCount} provider delivery report${undeliveredCount === 1 ? " was" : "s were"} not delivered.${refundDetail}` }).where(eq(manualSmsCampaigns.id, campaignId));
    return "partial";
  }
  return campaign.status;
}

/** Reconciles stored provider message IDs only; this never sends a new SMS or stores a raw recipient number. */
export async function pollManualSmsDeliveryReports(input: { accountId?: number; campaignId?: number; limit?: number } = {}) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable.");
  const reports = await db.select().from(manualSmsDeliveryReports);
  const batches = await db.select().from(manualSmsProviderBatches);
  const campaigns = await db.select().from(manualSmsCampaigns);
  const candidates = reports
    .map((report) => ({ report, batch: batches.find((batch) => batch.id === report.manualSmsProviderBatchId) }))
    .filter((entry): entry is { report: typeof reports[number]; batch: typeof batches[number] } => Boolean(entry.batch))
    .map((entry) => ({ ...entry, campaign: campaigns.find((campaign) => campaign.id === entry.batch.manualSmsCampaignId) }))
    .filter((entry): entry is { report: typeof reports[number]; batch: typeof batches[number]; campaign: typeof campaigns[number] } => Boolean(entry.campaign))
    .filter((entry) => entry.campaign.status === "submitted" || entry.campaign.status === "partial")
    .filter((entry) => input.accountId === undefined || entry.campaign.accountId === input.accountId)
    .filter((entry) => input.campaignId === undefined || entry.campaign.id === input.campaignId)
    .filter((entry) => !entry.report.completedAt || !isManualSmsFinalDeliveryStatus(entry.report.status))
    .slice(0, input.limit ?? 100);

  const campaignIds = new Set<number>();
  let checkedCount = 0;
  let updatedCount = 0;
  let errorCount = 0;
  let refundedAmount = 0;
  let refundedDeliveryCount = 0;
  for (const entry of candidates) {
    checkedCount += 1;
    try {
      const status = await hollaTagsReport(entry.report.providerMessageId);
      const now = new Date();
      if (!status) {
        errorCount += 1;
        await db.update(manualSmsDeliveryReports).set({ lastPolledAt: now }).where(eq(manualSmsDeliveryReports.id, entry.report.id));
        continue;
      }
      const changed = entry.report.status !== status;
      const refund = await refundManualSmsDeliveryFailure({ campaignId: entry.campaign.id, accountId: entry.campaign.accountId, deliveryReportId: entry.report.id, status, messagePages: entry.campaign.messagePages, pricePerPage: entry.campaign.pricePerPage });
      await db.update(manualSmsDeliveryReports).set({ status, lastPolledAt: now, completedAt: isManualSmsFinalDeliveryStatus(status) ? now : null }).where(eq(manualSmsDeliveryReports.id, entry.report.id));
      if (refund > 0) { refundedAmount += refund; refundedDeliveryCount += 1; }
      campaignIds.add(entry.campaign.id);
      if (changed) updatedCount += 1;
    } catch {
      errorCount += 1;
    }
  }
  const campaignStatuses: Record<number, string | null> = {};
  for (const campaignId of Array.from(campaignIds)) campaignStatuses[campaignId] = await refreshManualSmsCampaignOutcome(campaignId);
  return { checkedCount, updatedCount, errorCount, refundedAmount, refundedDeliveryCount, campaignStatuses };
}

export async function getManualSmsPricing() {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable.");
  const current = await db.select().from(manualSmsPricing).orderBy(manualSmsPricing.updatedAt).limit(1);
  return current[0] ?? null;
}

export async function submitManualSmsCampaign(input: { accountId: number; recipientsInput: string; senderId: string; message: string; origin: string }) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable.");
  const recipients = normalizeManualRecipients(input.recipientsInput);
  const senderId = validateManualSenderId(input.senderId);
  const message = input.message.trim();
  if (!message || message.length > 905) throw new Error("Manual SMS text must contain 1 to 905 characters.");
  const pricing = await getManualSmsPricing();
  if (!pricing || pricing.status !== "active" || pricing.pricePerPage <= 0) throw new Error("Manual SMS is not available until an administrator activates its price.");
  const memberPricing = await partnerCampaignPriceForAccount(input.accountId, "Manual SMS");
  const pricePerPage = memberPricing.overrideRate ?? pricing.pricePerPage;
  const messagePages = manualSmsPageCount(message);
  const amount = recipients.length * messagePages * pricePerPage;

  const campaignResult = await db.transaction(async (tx) => {
    const walletDebit = await tx.update(workspaceWallets).set({ balance: sql`${workspaceWallets.balance} - ${amount}` }).where(and(eq(workspaceWallets.accountId, input.accountId), sql`${workspaceWallets.balance} >= ${amount}`));
    if (Number(walletDebit[0].affectedRows ?? 0) !== 1) throw new Error("Your available wallet balance is not enough for this Manual SMS campaign.");
    const campaign = await tx.insert(manualSmsCampaigns).values({ accountId: input.accountId, senderId, message, recipientCount: recipients.length, messagePages, pricePerPage, amount, consentConfirmed: "yes", status: "processing" });
    const campaignId = Number(campaign[0].insertId);
    await tx.insert(manualSmsRecipientRecords).values(recipients.map((recipient) => ({ accountId: input.accountId, manualSmsCampaignId: campaignId, recipientMasked: recipient.masked, recipientLookupHash: recipient.lookupHash, recipientCiphertext: encryptManualSmsRecipient(recipient.number), submissionStatus: "PENDING" })));
    await tx.insert(walletTransactions).values({ accountId: input.accountId, manualSmsCampaignId: campaignId, amount: -amount, type: "manual_sms_debit", status: "confirmed", reference: `MSMS-${campaignId}-${randomBytes(6).toString("hex").toUpperCase()}`, provider: PROVIDER, note: `Manual SMS reserved for ${recipients.length} recipients × ${messagePages} page${messagePages === 1 ? "" : "s"}` });
    return campaignId;
  });

  let acceptedCount = 0;
  let failedDetail: string | null = null;
  const providerBatches = chunks(recipients, PROVIDER_BATCH_SIZE);
  for (let batchIndex = 0; batchIndex < providerBatches.length; batchIndex += 1) {
    const batchRecipients = providerBatches[batchIndex]!;
    const messageUuid = randomUUID();
    const callbackToken = secureToken();
    const batchResult = await db.insert(manualSmsProviderBatches).values({ manualSmsCampaignId: campaignResult, batchIndex, recipientCount: batchRecipients.length, messageUuid, callbackToken, status: "pending" });
    const batchId = Number(batchResult[0].insertId);
    await db.update(manualSmsRecipientRecords).set({ manualSmsProviderBatchId: batchId }).where(and(eq(manualSmsRecipientRecords.manualSmsCampaignId, campaignResult), inArray(manualSmsRecipientRecords.recipientLookupHash, batchRecipients.map((recipient) => recipient.lookupHash))));
    try {
      const provider = await hollaTagsSend({ senderId, recipients: batchRecipients, message, callbackUrl: `${input.origin}/api/manual-sms/dlr/${callbackToken}`, messageUuid });
      if (provider.error) {
        failedDetail = provider.error;
        await db.update(manualSmsProviderBatches).set({ status: "failed", providerResponse: provider.response }).where(eq(manualSmsProviderBatches.id, batchId));
        await db.update(manualSmsRecipientRecords).set({ submissionStatus: "FAILED" }).where(eq(manualSmsRecipientRecords.manualSmsProviderBatchId, batchId));
        break;
      }
      acceptedCount += provider.accepted.length;
      await db.update(manualSmsProviderBatches).set({ status: "accepted", acceptedRecipientCount: provider.accepted.length, providerResponse: provider.response, submittedAt: new Date() }).where(eq(manualSmsProviderBatches.id, batchId));
      if (provider.accepted.length) await db.update(manualSmsRecipientRecords).set({ submissionStatus: "ACCEPTED" }).where(and(eq(manualSmsRecipientRecords.manualSmsProviderBatchId, batchId), inArray(manualSmsRecipientRecords.recipientLookupHash, provider.accepted.map((recipient) => recipient.lookupHash))));
      if (provider.messageIds.length) {
        await db.insert(manualSmsDeliveryReports).values(provider.messageIds.map((entry) => ({ manualSmsProviderBatchId: batchId, providerMessageId: entry.providerMessageId, recipientMasked: entry.recipientMasked, status: "SUBMITTED" })));
        await Promise.all(provider.messageIds.map((entry) => db.update(manualSmsRecipientRecords).set({ providerMessageId: entry.providerMessageId, submissionStatus: "SUBMITTED" }).where(and(eq(manualSmsRecipientRecords.manualSmsProviderBatchId, batchId), eq(manualSmsRecipientRecords.recipientLookupHash, entry.recipientLookupHash)))));
      }
    } catch (error) {
      failedDetail = error instanceof Error ? error.message : "The Manual SMS provider could not be reached.";
      await db.update(manualSmsProviderBatches).set({ status: "failed", providerResponse: failedDetail }).where(eq(manualSmsProviderBatches.id, batchId));
      await db.update(manualSmsRecipientRecords).set({ submissionStatus: "FAILED" }).where(eq(manualSmsRecipientRecords.manualSmsProviderBatchId, batchId));
      break;
    }
  }

  const chargedAmount = acceptedCount * messagePages * pricePerPage;
  const refundAmount = amount - chargedAmount;
  const finalStatus = acceptedCount === recipients.length ? "submitted" : acceptedCount > 0 ? "partial" : "failed";
  await db.transaction(async (tx) => {
    await tx.update(manualSmsCampaigns).set({ status: finalStatus, statusDetail: failedDetail }).where(eq(manualSmsCampaigns.id, campaignResult));
    await tx.update(manualSmsRecipientRecords).set({ submissionStatus: "NOT_ACCEPTED" }).where(and(eq(manualSmsRecipientRecords.manualSmsCampaignId, campaignResult), eq(manualSmsRecipientRecords.submissionStatus, "PENDING")));
    if (refundAmount > 0) {
      await tx.update(workspaceWallets).set({ balance: sql`${workspaceWallets.balance} + ${refundAmount}` }).where(eq(workspaceWallets.accountId, input.accountId));
      await tx.insert(walletTransactions).values({ accountId: input.accountId, manualSmsCampaignId: campaignResult, amount: refundAmount, type: "manual_sms_refund", status: "confirmed", reference: `MSMS-R-${campaignResult}-${randomBytes(6).toString("hex").toUpperCase()}`, provider: PROVIDER, note: `Manual SMS refund for ${recipients.length - acceptedCount} unaccepted recipients` });
    }
  });

  return { campaignId: campaignResult, recipientCount: recipients.length, acceptedCount, chargedAmount, refundAmount, status: finalStatus, detail: failedDetail };
}

export async function hollaTagsDeliveryHandler(req: Request, res: Response) {
  try {
    const token = String(req.params.token ?? "");
    const messageId = String(req.body?.message_id ?? "");
    if (!token || !messageId) return res.status(400).json({ status: "error" });
    const db = await getDb();
    if (!db) return res.status(503).json({ status: "error" });
    const batch = await db.select().from(manualSmsProviderBatches).where(eq(manualSmsProviderBatches.callbackToken, token)).limit(1);
    if (!batch[0]) return res.status(404).json({ status: "error" });
    const status = String(req.body?.status ?? "UNKNOWN").slice(0, 40).toUpperCase();
    const suppliedDoneAt = req.body?.done_date ? new Date(String(req.body.done_date)) : null;
    const completedAt = suppliedDoneAt && !Number.isNaN(suppliedDoneAt.getTime()) ? suppliedDoneAt : new Date();
    const report = (await db.select().from(manualSmsDeliveryReports).where(and(eq(manualSmsDeliveryReports.manualSmsProviderBatchId, batch[0].id), eq(manualSmsDeliveryReports.providerMessageId, messageId))).limit(1))[0];
    if (report?.completedAt && isManualSmsFinalDeliveryStatus(report.status)) return res.status(200).json({ status: "ok" });
    if (report) {
      const campaign = (await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.id, batch[0].manualSmsCampaignId)).limit(1))[0];
      if (campaign) await refundManualSmsDeliveryFailure({ campaignId: campaign.id, accountId: campaign.accountId, deliveryReportId: report.id, status, messagePages: campaign.messagePages, pricePerPage: campaign.pricePerPage });
    }
    await db.update(manualSmsDeliveryReports).set({ status, statusCode: req.body?.status_code ? String(req.body.status_code).slice(0, 40) : null, operator: req.body?.operator ? String(req.body.operator).slice(0, 120) : null, providerCost: req.body?.cost ? String(req.body.cost).slice(0, 40) : null, completedAt }).where(and(eq(manualSmsDeliveryReports.manualSmsProviderBatchId, batch[0].id), eq(manualSmsDeliveryReports.providerMessageId, messageId)));
    await refreshManualSmsCampaignOutcome(batch[0].manualSmsCampaignId);
    return res.status(200).json({ status: "ok" });
  } catch {
    return res.status(200).json({ status: "ok" });
  }
}

/** Project-owned, cron-authenticated fallback reconciliation for delayed or missed delivery callbacks. */
export async function manualSmsDeliveryPollingHandler(req: Request, res: Response) {
  try {
    const user = await sdk.authenticateRequest(req);
    if (!user.isCron || !user.taskUid) return res.status(403).json({ error: "cron-only" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "database-unavailable" });
    const settings = (await db.select().from(manualSmsPollingSettings).where(eq(manualSmsPollingSettings.scheduleCronTaskUid, user.taskUid)).limit(1))[0];
    if (!settings || settings.enabled !== "yes") return res.json({ ok: true, skipped: "disabled-or-orphan" });
    const result = await pollManualSmsDeliveryReports({ limit: 25 });
    return res.json({ ok: true, ...result });
  } catch (error) {
    return res.status(500).json({ error: error instanceof Error ? error.message : "Manual SMS polling failed.", timestamp: new Date().toISOString() });
  }
}
