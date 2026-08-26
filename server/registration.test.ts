import { describe, expect, it } from "vitest";
import { workspaceAccounts, workspaceSessions } from "../drizzle/schema";
import { getDb } from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { eq } from "drizzle-orm";

describe.runIf(Boolean(process.env.DATABASE_URL))("workspace registration", () => {
  it("creates a secure account when organisation is omitted and supplies a neutral workspace label", async () => {
    const db = await getDb(); if (!db) throw new Error("Test database is unavailable.");
    const email = `individual.workspace.${Date.now()}${Math.floor(Math.random() * 10_000)}@example.com`;
    const ctx = { req: { headers: {}, protocol: "https", get: () => "example.test" }, res: { clearCookie: () => undefined, cookie: () => undefined } } as unknown as TrpcContext;
    try {
      const account = await appRouter.createCaller(ctx).workspaceAuth.register({ fullName: "Individual User", email, phone: "08045678901", password: "SecurePass123" });
      expect(account.organization).toBe("Individual workspace"); expect(account.email).toBe(email);
      const stored = await db.select().from(workspaceAccounts).where(eq(workspaceAccounts.email, email)).limit(1);
      expect(stored[0]?.passwordHash).not.toContain("SecurePass123"); expect(stored[0]?.organization).toBe("Individual workspace");
    } finally {
      const rows = await db.select().from(workspaceAccounts).where(eq(workspaceAccounts.email, email)); const accountId = rows[0]?.id;
      if (accountId) { await db.delete(workspaceSessions).where(eq(workspaceSessions.accountId, accountId)); await db.delete(workspaceAccounts).where(eq(workspaceAccounts.id, accountId)); }
    }
  }, 15_000);
});
