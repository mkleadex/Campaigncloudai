import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { campaignLgas, campaignPricingTiers, campaignStates, dedicatedCampaignNumbers, trainingGuidance, trainingVideoProgress, trainingVideos, walletTransactions, workspaceAccounts, workspaceCampaigns, workspaceNotifications, workspaceSessions, workspaceWallets } from "../drizzle/schema";
import { getDb } from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { hashSessionToken, WORKSPACE_SESSION_COOKIE } from "./workspaceAuth";

describe.runIf(Boolean(process.env.DATABASE_URL))("administrator operational controls", () => {
  it("adjusts a wallet, delivers notifications, blocks access, and assigns a dedicated number", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database is unavailable.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    const adminResult = await db.insert(workspaceAccounts).values({ fullName: "Operations Admin", organization: "CampaignCloud QA", email: `operations.admin.${nonce}@example.com`, phone: `080${nonce.slice(-8)}`, passwordHash: "test-only", role: "admin" });
    const userResult = await db.insert(workspaceAccounts).values({ fullName: "Operations User", organization: "CampaignCloud QA", email: `operations.user.${nonce}@example.com`, phone: `081${nonce.slice(-8)}`, passwordHash: "test-only", role: "user" });
    const adminId = Number(adminResult[0].insertId);
    const userId = Number(userResult[0].insertId);
    const sessionToken = `operation-test-${nonce}`;
    const userSessionToken = `operation-user-test-${nonce}`;
    const originalTrainingGuidance = await db.select().from(trainingGuidance);

    try {
      await db.insert(workspaceWallets).values({ accountId: userId, balance: 0 });
      await db.insert(workspaceSessions).values({ accountId: adminId, tokenHash: hashSessionToken(sessionToken), expiresAt: new Date(Date.now() + 60_000) });
      await db.insert(workspaceSessions).values({ accountId: userId, tokenHash: hashSessionToken(userSessionToken), expiresAt: new Date(Date.now() + 60_000) });
      const stateResult = await db.insert(campaignStates).values({ name: `Operations QA State ${nonce}` });
      const stateId = Number(stateResult[0].insertId);
      const lgaResult = await db.insert(campaignLgas).values({ stateId, name: `Operations QA LGA ${nonce}`, estimatedReach: 100 });
      const lgaId = Number(lgaResult[0].insertId);
      const ctx = { req: { headers: { cookie: `${WORKSPACE_SESSION_COOKIE}=${sessionToken}` }, protocol: "https", get: () => "example.test" }, res: { clearCookie: () => undefined, cookie: () => undefined } } as unknown as TrpcContext;
      const caller = appRouter.createCaller(ctx);
      const userCtx = { req: { headers: { cookie: `${WORKSPACE_SESSION_COOKIE}=${userSessionToken}` }, protocol: "https", get: () => "example.test" }, res: { clearCookie: () => undefined, cookie: () => undefined } } as unknown as TrpcContext;
      const userCaller = appRouter.createCaller(userCtx);

      const libraryVideo = await caller.workspace.admin.saveTrainingVideo({ title: "QA Manual SMS guide", description: "A safe learning guide for drafting, pricing, and sending a Manual SMS campaign.", sourceType: "link", videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", active: "yes", sortOrder: 10 });
      expect(libraryVideo.videoUrl).toBe("https://www.youtube.com/embed/dQw4w9WgXcQ");
      const userLibrary = await userCaller.workspace.overview();
      expect(userLibrary.trainingVideos).toEqual(expect.arrayContaining([expect.objectContaining({ id: libraryVideo.id, title: "QA Manual SMS guide", active: "yes" })]));
      await userCaller.workspace.markTrainingVideoComplete({ videoId: libraryVideo.id });
      const completedLibrary = await userCaller.workspace.overview();
      expect(completedLibrary.trainingVideos.find((video) => video.id === libraryVideo.id)?.completedAt).toBeInstanceOf(Date);
      await expect(userCaller.workspace.admin.saveTrainingVideo({ title: "Blocked library write", description: "A standard user must not be able to add an administrator learning video.", sourceType: "link", videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", active: "yes", sortOrder: 20 })).rejects.toThrow("Administrator access is required");
      await expect(caller.workspace.admin.saveTrainingVideo({ title: "Foreign uploaded asset", description: "A training video must not be attached from another administrator storage namespace.", sourceType: "upload", videoUrl: "/manus-storage/training-library/999/videos/foreign.mp4", videoStorageKey: "training-library/999/videos/foreign.mp4", active: "yes", sortOrder: 20 })).rejects.toThrow("Upload the training video from this administrator session");
      await db.update(trainingVideos).set({ thumbnailUrl: "/manus-storage/training-library/1/thumbnails/qa-thumb.jpg", thumbnailStorageKey: "training-library/1/thumbnails/qa-thumb.jpg" }).where(eq(trainingVideos.id, libraryVideo.id));
      await caller.workspace.admin.clearTrainingVideoThumbnail({ videoId: libraryVideo.id });
      expect((await db.select().from(trainingVideos).where(eq(trainingVideos.id, libraryVideo.id)).limit(1))[0]).toMatchObject({ thumbnailUrl: null, thumbnailStorageKey: null });
      await caller.workspace.admin.deleteTrainingVideo({ videoId: libraryVideo.id });
      expect(await db.select().from(trainingVideos).where(eq(trainingVideos.id, libraryVideo.id))).toEqual([]);

      const overview = await userCaller.workspace.overview();
      const tier = overview.pricingTiers.find((item) => 10 >= item.minQuantity && (item.maxQuantity === null || 10 <= item.maxQuantity));
      expect(tier).toBeDefined();
      const expectedRate = Math.round((tier?.pricePerRecipient ?? 0) * (100 - (tier?.discountPercent ?? 0)) / 100);
      const createdCampaign = await userCaller.workspace.createCampaign({ type: "SMS", stateId, lgaId, requestedQuantity: 10, senderId: "QA", message: "Operational lifecycle validation", scheduledFor: new Date(Date.now() + 49 * 60 * 60 * 1_000).toISOString() });
      expect(createdCampaign.rate).toBe(expectedRate);
      expect(createdCampaign.amount).toBe(10 * expectedRate);

      await db.update(workspaceCampaigns).set({ paymentStatus: "paid", reviewStatus: "pending_review" }).where(eq(workspaceCampaigns.id, createdCampaign.id));
      await caller.workspace.admin.updateCampaignStatus({ campaignId: createdCampaign.id, reviewStatus: "approved" });
      await caller.workspace.admin.updateCampaignStatus({ campaignId: createdCampaign.id, deliveryStatus: "completed" });
      const lifecycleCampaign = await db.select().from(workspaceCampaigns).where(eq(workspaceCampaigns.id, createdCampaign.id)).limit(1);
      expect(lifecycleCampaign[0]).toMatchObject({ reviewStatus: "approved", deliveryStatus: "completed" });

      const pricingRows = await db.select().from(campaignPricingTiers);
      const activeTier = pricingRows.find((item) => item.status === "active");
      expect(activeTier).toBeDefined();
      if (!activeTier) throw new Error("Expected an active pricing tier.");
      try {
        await caller.workspace.admin.updatePricingTier({ tierId: activeTier.id, label: activeTier.label, minQuantity: activeTier.minQuantity, maxQuantity: activeTier.maxQuantity, pricePerRecipient: activeTier.pricePerRecipient, discountPercent: activeTier.discountPercent, status: "inactive" });
        const deactivatedTier = await db.select().from(campaignPricingTiers).where(eq(campaignPricingTiers.id, activeTier.id)).limit(1);
        expect(deactivatedTier[0]?.status).toBe("inactive");
      } finally {
        await db.update(campaignPricingTiers).set({ status: "active" }).where(eq(campaignPricingTiers.id, activeTier.id));
      }
      const removableTierResult = await db.insert(campaignPricingTiers).values({ label: `Operations removable ${nonce}`, minQuantity: 1, maxQuantity: 1, pricePerRecipient: 1, discountPercent: 0, status: "inactive" });
      const removableTierId = Number(removableTierResult[0].insertId);
      await caller.workspace.admin.deletePricingTier({ tierId: removableTierId });
      const removedTier = await db.select().from(campaignPricingTiers).where(eq(campaignPricingTiers.id, removableTierId)).limit(1);
      expect(removedTier).toHaveLength(0);

      const originalPricingStates = await db.select().from(campaignPricingTiers);
      const activePricingTiers = originalPricingStates.filter((item) => item.status === "active");
      const finalActiveTier = activePricingTiers[0];
      expect(activePricingTiers.length).toBeGreaterThan(1);
      if (!finalActiveTier) throw new Error("Expected a final active pricing tier candidate.");
      try {
        for (const tier of activePricingTiers.slice(1)) await db.update(campaignPricingTiers).set({ status: "inactive" }).where(eq(campaignPricingTiers.id, tier.id));
        expect((await db.select().from(campaignPricingTiers)).filter((item) => item.status === "active")).toHaveLength(1);
        await expect(caller.workspace.admin.updatePricingTier({ tierId: finalActiveTier.id, label: finalActiveTier.label, minQuantity: finalActiveTier.minQuantity, maxQuantity: finalActiveTier.maxQuantity, pricePerRecipient: finalActiveTier.pricePerRecipient, discountPercent: finalActiveTier.discountPercent, status: "inactive" })).rejects.toThrow("Keep at least one active pricing tier");
        await expect(caller.workspace.admin.deletePricingTier({ tierId: finalActiveTier.id })).rejects.toThrow("Keep at least one active pricing tier");
        const activeAfterRejectedMutations = (await db.select().from(campaignPricingTiers)).filter((item) => item.status === "active");
        expect(activeAfterRejectedMutations).toHaveLength(1);
        expect(activeAfterRejectedMutations[0]?.id).toBe(finalActiveTier.id);
      } finally {
        for (const tier of originalPricingStates) await db.update(campaignPricingTiers).set({ status: tier.status }).where(eq(campaignPricingTiers.id, tier.id));
      }

      const adjustment = await caller.workspace.admin.adjustWallet({ identifier: `operations.user.${nonce}@example.com`, amount: 2500, note: "Operational credit test" });
      expect(adjustment.balance).toBe(2500);
      const wallet = await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, userId)).limit(1);
      expect(wallet[0]?.balance).toBe(2500);
      const transactions = await db.select().from(walletTransactions).where(eq(walletTransactions.accountId, userId));
      expect(transactions.some((transaction) => transaction.type === "admin_adjustment" && transaction.amount === 2500)).toBe(true);

      const notification = await caller.workspace.admin.sendNotification({ audience: "specific", identifier: `081${nonce.slice(-8)}`, title: "Operations test", body: "Specific notification delivered.", priority: "urgent", actionPath: "/dashboard/wallet" });
      expect(notification.count).toBe(1);
      const notices = await db.select().from(workspaceNotifications).where(eq(workspaceNotifications.recipientAccountId, userId));
      expect(notices).toEqual(expect.arrayContaining([expect.objectContaining({ title: "Operations test", priority: "urgent", actionPath: "/dashboard/wallet" })]));
      await expect(caller.workspace.admin.sendNotification({ audience: "specific", identifier: `081${nonce.slice(-8)}`, title: "Unsafe action", body: "An unsafe external destination must be rejected.", priority: "important", actionPath: "https://unsafe.example" as never })).rejects.toThrow();

      const number = await caller.workspace.admin.addDedicatedNumber({ number: `090${nonce.slice(-8)}`, label: "QA assignment" });
      await caller.workspace.admin.assignDedicatedNumber({ numberId: number.id, accountId: userId });
      const assigned = await db.select().from(dedicatedCampaignNumbers).where(eq(dedicatedCampaignNumbers.id, number.id)).limit(1);
      expect(assigned[0]).toMatchObject({ assignedAccountId: userId, status: "assigned" });

      await caller.workspace.admin.setAccountAccess({ accountId: userId, accessStatus: "blocked", reason: "QA block test" });
      const blocked = await db.select().from(workspaceAccounts).where(eq(workspaceAccounts.id, userId)).limit(1);
      expect(blocked[0]?.accessStatus).toBe("blocked");
      await expect(userCaller.workspace.overview()).rejects.toBeDefined();
      await caller.workspace.admin.setAccountAccess({ accountId: userId, accessStatus: "active" });
      const restored = await db.select().from(workspaceAccounts).where(eq(workspaceAccounts.id, userId)).limit(1);
      expect(restored[0]?.accessStatus).toBe("active");
    } finally {
      await db.delete(trainingGuidance);
      if (originalTrainingGuidance.length) await db.insert(trainingGuidance).values(originalTrainingGuidance);
      await db.delete(trainingVideoProgress).where(eq(trainingVideoProgress.accountId, userId));
      await db.delete(trainingVideos).where(eq(trainingVideos.updatedByAccountId, adminId));
      await db.delete(workspaceCampaigns).where(eq(workspaceCampaigns.accountId, userId));
      await db.delete(workspaceNotifications).where(eq(workspaceNotifications.recipientAccountId, userId));
      await db.delete(walletTransactions).where(eq(walletTransactions.accountId, userId));
      await db.delete(workspaceWallets).where(eq(workspaceWallets.accountId, userId));
      await db.delete(dedicatedCampaignNumbers).where(eq(dedicatedCampaignNumbers.assignedAccountId, userId));
      await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, adminId));
      await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, userId));
      await db.delete(campaignLgas).where(eq(campaignLgas.name, `Operations QA LGA ${nonce}`));
      await db.delete(campaignStates).where(eq(campaignStates.name, `Operations QA State ${nonce}`));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, userId));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, adminId));
    }
  }, 15_000);
});
