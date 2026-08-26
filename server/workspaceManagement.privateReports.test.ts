import { and, eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { manualSmsCampaigns, manualSmsDeliveryReports, manualSmsProviderBatches, manualSmsRecipientRecords, workspaceAccounts, workspaceCampaigns, workspaceSessions } from "../drizzle/schema";
import { getDb } from "./db";
import { encryptManualSmsRecipient, manualSmsRecipientLookupHash } from "./manualSmsRecipientCrypto";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { hashSessionToken, WORKSPACE_SESSION_COOKIE } from "./workspaceAuth";

describe.runIf(Boolean(process.env.DATABASE_URL))("customer-owned Manual SMS recipient reports", () => {
  it("returns decrypted recipient rows only to the submitting workspace and allows only eligible unpaid cancellation", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database is unavailable.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    const recipient = "2348012345678";
    const owner = Number((await db.insert(workspaceAccounts).values({ fullName: "Private report owner", organization: "CampaignCloud QA", email: `private.owner.${nonce}@example.com`, phone: `071${nonce.slice(-8)}`, passwordHash: "test-only" }))[0].insertId);
    const other = Number((await db.insert(workspaceAccounts).values({ fullName: "Private report other", organization: "CampaignCloud QA", email: `private.other.${nonce}@example.com`, phone: `072${nonce.slice(-8)}`, passwordHash: "test-only" }))[0].insertId);
    const ownerToken = `private-owner-${nonce}`; const otherToken = `private-other-${nonce}`;
    try {
      await db.insert(workspaceSessions).values([{ accountId: owner, tokenHash: hashSessionToken(ownerToken), expiresAt: new Date(Date.now() + 60_000) }, { accountId: other, tokenHash: hashSessionToken(otherToken), expiresAt: new Date(Date.now() + 60_000) }]);
      const manualCampaignId = Number((await db.insert(manualSmsCampaigns).values({ accountId: owner, senderId: "QATest", message: "Private report test", recipientCount: 1, messagePages: 1, pricePerPage: 20, amount: 20, consentConfirmed: "yes", status: "submitted" }))[0].insertId);
      const batchId = Number((await db.insert(manualSmsProviderBatches).values({ manualSmsCampaignId: manualCampaignId, batchIndex: 0, recipientCount: 1, acceptedRecipientCount: 1, messageUuid: `private-uuid-${nonce}`, callbackToken: `private-token-${nonce}`, status: "accepted" }))[0].insertId);
      const providerMessageId = `private-message-${nonce}`;
      await db.insert(manualSmsRecipientRecords).values({ accountId: owner, manualSmsCampaignId: manualCampaignId, manualSmsProviderBatchId: batchId, providerMessageId, recipientMasked: "23480••••678", recipientLookupHash: manualSmsRecipientLookupHash(recipient), recipientCiphertext: encryptManualSmsRecipient(recipient), submissionStatus: "SUBMITTED" });
      await db.insert(manualSmsDeliveryReports).values({ manualSmsProviderBatchId: batchId, providerMessageId, recipientMasked: "23480••••678", status: "DELIVRD" });
      const workspaceCampaignId = Number((await db.insert(workspaceCampaigns).values({ accountId: owner, type: "SMS", stateId: 1, lgaId: 1, requestedQuantity: 1, amount: 100, senderId: "QATest", message: "Cancellation test", scheduledFor: new Date(Date.now() + 72 * 60 * 60 * 1_000), paymentStatus: "unpaid", reviewStatus: "not_submitted", deliveryStatus: "not_scheduled" }))[0].insertId);
      const caller = (token: string) => appRouter.createCaller({ req: { headers: { cookie: `${WORKSPACE_SESSION_COOKIE}=${token}` }, protocol: "https", get: () => "example.test" }, res: { clearCookie: () => undefined, cookie: () => undefined } } as unknown as TrpcContext);
      const ownerReport = await caller(ownerToken).workspace.manualSmsRecipientExport({});
      expect(ownerReport.rows).toEqual(expect.arrayContaining([expect.objectContaining({ campaignId: manualCampaignId, recipient, deliveryStatus: "DELIVRD" })]));
      const otherReport = await caller(otherToken).workspace.manualSmsRecipientExport({});
      expect(JSON.stringify(otherReport)).not.toContain(recipient);
      expect(otherReport.rows).toEqual([]);
      await caller(ownerToken).workspace.cancelUnpaidCampaign({ campaignId: workspaceCampaignId });
      expect(await db.select().from(workspaceCampaigns).where(eq(workspaceCampaigns.id, workspaceCampaignId))).toEqual([]);
    } finally {
      const manualRows = await db.select().from(manualSmsCampaigns).where(inArray(manualSmsCampaigns.accountId, [owner, other]));
      const manualIds = manualRows.map((row) => row.id);
      if (manualIds.length) {
        const batches = await db.select().from(manualSmsProviderBatches).where(inArray(manualSmsProviderBatches.manualSmsCampaignId, manualIds));
        const batchIds = batches.map((batch) => batch.id);
        if (batchIds.length) await db.delete(manualSmsDeliveryReports).where(inArray(manualSmsDeliveryReports.manualSmsProviderBatchId, batchIds));
        await db.delete(manualSmsRecipientRecords).where(inArray(manualSmsRecipientRecords.manualSmsCampaignId, manualIds));
        await db.delete(manualSmsProviderBatches).where(inArray(manualSmsProviderBatches.manualSmsCampaignId, manualIds));
        await db.delete(manualSmsCampaigns).where(inArray(manualSmsCampaigns.id, manualIds));
      }
      await db.delete(workspaceCampaigns).where(inArray(workspaceCampaigns.accountId, [owner, other]));
      await db.delete(workspaceSessions).where(inArray(workspaceSessions.accountId, [owner, other]));
      await db.delete(workspaceAccounts).where(inArray(workspaceAccounts.id, [owner, other]));
    }
  }, 15_000);
});
