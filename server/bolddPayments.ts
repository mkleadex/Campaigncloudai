/**
 * Boldd payment integration. A provider callback is never sufficient by itself:
 * each event is matched to a locally-created reference and verified server-side
 * with Boldd before any financial or campaign state is changed.
 */
import type { Request, Response } from "express";
import { and, eq, or, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { paymentWebhookEvents, walletTransactions, workspaceCampaigns, workspaceWallets } from "../drizzle/schema";
import { getDb } from "./db";
import { ENV } from "./_core/env";
import { recordPartnerCommissionForPaidCampaign } from "./partnerProgram";

const BOLDD_API = "https://api.oneappgo.com/v1";
const PROVIDER = "boldd";

type BolddVerification = {
  status?: boolean;
  message?: string;
  reference?: string;
  data?: {
    responsecode?: string;
    trans_status?: string;
    amount?: string | number;
    charged_amount?: string | number;
    currency?: string;
    reference?: string;
    customer_reference?: string;
  };
};

type BolddWebhookPayload = {
  event_type?: string;
  paid_through?: string;
  TrackingID?: string;
  TrackingRef?: string;
  Reference?: string;
  data?: {
    reference?: string;
    paid_through?: string;
    TransDetails?: { transref?: string };
  };
};

export function newBolddReference() {
  return `CCP-${randomBytes(10).toString("hex").toUpperCase()}`;
}

function trimmedJson(value: unknown) {
  const serialized = JSON.stringify(value ?? {});
  return serialized.length > 60_000 ? `${serialized.slice(0, 60_000)}…` : serialized;
}

function names(fullName: string) {
  const [firstName = "CampaignCloud", ...rest] = fullName.trim().split(/\s+/);
  return { firstName, lastName: rest.join(" ") || "Customer" };
}

export function webhookReference(payload: unknown) {
  const event = payload as BolddWebhookPayload;
  return event?.data?.reference ?? event?.data?.TransDetails?.transref ?? event?.TrackingID ?? event?.TrackingRef ?? event?.Reference ?? null;
}

export function webhookPaymentChannel(payload: unknown) {
  const event = payload as BolddWebhookPayload;
  return event?.data?.paid_through ?? event?.paid_through ?? null;
}

export function isVerifiedBolddPayment(response: BolddVerification, expectedReference: string | string[], expectedAmount: number) {
  const data = response.data;
  const actualReference = data?.reference ?? response.reference;
  const actualAmount = Number(data?.charged_amount ?? data?.amount);
  const expectedReferences = Array.isArray(expectedReference) ? expectedReference : [expectedReference];
  return Boolean(
    response.status &&
      data?.responsecode === "01" &&
      actualReference && expectedReferences.includes(actualReference) &&
      data.currency?.toUpperCase() === "NGN" &&
      Number.isFinite(actualAmount) &&
      Math.round(actualAmount * 100) === expectedAmount * 100,
  );
}

export function isPendingBolddPayment(response: BolddVerification) {
  return response.data?.responsecode === "00";
}

async function bolddFetch(path: string, body: Record<string, unknown>) {
  if (!ENV.bolddSecretKey) throw new Error("Boldd is not configured with a live server secret key.");
  const response = await fetch(`${BOLDD_API}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ENV.bolddSecretKey}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  const raw = await response.text();
  let data: unknown = null;
  try { data = JSON.parse(raw); } catch { /* provider returned non-JSON */ }
  if (!response.ok) throw new Error(`Boldd request failed (${response.status}).`);
  return data;
}

export async function createBolddCheckout(input: { fullName: string; email: string; phone: string; amount: number; reference: string; redirectUrl: string }) {
  const { firstName, lastName } = names(input.fullName);
  const result = await bolddFetch("/business/initiatetrans", {
    amount: String(input.amount),
    fname: firstName,
    lname: lastName,
    customer_email: input.email,
    phone: input.phone,
    reference: input.reference,
    currency: "NGN",
    redirecturl: input.redirectUrl,
    meta_data: { campaigncloud_reference: input.reference },
  }) as { status?: boolean; reference?: string; authorization_url?: string };
  if (!result.status || !result.authorization_url || !result.reference) throw new Error("Boldd did not return a valid checkout session.");
  return { checkoutUrl: result.authorization_url, providerReference: result.reference };
}

async function verifyBolddPayment(reference: string) {
  return bolddFetch("/business/verifytrans", { reference }) as Promise<BolddVerification>;
}

async function recordWebhook(input: { providerReference: string | null; eventType: string | null; status: "received" | "verified" | "rejected" | "processed" | "ignored"; walletTransactionId?: number | null; payload: unknown; verification?: unknown; detail: string }) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable.");
  await db.insert(paymentWebhookEvents).values({
    provider: PROVIDER,
    providerReference: input.providerReference,
    eventType: input.eventType,
    processingStatus: input.status,
    walletTransactionId: input.walletTransactionId ?? null,
    payload: trimmedJson(input.payload),
    verificationPayload: input.verification ? trimmedJson(input.verification) : null,
    detail: input.detail,
  });
}

export async function processBolddWebhook(payload: unknown) {
  const event = payload as BolddWebhookPayload;
  const reference = webhookReference(payload);
  const eventType = event?.event_type?.toLowerCase() ?? null;
  if (!reference || eventType !== "transactions" || webhookPaymentChannel(payload) !== "paylink") {
    await recordWebhook({ providerReference: reference, eventType, status: "ignored", payload, detail: "Unsupported or incomplete provider notification." });
    return { httpStatus: 200, outcome: "ignored" as const };
  }

  const db = await getDb();
  if (!db) throw new Error("Database unavailable.");
  const transaction = await db.select().from(walletTransactions).where(and(or(eq(walletTransactions.reference, reference), eq(walletTransactions.providerReference, reference)), eq(walletTransactions.provider, PROVIDER))).limit(1);
  const pending = transaction[0];
  if (!pending) {
    await recordWebhook({ providerReference: reference, eventType, status: "ignored", payload, detail: "No CampaignCloud payment intent matches this reference." });
    return { httpStatus: 200, outcome: "ignored" as const };
  }

  let verification: BolddVerification;
  try {
    verification = await verifyBolddPayment(reference);
  } catch (error) {
    await recordWebhook({ providerReference: reference, eventType, status: "received", walletTransactionId: pending.id, payload, detail: error instanceof Error ? error.message : "Provider verification was unavailable." });
    return { httpStatus: 503, outcome: "retry" as const };
  }

  if (!isVerifiedBolddPayment(verification, [pending.reference, pending.providerReference].filter((value): value is string => Boolean(value)), pending.amount)) {
    if (isPendingBolddPayment(verification)) {
      await recordWebhook({ providerReference: reference, eventType, status: "received", walletTransactionId: pending.id, payload, verification, detail: "Boldd reports this payment is still pending; no local state was changed." });
      return { httpStatus: 200, outcome: "pending" as const };
    }
    await db.transaction(async (tx) => {
      await tx.update(walletTransactions).set({ status: "void", note: "Boldd could not verify the expected amount and reference" }).where(and(eq(walletTransactions.id, pending.id), eq(walletTransactions.status, "pending")));
      if (pending.campaignId) await tx.update(workspaceCampaigns).set({ paymentStatus: "unpaid", reviewStatus: "not_submitted" }).where(and(eq(workspaceCampaigns.id, pending.campaignId), eq(workspaceCampaigns.accountId, pending.accountId), eq(workspaceCampaigns.paymentStatus, "pending_online")));
    });
    await recordWebhook({ providerReference: reference, eventType, status: "rejected", walletTransactionId: pending.id, payload, verification, detail: "Provider verification did not confirm the expected NGN amount and reference." });
    return { httpStatus: 200, outcome: "rejected" as const };
  }

  const confirmedProviderReference = verification.data?.reference ?? verification.reference ?? pending.providerReference ?? reference;
  const processed = await db.transaction(async (tx) => {
    const confirmation = await tx.update(walletTransactions).set({ status: "confirmed", providerReference: confirmedProviderReference, note: pending.campaignId ? "Boldd payment confirmed for campaign review" : "Boldd wallet funding confirmed" }).where(and(eq(walletTransactions.id, pending.id), eq(walletTransactions.status, "pending")));
    if (Number(confirmation[0].affectedRows ?? 0) === 0) return false;
    if (pending.campaignId) {
      await tx.update(workspaceCampaigns).set({ paymentStatus: "paid", reviewStatus: "pending_review" }).where(and(eq(workspaceCampaigns.id, pending.campaignId), eq(workspaceCampaigns.accountId, pending.accountId), eq(workspaceCampaigns.paymentStatus, "pending_online")));
    } else {
      await tx.update(workspaceWallets).set({ balance: sql`${workspaceWallets.balance} + ${pending.amount}` }).where(eq(workspaceWallets.accountId, pending.accountId));
    }
    return true;
  });

  if (processed && pending.campaignId) {
    await recordPartnerCommissionForPaidCampaign(pending.campaignId).catch((error: unknown) => {
      console.error("[Partner commission] provider-payment record failed", error);
    });
  }

  await recordWebhook({ providerReference: reference, eventType, status: processed ? "processed" : "verified", walletTransactionId: pending.id, payload, verification, detail: processed ? "Verified Boldd payment applied once." : "Verified duplicate delivery; no second balance or campaign update applied." });
  return { httpStatus: 200, outcome: processed ? "processed" as const : "duplicate" as const };
}

export async function bolddWebhookHandler(req: Request, res: Response) {
  try {
    const result = await processBolddWebhook(req.body);
    return res.status(result.httpStatus).json({ received: true, outcome: result.outcome });
  } catch (error) {
    console.error("[Boldd webhook] processing failed", error);
    return res.status(503).json({ received: false, message: "Payment verification is temporarily unavailable." });
  }
}
