import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { walletTransactions, workspaceAccounts, workspaceSessions, workspaceWallets } from "../drizzle/schema";
import { getDb } from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { hashSessionToken, WORKSPACE_SESSION_COOKIE } from "./workspaceAuth";

describe.runIf(Boolean(process.env.DATABASE_URL))("administrator wallet funding summary", () => {
  it("returns confirmed all-user balances and funding totals only to an administrator", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database is unavailable.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    const adminResult = await db.insert(workspaceAccounts).values({ fullName: "Wallet Summary Admin", organization: "CampaignCloud QA", email: `wallet.summary.admin.${nonce}@example.com`, phone: `080${nonce.slice(-8)}`, passwordHash: "test-only", role: "admin" });
    const userResult = await db.insert(workspaceAccounts).values({ fullName: "Wallet Summary User", organization: "CampaignCloud QA", email: `wallet.summary.user.${nonce}@example.com`, phone: `081${nonce.slice(-8)}`, passwordHash: "test-only" });
    const adminId = Number(adminResult[0].insertId);
    const userId = Number(userResult[0].insertId);
    const adminToken = `wallet-summary-admin-${nonce}`;
    const userToken = `wallet-summary-user-${nonce}`;

    try {
      await db.insert(workspaceWallets).values([{ accountId: adminId, balance: 0 }, { accountId: userId, balance: 650 }]);
      await db.insert(workspaceSessions).values([{ accountId: adminId, tokenHash: hashSessionToken(adminToken), expiresAt: new Date(Date.now() + 60_000) }, { accountId: userId, tokenHash: hashSessionToken(userToken), expiresAt: new Date(Date.now() + 60_000) }]);
      await db.insert(walletTransactions).values([
        { accountId: userId, amount: 500, type: "online_payment", status: "confirmed", reference: `QA-ONLINE-${nonce}`, provider: "boldd", note: "QA online funding" },
        { accountId: userId, amount: 200, type: "coupon_credit", status: "confirmed", reference: `QA-COUPON-${nonce}`, note: "QA coupon funding" },
        { accountId: userId, amount: -50, type: "manual_sms_debit", status: "confirmed", reference: `QA-SPEND-${nonce}`, provider: "hollatags", note: "QA Manual SMS spend" },
        { accountId: userId, amount: 999, type: "online_payment", status: "pending", reference: `QA-PENDING-${nonce}`, provider: "boldd", note: "Ignored pending funding" },
      ]);
      const adminContext = { req: { headers: { cookie: `${WORKSPACE_SESSION_COOKIE}=${adminToken}` }, protocol: "https", get: () => "example.test" }, res: { clearCookie: () => undefined, cookie: () => undefined } } as unknown as TrpcContext;
      const userContext = { req: { headers: { cookie: `${WORKSPACE_SESSION_COOKIE}=${userToken}` }, protocol: "https", get: () => "example.test" }, res: { clearCookie: () => undefined, cookie: () => undefined } } as unknown as TrpcContext;

      const result = await appRouter.createCaller(adminContext).workspace.admin.walletSummary();
      const user = result.users.find((row) => row.account.id === userId);
      expect(user).toMatchObject({ balance: 650, totalFunding: 700, onlineFunding: 500, couponFunding: 200, totalSpend: 50, fundingCount: 2 });
      expect(result.totals.totalFunding).toBe(result.users.reduce((total, row) => total + row.totalFunding, 0));
      expect(result.totals.onlineFunding).toBe(result.users.reduce((total, row) => total + row.onlineFunding, 0));
      expect(result.totals.couponFunding).toBe(result.users.reduce((total, row) => total + row.couponFunding, 0));
      expect(result.recentFundings.some((funding) => funding.amount === 999)).toBe(false);
      await expect(appRouter.createCaller(userContext).workspace.admin.walletSummary()).rejects.toBeDefined();
    } finally {
      await db.delete(walletTransactions).where(eq(walletTransactions.accountId, userId));
      await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, adminId));
      await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, userId));
      await db.delete(workspaceWallets).where(eq(workspaceWallets.accountId, adminId));
      await db.delete(workspaceWallets).where(eq(workspaceWallets.accountId, userId));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, adminId));
      await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, userId));
    }
  }, 15_000);
});
