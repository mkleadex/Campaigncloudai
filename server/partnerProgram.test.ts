import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { campaignLgas, campaignStates, partnerCommissionEarnings, partnerCustomerAssignments, partnerMembershipProfiles, partnerProgramAudit, partnerTierSettings, walletTransactions, workspaceAccounts, workspaceCampaigns, workspaceNotifications, workspaceSessions, workspaceWallets } from "../drizzle/schema";
import { getDb } from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { hashSessionToken, WORKSPACE_SESSION_COOKIE } from "./workspaceAuth";

function contextFor(token: string) {
  return { req: { headers: { cookie: `${WORKSPACE_SESSION_COOKIE}=${token}` }, protocol: "https", get: () => "example.test" }, res: { clearCookie: () => undefined, cookie: () => undefined } } as unknown as TrpcContext;
}

describe.runIf(Boolean(process.env.DATABASE_URL))("partner programme controls", () => {
  it("uses one-time wallet upgrades, keeps assignments read-only, and records each commission once", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database is unavailable.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    const email = (label: string) => `${label}.${nonce}@example.com`;
    const phone = (prefix: string) => `${prefix}${nonce.slice(-8)}`;
    const [adminResult, memberResult, customerResult, outsiderResult] = await Promise.all([
      db.insert(workspaceAccounts).values({ fullName: "Programme Admin", organization: "CampaignCloud QA", email: email("programme.admin"), phone: phone("080"), passwordHash: "test-only", role: "admin" }),
      db.insert(workspaceAccounts).values({ fullName: "Programme Member", organization: "CampaignCloud QA", email: email("programme.member"), phone: phone("081"), passwordHash: "test-only", role: "user" }),
      db.insert(workspaceAccounts).values({ fullName: "Programme Customer", organization: "CampaignCloud QA", email: email("programme.customer"), phone: phone("082"), passwordHash: "test-only", role: "user" }),
      db.insert(workspaceAccounts).values({ fullName: "Programme Outsider", organization: "CampaignCloud QA", email: email("programme.outsider"), phone: phone("083"), passwordHash: "test-only", role: "user" }),
    ]);
    const adminId = Number(adminResult[0].insertId); const memberId = Number(memberResult[0].insertId); const customerId = Number(customerResult[0].insertId); const outsiderId = Number(outsiderResult[0].insertId);
    const tokens = { admin: `programme-admin-${nonce}`, member: `programme-member-${nonce}`, customer: `programme-customer-${nonce}`, outsider: `programme-outsider-${nonce}` };
    const admin = appRouter.createCaller(contextFor(tokens.admin)); const member = appRouter.createCaller(contextFor(tokens.member)); const customer = appRouter.createCaller(contextFor(tokens.customer)); const outsider = appRouter.createCaller(contextFor(tokens.outsider));
    let originalAgentSetting: typeof partnerTierSettings.$inferSelect | undefined;
    let stateId = 0; let lgaId = 0; let campaignId = 0;
    try {
      await db.insert(workspaceSessions).values([
        { accountId: adminId, tokenHash: hashSessionToken(tokens.admin), expiresAt: new Date(Date.now() + 60_000) },
        { accountId: memberId, tokenHash: hashSessionToken(tokens.member), expiresAt: new Date(Date.now() + 60_000) },
        { accountId: customerId, tokenHash: hashSessionToken(tokens.customer), expiresAt: new Date(Date.now() + 60_000) },
        { accountId: outsiderId, tokenHash: hashSessionToken(tokens.outsider), expiresAt: new Date(Date.now() + 60_000) },
      ]);
      await db.insert(workspaceWallets).values([{ accountId: memberId, balance: 100_000 }, { accountId: customerId, balance: 500_000 }]);
      await admin.workspace.admin.dashboard();
      originalAgentSetting = (await db.select().from(partnerTierSettings).where(eq(partnerTierSettings.tier, "agent")).limit(1))[0];
      expect(originalAgentSetting).toBeDefined();
      if (!originalAgentSetting) throw new Error("Expected the default Agent tier setting.");
      await admin.workspace.admin.savePartnerTierSetting({ tier: "agent", label: "Agent", upgradeFee: 100_000, commissionPercent: 15, active: "yes", allowAssignedCustomerView: "yes", autoCreditCommission: "no" });

      const upgraded = await member.workspace.upgradePartnerMembership({ targetTier: "agent" });
      expect(upgraded).toMatchObject({ tier: "agent", fee: 100_000 });
      expect((await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, memberId)).limit(1))[0]?.balance).toBe(0);
      expect((await db.select().from(walletTransactions).where(eq(walletTransactions.accountId, memberId))).some((transaction) => transaction.type === "partner_upgrade" && transaction.amount === -100_000)).toBe(true);
      await expect(member.workspace.upgradePartnerMembership({ targetTier: "partner" })).rejects.toThrow("wallet balance is too low");

      await admin.workspace.admin.assignCustomerToPartner({ customerAccountId: customerId, partnerAccountId: memberId, note: "QA referral assignment" });
      const assignment = (await db.select().from(partnerCustomerAssignments).where(eq(partnerCustomerAssignments.customerAccountId, customerId)).limit(1))[0];
      expect(assignment).toMatchObject({ partnerAccountId: memberId, assignedByAccountId: adminId });
      const visibleBeforePayment = await member.workspace.assignedCustomerViews();
      expect(visibleBeforePayment).toMatchObject({ canViewAssignedCustomers: true });
      expect(visibleBeforePayment.customers[0]?.customer?.id).toBe(customerId);
      expect(visibleBeforePayment.customers[0]?.customer?.email).toContain("•••");
      await expect(outsider.workspace.admin.assignCustomerToPartner({ customerAccountId: customerId, partnerAccountId: memberId })).rejects.toThrow("Administrator access is required");

      const state = await db.insert(campaignStates).values({ name: `Programme QA State ${nonce}` }); stateId = Number(state[0].insertId);
      const lga = await db.insert(campaignLgas).values({ stateId, name: `Programme QA LGA ${nonce}`, estimatedReach: 200 }); lgaId = Number(lga[0].insertId);
      const campaign = await customer.workspace.createCampaign({ type: "SMS", stateId, lgaId, requestedQuantity: 10, senderId: "QA", message: "Partner programme payment verification", scheduledFor: new Date(Date.now() + 49 * 60 * 60 * 1_000).toISOString() }); campaignId = campaign.id;
      await customer.workspace.payCampaignFromWallet({ campaignId });
      const earnings = await db.select().from(partnerCommissionEarnings).where(eq(partnerCommissionEarnings.workspaceCampaignId, campaignId));
      expect(earnings).toHaveLength(1);
      expect(earnings[0]).toMatchObject({ beneficiaryAccountId: memberId, customerAccountId: customerId, commissionPercent: 15, sourceAmount: campaign.amount, amount: Math.round(campaign.amount * 0.15), status: "pending" });
      const memberProgramme = await member.workspace.partnerProgramme();
      expect(memberProgramme.commission.pendingAmount).toBe(earnings[0]?.amount);
      const assignedCampaign = (await member.workspace.assignedCustomerViews()).customers[0]?.campaigns.find((item) => item.id === campaignId);
      expect(assignedCampaign).toMatchObject({ id: campaignId, paymentStatus: "paid" });

      await admin.workspace.admin.creditPartnerCommission({ earningId: earnings[0]!.id, note: "QA settlement" });
      await admin.workspace.admin.creditPartnerCommission({ earningId: earnings[0]!.id, note: "Duplicate credit must not apply" });
      const credited = (await db.select().from(partnerCommissionEarnings).where(eq(partnerCommissionEarnings.id, earnings[0]!.id)).limit(1))[0];
      expect(credited?.status).toBe("credited");
      expect((await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, memberId)).limit(1))[0]?.balance).toBe(earnings[0]?.amount);
      expect((await db.select().from(walletTransactions).where(eq(walletTransactions.accountId, memberId))).filter((transaction) => transaction.type === "partner_commission")).toHaveLength(1);

      await admin.workspace.admin.setPartnerMembership({ accountId: memberId, tier: "agent", status: "active", tags: ["QA verified", "North region"], assignedCustomerViewOverride: "disabled", commissionPercentOverride: null });
      expect(await member.workspace.assignedCustomerViews()).toEqual({ canViewAssignedCustomers: false, customers: [] });
      await admin.workspace.admin.unassignCustomerFromPartner({ customerAccountId: customerId });
      expect(await db.select().from(partnerCustomerAssignments).where(eq(partnerCustomerAssignments.customerAccountId, customerId))).toEqual([]);
    } finally {
      if (originalAgentSetting) await db.update(partnerTierSettings).set({ label: originalAgentSetting.label, upgradeFee: originalAgentSetting.upgradeFee, commissionPercent: originalAgentSetting.commissionPercent, active: originalAgentSetting.active, allowAssignedCustomerView: originalAgentSetting.allowAssignedCustomerView, autoCreditCommission: originalAgentSetting.autoCreditCommission, updatedByAccountId: originalAgentSetting.updatedByAccountId }).where(eq(partnerTierSettings.id, originalAgentSetting.id));
      if (campaignId) await db.delete(partnerCommissionEarnings).where(eq(partnerCommissionEarnings.workspaceCampaignId, campaignId));
      await db.delete(partnerCommissionEarnings).where(eq(partnerCommissionEarnings.beneficiaryAccountId, memberId));
      await db.delete(partnerCustomerAssignments).where(eq(partnerCustomerAssignments.customerAccountId, customerId));
      await db.delete(partnerMembershipProfiles).where(eq(partnerMembershipProfiles.accountId, memberId));
      await db.delete(partnerMembershipProfiles).where(eq(partnerMembershipProfiles.accountId, customerId));
      await db.delete(partnerMembershipProfiles).where(eq(partnerMembershipProfiles.accountId, outsiderId));
      await db.delete(partnerProgramAudit).where(eq(partnerProgramAudit.actorAccountId, adminId));
      await db.delete(partnerProgramAudit).where(eq(partnerProgramAudit.subjectAccountId, memberId));
      await db.delete(workspaceCampaigns).where(eq(workspaceCampaigns.accountId, customerId));
      await db.delete(workspaceNotifications).where(eq(workspaceNotifications.recipientAccountId, memberId));
      await db.delete(walletTransactions).where(eq(walletTransactions.accountId, memberId));
      await db.delete(walletTransactions).where(eq(walletTransactions.accountId, customerId));
      await db.delete(workspaceWallets).where(eq(workspaceWallets.accountId, memberId));
      await db.delete(workspaceWallets).where(eq(workspaceWallets.accountId, customerId));
      await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, adminId));
      await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, memberId));
      await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, customerId));
      await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, outsiderId));
      await db.delete(campaignLgas).where(eq(campaignLgas.id, lgaId));
      await db.delete(campaignStates).where(eq(campaignStates.id, stateId));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, adminId));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, memberId));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, customerId));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, outsiderId));
    }
  }, 20_000);
});
