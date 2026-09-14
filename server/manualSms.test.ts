import { eq, inArray } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { manualSmsCampaigns, manualSmsDeliveryRefunds, manualSmsDeliveryReports, manualSmsPricing, manualSmsProviderBatches, walletTransactions, workspaceAccounts, workspaceSessions, workspaceWallets } from "../drizzle/schema";
import { getDb } from "./db";
import { getManualSmsPricing, hollaTagsDeliveryHandler, isManualSmsFinalDeliveryStatus, isManualSmsRefundableDeliveryStatus, manualSmsPageCount, maskManualRecipient, normalizeHollaTagsDeliveryStatus, normalizeManualRecipients, parseHollaTagsSubmissionResponse, pollManualSmsDeliveryReports, redactProviderResponse, shouldCompleteManualSms, submitManualSmsCampaign, validateManualSenderId } from "./manualSms";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { hashSessionToken, WORKSPACE_SESSION_COOKIE } from "./workspaceAuth";

describe("Manual SMS input safeguards", () => {
  it("normalizes local Nigerian numbers, deduplicates recipients, and never returns an unmasked display value", () => {
    const recipients = normalizeManualRecipients("08030000000\n2348030000000, +2348012345678");
    expect(recipients.map((recipient) => recipient.number)).toEqual(["2348030000000", "2348012345678"]);
    expect(recipients.map((recipient) => recipient.masked)).toEqual(["23480••••000", "23480••••678"]);
    expect(recipients[0]?.masked).not.toContain(recipients[0]?.number ?? "");
  });

  it("rejects malformed phone numbers and recipient lists above the Manual SMS cap", () => {
    expect(() => normalizeManualRecipients("0803-not-a-phone")).toThrow("Invalid phone number format");
    const overLimit = Array.from({ length: 5_001 }, (_, index) => `23480${String(index).padStart(8, "0")}`).join("\n");
    expect(() => normalizeManualRecipients(overLimit)).toThrow("up to 5,000 unique recipients");
  });

  it("enforces HollaTags-compatible sender IDs", () => {
    expect(validateManualSenderId("CampaignAI")).toBe("CampaignAI");
    expect(validateManualSenderId("1234567890123456")).toBe("1234567890123456");
    expect(() => validateManualSenderId("Sender ID too long")).toThrow("Sender ID must be");
    expect(maskManualRecipient("2348030000000")).toBe("23480••••000");
  });

  it("redacts recipient numbers from provider batch audit text", () => {
    const response = redactProviderResponse("2348030000000,provider-message-id~08012345678,another-message-id");
    expect(response).toContain("23480••••000");
    expect(response).toContain("23480••••678");
    expect(response).not.toContain("2348030000000");
    expect(response).not.toContain("08012345678");
  });

  it("parses accepted provider message IDs and rejects provider business errors without exposing recipient numbers in audit text", () => {
    const recipients = normalizeManualRecipients("2348030000000\n2348012345678");
    const accepted = parseHollaTagsSubmissionResponse("2348030000000,msg-001~2348012345678,msg-002", recipients);
    expect(accepted.error).toBeNull();
    expect(accepted.accepted).toHaveLength(2);
    expect(accepted.messageIds).toEqual(expect.arrayContaining([
      expect.objectContaining({ recipientMasked: "23480••••000", providerMessageId: "msg-001", recipientLookupHash: expect.stringMatching(/^[a-f0-9]{64}$/) }),
      expect.objectContaining({ recipientMasked: "23480••••678", providerMessageId: "msg-002", recipientLookupHash: expect.stringMatching(/^[a-f0-9]{64}$/) }),
    ]));
    expect(accepted.response).not.toContain("2348030000000");
    const rejected = parseHollaTagsSubmissionResponse("error_credit", recipients);
    expect(rejected.accepted).toHaveLength(0);
    expect(rejected.error).toBe("error_credit");
  });

  it("completes only fully submitted campaigns with a delivered report for every accepted recipient", () => {
    expect(shouldCompleteManualSms("submitted", 2, ["DELIVRD", "DELIVRD"])).toBe(true);
    expect(shouldCompleteManualSms("submitted", 2, ["DELIVRD"])).toBe(false);
    expect(shouldCompleteManualSms("partial", 2, ["DELIVRD", "DELIVRD"])).toBe(false);
    expect(shouldCompleteManualSms("submitted", 2, ["DELIVRD", "UNDELIV"])).toBe(false);
  });

  it("charges one page through 160 characters and adds a page for each additional 160 characters", () => {
    expect(manualSmsPageCount("Thank You this is a test message")).toBe(1);
    expect(manualSmsPageCount("a".repeat(160))).toBe(1);
    expect(manualSmsPageCount("a".repeat(161))).toBe(2);
    expect(manualSmsPageCount("   ")).toBe(1);
  });

  it("normalizes supported HollaTags delivery states without treating business errors as a status", () => {
    expect(normalizeHollaTagsDeliveryStatus("DELIVRD")).toBe("DELIVRD");
    expect(normalizeHollaTagsDeliveryStatus("undeliv\n")).toBe("UNDELIV");
    expect(normalizeHollaTagsDeliveryStatus("error_credit")).toBeNull();
    expect(isManualSmsFinalDeliveryStatus("DELIVRD")).toBe(true);
    expect(isManualSmsFinalDeliveryStatus("SUBMITTED")).toBe(false);
    expect(isManualSmsRefundableDeliveryStatus("UNDELIV")).toBe(true);
    expect(isManualSmsRefundableDeliveryStatus("EXPIRED")).toBe(true);
    expect(isManualSmsRefundableDeliveryStatus("DELIVRD")).toBe(false);
    expect(isManualSmsRefundableDeliveryStatus("UNKNOWN")).toBe(false);
  });
});

describe.runIf(Boolean(process.env.DATABASE_URL))("Manual SMS provider failure safeguard", () => {
  it("refunds the full reservation and retains only safe aggregate records when HollaTags rejects a request", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database is unavailable.");
    const pricing = await getManualSmsPricing();
    if (!pricing || pricing.status !== "active") throw new Error("An active Manual SMS price is required for this regression test.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    const recipient = "2348012345678";
    const initialBalance = pricing.pricePerPage + 19;
    const accountResult = await db.insert(workspaceAccounts).values({ fullName: "Manual SMS Failure QA", organization: "CampaignCloud QA", email: `manual.sms.failure.${nonce}@example.com`, phone: `080${nonce.slice(-8)}`, passwordHash: "test-only" });
    const accountId = Number(accountResult[0].insertId);
    const adminResult = await db.insert(workspaceAccounts).values({ fullName: "Manual SMS Failure Admin", organization: "CampaignCloud QA", email: `manual.sms.failure.admin.${nonce}@example.com`, phone: `090${nonce.slice(-8)}`, passwordHash: "test-only", role: "admin" });
    const adminId = Number(adminResult[0].insertId);
    const userSessionToken = `manual-sms-user-${nonce}`;
    const adminSessionToken = `manual-sms-admin-${nonce}`;

    try {
      await db.insert(workspaceWallets).values({ accountId, balance: initialBalance });
      await db.insert(workspaceSessions).values([
        { accountId, tokenHash: hashSessionToken(userSessionToken), expiresAt: new Date(Date.now() + 60_000) },
        { accountId: adminId, tokenHash: hashSessionToken(adminSessionToken), expiresAt: new Date(Date.now() + 60_000) },
      ]);
      vi.stubGlobal("fetch", vi.fn(async () => new Response("error_credit", { status: 200, headers: { "Content-Type": "text/plain" } })));

      const userContext = { req: { headers: { cookie: `${WORKSPACE_SESSION_COOKIE}=${userSessionToken}` }, protocol: "https", get: () => "example.test" }, res: { clearCookie: () => undefined, cookie: () => undefined } } as unknown as TrpcContext;
      const adminContext = { req: { headers: { cookie: `${WORKSPACE_SESSION_COOKIE}=${adminSessionToken}` }, protocol: "https", get: () => "example.test" }, res: { clearCookie: () => undefined, cookie: () => undefined } } as unknown as TrpcContext;
      const userCaller = appRouter.createCaller(userContext);
      const adminCaller = appRouter.createCaller(adminContext);
      const result = await userCaller.workspace.submitManualSms({ recipients: recipient, senderId: "QATest", message: "Controlled failure validation", consentConfirmed: true });
      expect(result).toMatchObject({ recipientCount: 1, acceptedCount: 0, chargedAmount: 0, refundAmount: pricing.pricePerPage, status: "failed", detail: "error_credit" });

      const campaign = (await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.id, result.campaignId)).limit(1))[0];
      const batches = await db.select().from(manualSmsProviderBatches).where(eq(manualSmsProviderBatches.manualSmsCampaignId, result.campaignId));
      const wallet = (await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, accountId)).limit(1))[0];
      const transactions = await db.select().from(walletTransactions).where(eq(walletTransactions.accountId, accountId));

      expect(campaign).toMatchObject({ status: "failed", statusDetail: "error_credit", recipientCount: 1, messagePages: 1, pricePerPage: pricing.pricePerPage, amount: pricing.pricePerPage });
      expect(wallet?.balance).toBe(initialBalance);
      expect(transactions).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: "manual_sms_debit", amount: -pricing.pricePerPage, manualSmsCampaignId: result.campaignId }),
        expect.objectContaining({ type: "manual_sms_refund", amount: pricing.pricePerPage, manualSmsCampaignId: result.campaignId }),
      ]));
      expect(batches).toHaveLength(1);
      expect(batches[0]).toMatchObject({ status: "failed", providerResponse: "error_credit" });
      expect(JSON.stringify({ campaign, batches })).not.toContain(recipient);
      const reports = await db.select().from(manualSmsDeliveryReports).where(eq(manualSmsDeliveryReports.manualSmsProviderBatchId, batches[0]!.id));
      expect(reports).toHaveLength(0);

      const userOverview = await userCaller.workspace.overview();
      const administratorDashboard = await adminCaller.workspace.admin.dashboard();
      const userHistory = userOverview.manualSmsCampaigns.find((item) => item.id === result.campaignId);
      const administratorActivity = administratorDashboard.manualSmsCampaigns.find((item) => item.id === result.campaignId);

      expect(userHistory).toMatchObject({ status: "failed", statusDetail: "error_credit", message: "Controlled failure validation", recipientCount: 1, acceptedCount: 0, amount: pricing.pricePerPage });
      expect(administratorActivity).toMatchObject({ status: "failed", statusDetail: "error_credit", recipientCount: 1, acceptedCount: 0, amount: pricing.pricePerPage });
      expect(administratorActivity).not.toHaveProperty("message");
      expect(JSON.stringify(administratorActivity)).not.toContain(recipient);
    } finally {
      vi.unstubAllGlobals();
      const campaigns = await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.accountId, accountId));
      const campaignIds = campaigns.map((campaign) => campaign.id);
      if (campaignIds.length) {
        const batches = await db.select().from(manualSmsProviderBatches).where(inArray(manualSmsProviderBatches.manualSmsCampaignId, campaignIds));
        const batchIds = batches.map((batch) => batch.id);
        if (batchIds.length) await db.delete(manualSmsDeliveryReports).where(inArray(manualSmsDeliveryReports.manualSmsProviderBatchId, batchIds));
        await db.delete(manualSmsProviderBatches).where(inArray(manualSmsProviderBatches.manualSmsCampaignId, campaignIds));
        await db.delete(manualSmsCampaigns).where(inArray(manualSmsCampaigns.id, campaignIds));
      }
      await db.delete(walletTransactions).where(eq(walletTransactions.accountId, accountId));
      await db.delete(workspaceWallets).where(eq(workspaceWallets.accountId, accountId));
      await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, accountId));
      await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, adminId));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, accountId));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, adminId));
    }
  }, 15_000);

  it("marks an accepted campaign completed only after a controlled DELIVRD callback and keeps the recipient masked", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database is unavailable.");
    const pricing = await getManualSmsPricing();
    if (!pricing) throw new Error("A Manual SMS price is required for this regression test.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    const accountResult = await db.insert(workspaceAccounts).values({ fullName: "Manual SMS Callback QA", organization: "CampaignCloud QA", email: `manual.sms.callback.${nonce}@example.com`, phone: `081${nonce.slice(-8)}`, passwordHash: "test-only" });
    const accountId = Number(accountResult[0].insertId);

    try {
      const campaignResult = await db.insert(manualSmsCampaigns).values({ accountId, senderId: "QATest", message: "Controlled callback validation", recipientCount: 1, messagePages: 1, pricePerPage: pricing.pricePerPage, amount: pricing.pricePerPage, consentConfirmed: "yes", status: "submitted" });
      const campaignId = Number(campaignResult[0].insertId);
      const providerMessageId = `qa-message-${nonce}`;
      const callbackToken = `qa-callback-${nonce}`;
      const batchResult = await db.insert(manualSmsProviderBatches).values({ manualSmsCampaignId: campaignId, batchIndex: 0, recipientCount: 1, acceptedRecipientCount: 1, messageUuid: `qa-uuid-${nonce}`, callbackToken, status: "accepted", providerResponse: "sent" });
      const batchId = Number(batchResult[0].insertId);
      await db.insert(manualSmsDeliveryReports).values({ manualSmsProviderBatchId: batchId, providerMessageId, recipientMasked: "23480••••678", status: "SUBMITTED" });
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };

      await hollaTagsDeliveryHandler({ params: { token: callbackToken }, body: { message_id: providerMessageId, status: "DELIVRD", status_code: "0", operator: "QA carrier" } } as never, res as never);

      const campaign = (await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.id, campaignId)).limit(1))[0];
      const report = (await db.select().from(manualSmsDeliveryReports).where(eq(manualSmsDeliveryReports.manualSmsProviderBatchId, batchId)).limit(1))[0];
      expect(campaign).toMatchObject({ status: "completed", statusDetail: null });
      expect(report).toMatchObject({ status: "DELIVRD", statusCode: "0", operator: "QA carrier", recipientMasked: "23480••••678" });
      expect(report?.recipientMasked).not.toContain("2348012345678");
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ status: "ok" });
    } finally {
      const campaigns = await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.accountId, accountId));
      const campaignIds = campaigns.map((campaign) => campaign.id);
      if (campaignIds.length) {
        const batches = await db.select().from(manualSmsProviderBatches).where(inArray(manualSmsProviderBatches.manualSmsCampaignId, campaignIds));
        const batchIds = batches.map((batch) => batch.id);
        if (batchIds.length) await db.delete(manualSmsDeliveryReports).where(inArray(manualSmsDeliveryReports.manualSmsProviderBatchId, batchIds));
        await db.delete(manualSmsProviderBatches).where(inArray(manualSmsProviderBatches.manualSmsCampaignId, campaignIds));
        await db.delete(manualSmsCampaigns).where(inArray(manualSmsCampaigns.id, campaignIds));
      }
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, accountId));
    }
  }, 15_000);

  it("automatically refunds one accepted recipient exactly once after a confirmed UNDELIV callback", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database is unavailable.");
    const pricing = await getManualSmsPricing();
    if (!pricing) throw new Error("A Manual SMS price is required for this regression test.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    const accountResult = await db.insert(workspaceAccounts).values({ fullName: "Manual SMS Delivery Refund QA", organization: "CampaignCloud QA", email: `manual.sms.delivery.refund.${nonce}@example.com`, phone: `086${nonce.slice(-8)}`, passwordHash: "test-only" });
    const accountId = Number(accountResult[0].insertId);
    const sessionToken = `manual-sms-delivery-refund-${nonce}`;

    try {
      await db.insert(workspaceWallets).values({ accountId, balance: 0 });
      await db.insert(workspaceSessions).values({ accountId, tokenHash: hashSessionToken(sessionToken), expiresAt: new Date(Date.now() + 60_000) });
      const campaignResult = await db.insert(manualSmsCampaigns).values({ accountId, senderId: "QATest", message: "Controlled delivery refund", recipientCount: 1, messagePages: 1, pricePerPage: pricing.pricePerPage, amount: pricing.pricePerPage, consentConfirmed: "yes", status: "submitted" });
      const campaignId = Number(campaignResult[0].insertId);
      const providerMessageId = `qa-refund-message-${nonce}`;
      const callbackToken = `qa-refund-callback-${nonce}`;
      const batchResult = await db.insert(manualSmsProviderBatches).values({ manualSmsCampaignId: campaignId, batchIndex: 0, recipientCount: 1, acceptedRecipientCount: 1, messageUuid: `qa-refund-uuid-${nonce}`, callbackToken, status: "accepted", providerResponse: "sent" });
      const batchId = Number(batchResult[0].insertId);
      const reportResult = await db.insert(manualSmsDeliveryReports).values({ manualSmsProviderBatchId: batchId, providerMessageId, recipientMasked: "23480••••678", status: "SUBMITTED" });
      const reportId = Number(reportResult[0].insertId);
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      const callback = { params: { token: callbackToken }, body: { message_id: providerMessageId, status: "UNDELIV", status_code: "255", operator: "QA carrier" } } as never;

      await hollaTagsDeliveryHandler(callback, res as never);
      await hollaTagsDeliveryHandler(callback, res as never);

      const [campaign] = await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.id, campaignId)).limit(1);
      const [wallet] = await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, accountId)).limit(1);
      const refunds = await db.select().from(manualSmsDeliveryRefunds).where(eq(manualSmsDeliveryRefunds.manualSmsDeliveryReportId, reportId));
      const refundTransactions = await db.select().from(walletTransactions).where(eq(walletTransactions.manualSmsCampaignId, campaignId));
      const userContext = { req: { headers: { cookie: `${WORKSPACE_SESSION_COOKIE}=${sessionToken}` }, protocol: "https", get: () => "example.test" }, res: { clearCookie: () => undefined, cookie: () => undefined } } as unknown as TrpcContext;
      const userOverview = await appRouter.createCaller(userContext).workspace.overview();
      const userHistory = userOverview.manualSmsCampaigns.find((item) => item.id === campaignId);

      expect(wallet?.balance).toBe(pricing.pricePerPage);
      expect(refunds).toHaveLength(1);
      expect(refunds[0]).toMatchObject({ accountId, manualSmsCampaignId: campaignId, amount: pricing.pricePerPage, status: "confirmed" });
      expect(refundTransactions.filter((transaction) => transaction.type === "manual_sms_refund")).toHaveLength(1);
      expect(campaign).toMatchObject({ status: "partial" });
      expect(campaign?.statusDetail).toContain(`Automatic wallet refund of ₦${pricing.pricePerPage.toLocaleString("en-NG")}`);
      expect(userHistory).toMatchObject({ refundedAmount: pricing.pricePerPage, deliveryFailureRefundAmount: pricing.pricePerPage, netChargedAmount: 0 });
      expect(JSON.stringify({ campaign, refunds, refundTransactions })).not.toContain("2348012345678");
    } finally {
      await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, accountId));
      const campaigns = await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.accountId, accountId));
      const campaignIds = campaigns.map((campaign) => campaign.id);
      if (campaignIds.length) {
        const batches = await db.select().from(manualSmsProviderBatches).where(inArray(manualSmsProviderBatches.manualSmsCampaignId, campaignIds));
        const batchIds = batches.map((batch) => batch.id);
        if (batchIds.length) {
          const reports = await db.select().from(manualSmsDeliveryReports).where(inArray(manualSmsDeliveryReports.manualSmsProviderBatchId, batchIds));
          const reportIds = reports.map((report) => report.id);
          if (reportIds.length) await db.delete(manualSmsDeliveryRefunds).where(inArray(manualSmsDeliveryRefunds.manualSmsDeliveryReportId, reportIds));
          await db.delete(manualSmsDeliveryReports).where(inArray(manualSmsDeliveryReports.manualSmsProviderBatchId, batchIds));
        }
        await db.delete(manualSmsProviderBatches).where(inArray(manualSmsProviderBatches.manualSmsCampaignId, campaignIds));
        await db.delete(manualSmsCampaigns).where(inArray(manualSmsCampaigns.id, campaignIds));
      }
      await db.delete(walletTransactions).where(eq(walletTransactions.accountId, accountId));
      await db.delete(workspaceWallets).where(eq(workspaceWallets.accountId, accountId));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, accountId));
    }
  }, 15_000);

  it("reconciles a pending provider message through the report API and completes the campaign without retaining a raw recipient", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database is unavailable.");
    const pricing = await getManualSmsPricing();
    if (!pricing) throw new Error("A Manual SMS price is required for this regression test.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    const accountResult = await db.insert(workspaceAccounts).values({ fullName: "Manual SMS Poll QA", organization: "CampaignCloud QA", email: `manual.sms.poll.${nonce}@example.com`, phone: `082${nonce.slice(-8)}`, passwordHash: "test-only" });
    const accountId = Number(accountResult[0].insertId);

    try {
      const campaignResult = await db.insert(manualSmsCampaigns).values({ accountId, senderId: "QATest", message: "Controlled poll validation", recipientCount: 1, messagePages: 1, pricePerPage: pricing.pricePerPage, amount: pricing.pricePerPage, consentConfirmed: "yes", status: "submitted" });
      const campaignId = Number(campaignResult[0].insertId);
      const batchResult = await db.insert(manualSmsProviderBatches).values({ manualSmsCampaignId: campaignId, batchIndex: 0, recipientCount: 1, acceptedRecipientCount: 1, messageUuid: `qa-poll-uuid-${nonce}`, callbackToken: `qa-poll-token-${nonce}`, status: "accepted", providerResponse: "sent" });
      const batchId = Number(batchResult[0].insertId);
      await db.insert(manualSmsDeliveryReports).values({ manualSmsProviderBatchId: batchId, providerMessageId: `qa-poll-message-${nonce}`, recipientMasked: "23480••••678", status: "SUBMITTED" });
      vi.stubGlobal("fetch", vi.fn(async () => new Response("DELIVRD", { status: 200, headers: { "Content-Type": "text/plain" } })));

      const result = await pollManualSmsDeliveryReports({ accountId, campaignId });
      const campaign = (await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.id, campaignId)).limit(1))[0];
      const report = (await db.select().from(manualSmsDeliveryReports).where(eq(manualSmsDeliveryReports.manualSmsProviderBatchId, batchId)).limit(1))[0];
      expect(result).toMatchObject({ checkedCount: 1, updatedCount: 1, errorCount: 0, campaignStatuses: { [campaignId]: "completed" } });
      expect(campaign).toMatchObject({ status: "completed" });
      expect(report).toMatchObject({ status: "DELIVRD", recipientMasked: "23480••••678" });
      expect(report?.lastPolledAt).toBeInstanceOf(Date);
      expect(JSON.stringify(report)).not.toContain("2348012345678");
    } finally {
      vi.unstubAllGlobals();
      const campaigns = await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.accountId, accountId));
      const campaignIds = campaigns.map((campaign) => campaign.id);
      if (campaignIds.length) {
        const batches = await db.select().from(manualSmsProviderBatches).where(inArray(manualSmsProviderBatches.manualSmsCampaignId, campaignIds));
        const batchIds = batches.map((batch) => batch.id);
        if (batchIds.length) await db.delete(manualSmsDeliveryReports).where(inArray(manualSmsDeliveryReports.manualSmsProviderBatchId, batchIds));
        await db.delete(manualSmsProviderBatches).where(inArray(manualSmsProviderBatches.manualSmsCampaignId, campaignIds));
        await db.delete(manualSmsCampaigns).where(inArray(manualSmsCampaigns.id, campaignIds));
      }
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, accountId));
    }
  }, 15_000);

  it("refunds a provider-confirmed UNDELIV status found by scheduled reconciliation", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database is unavailable.");
    const pricing = await getManualSmsPricing();
    if (!pricing) throw new Error("A Manual SMS price is required for this regression test.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    const accountResult = await db.insert(workspaceAccounts).values({ fullName: "Manual SMS Poll Refund QA", organization: "CampaignCloud QA", email: `manual.sms.poll.refund.${nonce}@example.com`, phone: `087${nonce.slice(-8)}`, passwordHash: "test-only" });
    const accountId = Number(accountResult[0].insertId);

    try {
      await db.insert(workspaceWallets).values({ accountId, balance: 0 });
      const campaignResult = await db.insert(manualSmsCampaigns).values({ accountId, senderId: "QATest", message: "Controlled reconciliation refund", recipientCount: 1, messagePages: 1, pricePerPage: pricing.pricePerPage, amount: pricing.pricePerPage, consentConfirmed: "yes", status: "submitted" });
      const campaignId = Number(campaignResult[0].insertId);
      const batchResult = await db.insert(manualSmsProviderBatches).values({ manualSmsCampaignId: campaignId, batchIndex: 0, recipientCount: 1, acceptedRecipientCount: 1, messageUuid: `qa-poll-refund-uuid-${nonce}`, callbackToken: `qa-poll-refund-token-${nonce}`, status: "accepted", providerResponse: "sent" });
      const batchId = Number(batchResult[0].insertId);
      const reportResult = await db.insert(manualSmsDeliveryReports).values({ manualSmsProviderBatchId: batchId, providerMessageId: `qa-poll-refund-message-${nonce}`, recipientMasked: "23480••••678", status: "SUBMITTED" });
      const reportId = Number(reportResult[0].insertId);
      vi.stubGlobal("fetch", vi.fn(async () => new Response("UNDELIV", { status: 200, headers: { "Content-Type": "text/plain" } })));

      const result = await pollManualSmsDeliveryReports({ accountId, campaignId });
      const [wallet] = await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, accountId)).limit(1);
      const refunds = await db.select().from(manualSmsDeliveryRefunds).where(eq(manualSmsDeliveryRefunds.manualSmsDeliveryReportId, reportId));

      expect(result).toMatchObject({ checkedCount: 1, updatedCount: 1, errorCount: 0, refundedAmount: pricing.pricePerPage, refundedDeliveryCount: 1, campaignStatuses: { [campaignId]: "partial" } });
      expect(wallet?.balance).toBe(pricing.pricePerPage);
      expect(refunds).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
      const campaigns = await db.select().from(manualSmsCampaigns).where(eq(manualSmsCampaigns.accountId, accountId));
      const campaignIds = campaigns.map((campaign) => campaign.id);
      if (campaignIds.length) {
        const batches = await db.select().from(manualSmsProviderBatches).where(inArray(manualSmsProviderBatches.manualSmsCampaignId, campaignIds));
        const batchIds = batches.map((batch) => batch.id);
        if (batchIds.length) {
          const reports = await db.select().from(manualSmsDeliveryReports).where(inArray(manualSmsDeliveryReports.manualSmsProviderBatchId, batchIds));
          const reportIds = reports.map((report) => report.id);
          if (reportIds.length) await db.delete(manualSmsDeliveryRefunds).where(inArray(manualSmsDeliveryRefunds.manualSmsDeliveryReportId, reportIds));
          await db.delete(manualSmsDeliveryReports).where(inArray(manualSmsDeliveryReports.manualSmsProviderBatchId, batchIds));
        }
        await db.delete(manualSmsProviderBatches).where(inArray(manualSmsProviderBatches.manualSmsCampaignId, campaignIds));
        await db.delete(manualSmsCampaigns).where(inArray(manualSmsCampaigns.id, campaignIds));
      }
      await db.delete(walletTransactions).where(eq(walletTransactions.accountId, accountId));
      await db.delete(workspaceWallets).where(eq(workspaceWallets.accountId, accountId));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, accountId));
    }
  }, 15_000);
});
