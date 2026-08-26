import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { campaignLgas, campaignStates, paymentWebhookEvents, walletTransactions, workspaceAccounts, workspaceCampaigns, workspaceWallets } from "../drizzle/schema";
import { getDb } from "./db";
import { isPendingBolddPayment, isVerifiedBolddPayment, processBolddWebhook, webhookPaymentChannel, webhookReference } from "./bolddPayments";

describe("Boldd payment verification guards", () => {
  const reference = "CCP-ABC123";
  const confirmed = { status: true, reference, data: { responsecode: "01", trans_status: "Successful", amount: "4500.00", currency: "NGN", reference } };

  it("accepts only a successful NGN verification that exactly matches the local reference and amount", () => {
    expect(isVerifiedBolddPayment(confirmed, reference, 4500)).toBe(true);
    expect(isVerifiedBolddPayment(confirmed, reference, 4501)).toBe(false);
    expect(isVerifiedBolddPayment({ ...confirmed, data: { ...confirmed.data, reference: "CCP-OTHER" } }, reference, 4500)).toBe(false);
    expect(isVerifiedBolddPayment({ ...confirmed, data: { ...confirmed.data, currency: "USD" } }, reference, 4500)).toBe(false);
    expect(isVerifiedBolddPayment({ ...confirmed, data: { ...confirmed.data, reference: "BOLDD-PROVIDER-REF" } }, [reference, "BOLDD-PROVIDER-REF"], 4500)).toBe(true);
  });

  it("extracts references and the paylink channel from documented and dynamic-transfer callback forms", () => {
    expect(webhookReference({ data: { reference } })).toBe(reference);
    expect(webhookReference({ data: { TransDetails: { transref: reference } } })).toBe(reference);
    expect(webhookReference({ event_type: "transactions", TrackingID: reference, Reference: "CHK-PROVIDER" })).toBe(reference);
    expect(webhookPaymentChannel({ data: { paid_through: "paylink" } })).toBe("paylink");
    expect(webhookPaymentChannel({ paid_through: "paylink" })).toBe("paylink");
    expect(webhookReference({ data: {} })).toBeNull();
  });

  it("keeps locally-created payment intents pending until Boldd confirms a terminal outcome", () => {
    expect(isPendingBolddPayment({ status: false, data: { responsecode: "00", trans_status: "Pending" } })).toBe(true);
    expect(isPendingBolddPayment(confirmed)).toBe(false);
  });
});

describe.runIf(Boolean(process.env.DATABASE_URL && process.env.BOLDD_SECRET_KEY))("Boldd webhook persistence", () => {
  it("credits once after verification, rejects mismatches, and ignores unmatched callbacks", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database is unavailable.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    const accountResult = await db.insert(workspaceAccounts).values({ fullName: "Webhook Validation", organization: "CampaignCloud QA", email: `webhook.${nonce}@example.com`, phone: "08000000000", passwordHash: "test-only-password-hash", role: "user" });
    const accountId = Number(accountResult[0].insertId);
    const validReference = `BOLDD-VALID-${nonce}`;
    const mismatchReference = `BOLDD-MISMATCH-${nonce}`;
    const campaignReference = `BOLDD-CAMPAIGN-${nonce}`;
    const unknownReference = `BOLDD-UNKNOWN-${nonce}`;
    const malformedReference = `BOLDD-MALFORMED-${nonce}`;
    const dynamicProviderReference = `CHK-DYNAMIC-${nonce}`;
    const validLocalReference = `CCP-VALID-${nonce}`;
    const dynamicLocalReference = `CCP-DYNAMIC-${nonce}`;
    const mismatchLocalReference = `CCP-MISMATCH-${nonce}`;
    const campaignLocalReference = `CCP-CAMPAIGN-${nonce}`;
    let validTransactionId: number | undefined;
    let campaignTransactionId: number | undefined;
    let mismatchTransactionId: number | undefined;
    let dynamicTransactionId: number | undefined;

    const respond = (reference: string, amount: string) => vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ status: true, reference, data: { responsecode: "01", trans_status: "Successful", amount, currency: "NGN", reference } }), { status: 200, headers: { "Content-Type": "application/json" } }))));

    try {
      await db.insert(workspaceWallets).values({ accountId, balance: 0 });
      const validTransactionResult = await db.insert(walletTransactions).values({ accountId, amount: 100, type: "online_payment", status: "pending", reference: validLocalReference, provider: "boldd", providerReference: validReference, note: "Test pending payment" });
      validTransactionId = Number(validTransactionResult[0].insertId);
      respond(validReference, "100.00");
      const callback = { event_type: "transactions", data: { reference: validReference, paid_through: "paylink" } };
      expect((await processBolddWebhook(callback)).outcome).toBe("processed");
      expect((await processBolddWebhook(callback)).outcome).toBe("duplicate");
      const creditedWallet = await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, accountId)).limit(1);
      expect(creditedWallet[0]?.balance).toBe(100);
      const dynamicTransactionResult = await db.insert(walletTransactions).values({ accountId, amount: 150, type: "online_payment", status: "pending", reference: dynamicLocalReference, provider: "boldd", providerReference: dynamicProviderReference, note: "Test dynamic transfer wallet funding" });
      dynamicTransactionId = Number(dynamicTransactionResult[0].insertId);
      respond(dynamicProviderReference, "150.00");
      const dynamicTransferCallback = { event_type: "transactions", event_status: "success", paid_through: "paylink", TrackingID: dynamicLocalReference, TrackingRef: dynamicLocalReference, Reference: dynamicProviderReference, AmountPaid: "150.00" };
      expect((await processBolddWebhook(dynamicTransferCallback)).outcome).toBe("processed");
      expect((await processBolddWebhook(dynamicTransferCallback)).outcome).toBe("duplicate");
      const creditedAfterDynamicTransfer = await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, accountId)).limit(1);
      expect(creditedAfterDynamicTransfer[0]?.balance).toBe(250);
      const confirmedDynamicTransaction = await db.select().from(walletTransactions).where(eq(walletTransactions.id, dynamicTransactionId)).limit(1);
      expect(confirmedDynamicTransaction[0]).toMatchObject({ status: "confirmed", providerReference: dynamicProviderReference });
      expect((await processBolddWebhook({ event_type: "refund", data: { reference: validReference, paid_through: "paylink" } })).outcome).toBe("ignored");
      const unchangedAfterUnsupportedEvent = await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, accountId)).limit(1);
      expect(unchangedAfterUnsupportedEvent[0]?.balance).toBe(250);
      expect((await processBolddWebhook({ event_type: "transactions", data: { reference: malformedReference } })).outcome).toBe("ignored");
      const validAfterMalformedEvent = await db.select().from(walletTransactions).where(eq(walletTransactions.id, validTransactionId!)).limit(1);
      expect(validAfterMalformedEvent[0]?.status).toBe("confirmed");
      const unchangedAfterMalformedEvent = await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, accountId)).limit(1);
      expect(unchangedAfterMalformedEvent[0]?.balance).toBe(250);

      const stateResult = await db.insert(campaignStates).values({ name: `Webhook test state ${nonce}` });
      const stateId = Number(stateResult[0].insertId);
      const lgaResult = await db.insert(campaignLgas).values({ stateId, name: `Webhook test lga ${nonce}`, estimatedReach: 10 });
      const lgaId = Number(lgaResult[0].insertId);
      const campaignResult = await db.insert(workspaceCampaigns).values({ accountId, type: "SMS", stateId, lgaId, requestedQuantity: 1, amount: 300, dedicatedNumber: "no", paymentStatus: "pending_online", reviewStatus: "not_submitted", deliveryStatus: "not_scheduled" });
      const campaignId = Number(campaignResult[0].insertId);
      const campaignTransactionResult = await db.insert(walletTransactions).values({ accountId, campaignId, amount: 300, type: "online_payment", status: "pending", reference: campaignLocalReference, provider: "boldd", providerReference: campaignReference, note: "Test direct campaign payment" });
      campaignTransactionId = Number(campaignTransactionResult[0].insertId);
      expect((await processBolddWebhook({ event_type: "transactions", data: { reference: campaignReference } })).outcome).toBe("ignored");
      const pendingCampaignAfterMalformedEvent = await db.select().from(workspaceCampaigns).where(eq(workspaceCampaigns.id, campaignId)).limit(1);
      expect(pendingCampaignAfterMalformedEvent[0]).toMatchObject({ paymentStatus: "pending_online", reviewStatus: "not_submitted" });
      respond(campaignReference, "300.00");
      expect((await processBolddWebhook({ event_type: "transactions", data: { reference: campaignReference, paid_through: "paylink" } })).outcome).toBe("processed");
      const paidCampaign = await db.select().from(workspaceCampaigns).where(eq(workspaceCampaigns.id, campaignId)).limit(1);
      expect(paidCampaign[0]).toMatchObject({ paymentStatus: "paid", reviewStatus: "pending_review" });
      const unchangedWallet = await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, accountId)).limit(1);
      expect(unchangedWallet[0]?.balance).toBe(250);

      const mismatchTransactionResult = await db.insert(walletTransactions).values({ accountId, amount: 200, type: "online_payment", status: "pending", reference: mismatchLocalReference, provider: "boldd", providerReference: mismatchReference, note: "Test mismatched payment" });
      mismatchTransactionId = Number(mismatchTransactionResult[0].insertId);
      respond(mismatchReference, "199.00");
      expect((await processBolddWebhook({ event_type: "transactions", data: { reference: mismatchReference, paid_through: "paylink" } })).outcome).toBe("rejected");
      const mismatched = await db.select().from(walletTransactions).where(eq(walletTransactions.reference, mismatchLocalReference)).limit(1);
      expect(mismatched[0]?.status).toBe("void");

      respond(unknownReference, "100.00");
      expect((await processBolddWebhook({ event_type: "transactions", data: { reference: unknownReference, paid_through: "paylink" } })).outcome).toBe("ignored");
      const events = await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.walletTransactionId, mismatched[0]!.id));
      expect(events.some((event) => event.processingStatus === "rejected")).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      for (const transactionId of [validTransactionId, dynamicTransactionId, campaignTransactionId, mismatchTransactionId]) if (transactionId) await db.delete(paymentWebhookEvents).where(eq(paymentWebhookEvents.walletTransactionId, transactionId));
      await db.delete(paymentWebhookEvents).where(eq(paymentWebhookEvents.providerReference, unknownReference));
      await db.delete(paymentWebhookEvents).where(eq(paymentWebhookEvents.providerReference, validReference));
      await db.delete(paymentWebhookEvents).where(eq(paymentWebhookEvents.providerReference, malformedReference));
      await db.delete(walletTransactions).where(eq(walletTransactions.accountId, accountId));
      await db.delete(workspaceCampaigns).where(eq(workspaceCampaigns.accountId, accountId));
      await db.delete(campaignLgas).where(eq(campaignLgas.name, `Webhook test lga ${nonce}`));
      await db.delete(campaignStates).where(eq(campaignStates.name, `Webhook test state ${nonce}`));
      await db.delete(workspaceWallets).where(eq(workspaceWallets.accountId, accountId));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, accountId));
    }
  }, 30_000);
});
