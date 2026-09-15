import { eq, or } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { campaignLgas, campaignStates, partnerMembershipProfiles, partnerProgramAudit, partnerTierSettings, walletTransactions, workspaceAccounts, workspaceCampaigns, workspaceNotifications, workspaceSessions, workspaceWallets } from "../drizzle/schema";
import { getDb } from "./db";
import { partnerCampaignPriceForAccount } from "./partnerMembership";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { hashSessionToken, WORKSPACE_SESSION_COOKIE } from "./workspaceAuth";

const contextFor = (token: string) => ({ req: { headers: { cookie: `${WORKSPACE_SESSION_COOKIE}=${token}` }, protocol: "https", get: () => "example.test" }, res: { clearCookie: () => undefined, cookie: () => undefined } } as unknown as TrpcContext);

describe.runIf(Boolean(process.env.DATABASE_URL))("Silver, Gold, and Premium Partner memberships", () => {
  it("uses wallet-funded tier upgrades and administrator campaign price overrides without changing standard customer pricing", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database is unavailable.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    const adminResult = await db.insert(workspaceAccounts).values({ fullName: "Tier QA Admin", organization: "CampaignCloud QA", email: `tier.admin.${nonce}@example.com`, phone: `071${nonce.slice(-8)}`, passwordHash: "test-only", role: "admin" });
    const memberResult = await db.insert(workspaceAccounts).values({ fullName: "Silver Member", organization: "CampaignCloud QA", email: `tier.member.${nonce}@example.com`, phone: `072${nonce.slice(-8)}`, passwordHash: "test-only" });
    const customerResult = await db.insert(workspaceAccounts).values({ fullName: "Standard Customer", organization: "CampaignCloud QA", email: `tier.customer.${nonce}@example.com`, phone: `073${nonce.slice(-8)}`, passwordHash: "test-only" });
    const adminId = Number(adminResult[0].insertId);
    const memberId = Number(memberResult[0].insertId);
    const customerId = Number(customerResult[0].insertId);
    const adminToken = `tier-admin-${nonce}`;
    const memberToken = `tier-member-${nonce}`;
    const customerToken = `tier-customer-${nonce}`;
    const originalSettings = await db.select().from(partnerTierSettings);
    let stateId = 0;
    let lgaId = 0;

    try {
      await db.insert(workspaceWallets).values([{ accountId: memberId, balance: 3_000 }, { accountId: customerId, balance: 0 }]);
      await db.insert(workspaceSessions).values([
        { accountId: adminId, tokenHash: hashSessionToken(adminToken), expiresAt: new Date(Date.now() + 60_000) },
        { accountId: memberId, tokenHash: hashSessionToken(memberToken), expiresAt: new Date(Date.now() + 60_000) },
        { accountId: customerId, tokenHash: hashSessionToken(customerToken), expiresAt: new Date(Date.now() + 60_000) },
      ]);
      const state = await db.insert(campaignStates).values({ name: `Partner Tier State ${nonce}` });
      stateId = Number(state[0].insertId);
      const lga = await db.insert(campaignLgas).values({ stateId, name: `Partner Tier LGA ${nonce}`, estimatedReach: 100 });
      lgaId = Number(lga[0].insertId);
      const admin = appRouter.createCaller(contextFor(adminToken));
      const member = appRouter.createCaller(contextFor(memberToken));
      const customer = appRouter.createCaller(contextFor(customerToken));

      const programme = await admin.workspace.admin.partnerProgramme();
      expect(programme.settings.map((setting) => setting.tier)).toEqual(["silver", "gold", "premium"]);
      expect(programme.memberships.some((profile) => profile.account?.id === memberId)).toBe(true);
      await expect(member.workspace.admin.partnerProgramme()).rejects.toThrow("Administrator access is required");

      await admin.workspace.admin.setPartnerTierSettings({ tier: "silver", upgradeFee: 1_000, smsPricePerRecipient: 123, voicePricePerRecipient: 456, manualSmsPricePerPage: 789, active: "yes" });
      await admin.workspace.admin.setPartnerMembership({ accountId: customerId, tier: "gold", status: "suspended", tags: ["QA restricted"] });
      const restricted = await customer.workspace.partnerProgramme();
      expect(restricted.membership).toMatchObject({ tier: "gold", status: "suspended", tags: ["QA restricted"] });
      expect(await partnerCampaignPriceForAccount(customerId, "SMS")).toMatchObject({ overrideRate: null, membershipActive: false });

      const before = await member.workspace.partnerProgramme();
      expect(before.membership.tier).toBe("customer");
      const upgrade = await member.workspace.upgradePartnerMembership({ targetTier: "silver" });
      expect(upgrade).toMatchObject({ tier: "silver", fee: 1_000 });
      expect((await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, memberId)).limit(1))[0]?.balance).toBe(2_000);
      expect((await db.select().from(walletTransactions).where(eq(walletTransactions.accountId, memberId))).some((transaction) => transaction.type === "partner_upgrade" && transaction.amount === -1_000 && transaction.status === "confirmed")).toBe(true);
      await expect(member.workspace.upgradePartnerMembership({ targetTier: "silver" })).rejects.toThrow("higher Partner membership");

      const price = await partnerCampaignPriceForAccount(memberId, "SMS");
      expect(price).toMatchObject({ tier: "silver", overrideRate: 123, membershipActive: true });
      expect(await partnerCampaignPriceForAccount(memberId, "Voice")).toMatchObject({ overrideRate: 456 });
      expect(await partnerCampaignPriceForAccount(memberId, "Manual SMS")).toMatchObject({ overrideRate: 789 });
      const campaign = await member.workspace.createCampaign({ type: "SMS", stateId, lgaId, requestedQuantity: 10, senderId: "TIERQA", message: "Silver partner campaign pricing validation", scheduledFor: new Date(Date.now() + 49 * 60 * 60 * 1_000).toISOString() });
      expect(campaign).toMatchObject({ rate: 123, standardRate: expect.any(Number), amount: 1_230, membership: expect.objectContaining({ tier: "silver", overrideRate: 123 }) });
      const standard = await customer.workspace.createCampaign({ type: "SMS", stateId, lgaId, requestedQuantity: 10, senderId: "CUSTQA", message: "Standard customer campaign pricing validation", scheduledFor: new Date(Date.now() + 49 * 60 * 60 * 1_000).toISOString() });
      expect(standard.rate).toBe(standard.standardRate);
      expect(standard.membership).toMatchObject({ tier: "gold", overrideRate: null, membershipActive: false });
    } finally {
      for (const setting of originalSettings) await db.update(partnerTierSettings).set({ label: setting.label, upgradeFee: setting.upgradeFee, smsPricePerRecipient: setting.smsPricePerRecipient, voicePricePerRecipient: setting.voicePricePerRecipient, manualSmsPricePerPage: setting.manualSmsPricePerPage, commissionPercent: setting.commissionPercent, active: setting.active, allowAssignedCustomerView: setting.allowAssignedCustomerView, autoCreditCommission: setting.autoCreditCommission, updatedByAccountId: setting.updatedByAccountId }).where(eq(partnerTierSettings.id, setting.id));
      await db.delete(workspaceCampaigns).where(or(eq(workspaceCampaigns.accountId, memberId), eq(workspaceCampaigns.accountId, customerId)));
      await db.delete(workspaceNotifications).where(or(eq(workspaceNotifications.recipientAccountId, memberId), eq(workspaceNotifications.recipientAccountId, customerId)));
      await db.delete(walletTransactions).where(or(eq(walletTransactions.accountId, memberId), eq(walletTransactions.accountId, customerId)));
      await db.delete(partnerProgramAudit).where(or(eq(partnerProgramAudit.actorAccountId, adminId), eq(partnerProgramAudit.subjectAccountId, memberId), eq(partnerProgramAudit.subjectAccountId, customerId)));
      await db.delete(partnerMembershipProfiles).where(or(eq(partnerMembershipProfiles.accountId, memberId), eq(partnerMembershipProfiles.accountId, customerId), eq(partnerMembershipProfiles.accountId, adminId)));
      await db.delete(workspaceWallets).where(or(eq(workspaceWallets.accountId, memberId), eq(workspaceWallets.accountId, customerId)));
      await db.delete(workspaceSessions).where(or(eq(workspaceSessions.accountId, adminId), eq(workspaceSessions.accountId, memberId), eq(workspaceSessions.accountId, customerId)));
      if (lgaId) await db.delete(campaignLgas).where(eq(campaignLgas.id, lgaId));
      if (stateId) await db.delete(campaignStates).where(eq(campaignStates.id, stateId));
      await db.delete(workspaceAccounts).where(or(eq(workspaceAccounts.id, adminId), eq(workspaceAccounts.id, memberId), eq(workspaceAccounts.id, customerId)));
    }
  }, 20_000);
});
