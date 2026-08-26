import { describe, expect, it } from "vitest";
import { dashboardShortcutPreferences, manualSmsReportPresets, workspaceAccounts, workspaceSessions } from "../drizzle/schema";
import { getDb } from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { hashSessionToken, WORKSPACE_SESSION_COOKIE } from "./workspaceAuth";
import { eq } from "drizzle-orm";

describe.runIf(Boolean(process.env.DATABASE_URL))("report preset and shortcut personalization", () => {
  it("persists a user-owned report view and shortcut arrangement in the workspace overview", async () => {
    const db = await getDb(); if (!db) throw new Error("Test database is unavailable.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`; const token = `personalization-${nonce}`;
    const created = await db.insert(workspaceAccounts).values({ fullName: "Personalization QA", organization: "CampaignCloud QA", email: `personalization.${nonce}@example.com`, phone: `083${nonce.slice(-8)}`, passwordHash: "test-only", role: "user" }); const accountId = Number(created[0].insertId);
    try {
      await db.insert(workspaceSessions).values({ accountId, tokenHash: hashSessionToken(token), expiresAt: new Date(Date.now() + 60_000) });
      const ctx = { req: { headers: { cookie: `${WORKSPACE_SESSION_COOKIE}=${token}` }, protocol: "https", get: () => "example.test" }, res: { clearCookie: () => undefined, cookie: () => undefined } } as unknown as TrpcContext;
      const caller = appRouter.createCaller(ctx);
      const preset = await caller.workspace.saveManualSmsReportPreset({ name: "Undelivered August", statusFilter: "undelivered", startDate: "2026-08-01", endDate: "2026-08-31" });
      await caller.workspace.updateDashboardShortcutPreferences({ order: ["wallet", "new-sms", "manual-sms", "new-voice", "campaigns", "transactions"], hiddenIds: ["manual-sms"] });
      const overview = await caller.workspace.overview();
      expect(overview.reportPresets.some((item) => item.id === preset.id && item.statusFilter === "undelivered" && item.startDate === "2026-08-01")).toBe(true);
      expect(overview.shortcutPreferences.order[0]).toBe("wallet"); expect(overview.shortcutPreferences.hiddenIds).toContain("manual-sms");
      await caller.workspace.deleteManualSmsReportPreset({ presetId: preset.id });
      expect((await db.select().from(manualSmsReportPresets).where(eq(manualSmsReportPresets.id, preset.id))).length).toBe(0);
    } finally {
      await db.delete(manualSmsReportPresets).where(eq(manualSmsReportPresets.accountId, accountId)); await db.delete(dashboardShortcutPreferences).where(eq(dashboardShortcutPreferences.accountId, accountId)); await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, accountId)); await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, accountId));
    }
  }, 15_000);
});
