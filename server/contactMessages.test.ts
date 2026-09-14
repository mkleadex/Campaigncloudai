import { describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { contactConversations, contactMessages, workspaceAccounts, workspaceNotifications, workspaceSessions } from "../drizzle/schema";
import { getDb } from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { hashSessionToken, WORKSPACE_SESSION_COOKIE } from "./workspaceAuth";

function testContext(token?: string) {
  return {
    req: { headers: token ? { cookie: `${WORKSPACE_SESSION_COOKIE}=${token}` } : {}, protocol: "https", get: () => "example.test" },
    res: { clearCookie: () => undefined, cookie: () => undefined },
  } as unknown as TrpcContext;
}

describe.runIf(Boolean(process.env.DATABASE_URL))("Contact Us conversations", () => {
  it("keeps public and workspace contact messages private while allowing only an administrator to reply and manage status", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database is unavailable.");
    const nonce = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    const adminResult = await db.insert(workspaceAccounts).values({ fullName: "Contact QA Administrator", organization: "CampaignCloud QA", email: `contact.admin.${nonce}@example.com`, phone: `070${nonce.slice(-8)}`, passwordHash: "test-only", role: "admin" });
    const userResult = await db.insert(workspaceAccounts).values({ fullName: "Contact QA User", organization: "CampaignCloud QA", email: `contact.user.${nonce}@example.com`, phone: `071${nonce.slice(-8)}`, passwordHash: "test-only", role: "user" });
    const otherResult = await db.insert(workspaceAccounts).values({ fullName: "Contact QA Other", organization: "CampaignCloud QA", email: `contact.other.${nonce}@example.com`, phone: `072${nonce.slice(-8)}`, passwordHash: "test-only", role: "user" });
    const adminId = Number(adminResult[0].insertId);
    const userId = Number(userResult[0].insertId);
    const otherId = Number(otherResult[0].insertId);
    const adminToken = `contact-admin-${nonce}`;
    const userToken = `contact-user-${nonce}`;
    const otherToken = `contact-other-${nonce}`;

    try {
      await db.insert(workspaceSessions).values([
        { accountId: adminId, tokenHash: hashSessionToken(adminToken), expiresAt: new Date(Date.now() + 60_000) },
        { accountId: userId, tokenHash: hashSessionToken(userToken), expiresAt: new Date(Date.now() + 60_000) },
        { accountId: otherId, tokenHash: hashSessionToken(otherToken), expiresAt: new Date(Date.now() + 60_000) },
      ]);
      const publicCaller = appRouter.createCaller(testContext());
      const adminCaller = appRouter.createCaller(testContext(adminToken));
      const userCaller = appRouter.createCaller(testContext(userToken));
      const otherCaller = appRouter.createCaller(testContext(otherToken));

      const publicContact = await publicCaller.workspace.submitPublicContactMessage({ fullName: "Public Contact QA", email: `public.contact.${nonce}@example.com`, phone: "08001234567", message: "Please help with a CampaignCloud AI question." });
      const workspaceContact = await userCaller.workspace.submitWorkspaceContactMessage({ phone: "08123456789", message: "I need help with my secure dashboard campaign request." });

      const userThreads = await userCaller.workspace.contactConversations();
      expect(userThreads).toHaveLength(1);
      expect(userThreads[0]).toMatchObject({ id: workspaceContact.conversationId, accountId: userId, source: "workspace", phone: "08123456789" });
      expect(userThreads[0]?.messages).toEqual([expect.objectContaining({ senderType: "user", body: "I need help with my secure dashboard campaign request." })]);
      const otherThreads = await otherCaller.workspace.contactConversations();
      expect(otherThreads).toHaveLength(0);

      const adminDashboard = await adminCaller.workspace.admin.dashboard();
      expect(adminDashboard.contactConversations).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: publicContact.conversationId, source: "public", phone: "08001234567" }),
        expect.objectContaining({ id: workspaceContact.conversationId, source: "workspace", accountId: userId }),
      ]));
      await expect(userCaller.workspace.admin.replyToContactConversation({ conversationId: workspaceContact.conversationId, message: "A regular user must not be able to reply as an administrator." })).rejects.toThrow("Administrator access is required");

      await adminCaller.workspace.admin.replyToContactConversation({ conversationId: workspaceContact.conversationId, message: "Your request has been reviewed. Please check the campaign schedule." });
      const repliedThreads = await userCaller.workspace.contactConversations();
      expect(repliedThreads[0]?.messages).toEqual(expect.arrayContaining([expect.objectContaining({ senderType: "admin", body: "Your request has been reviewed. Please check the campaign schedule." })]));
      const userNotices = await db.select().from(workspaceNotifications).where(eq(workspaceNotifications.recipientAccountId, userId));
      expect(userNotices).toEqual(expect.arrayContaining([expect.objectContaining({ title: "Contact Us reply" })]));

      await adminCaller.workspace.admin.setContactConversationStatus({ conversationId: workspaceContact.conversationId, status: "closed" });
      await expect(userCaller.workspace.submitWorkspaceContactMessage({ phone: "08123456789", message: "This closed conversation should not accept another message.", conversationId: workspaceContact.conversationId })).rejects.toThrow("This contact conversation is closed");
    } finally {
      const conversations = await db.select().from(contactConversations).where(inArray(contactConversations.accountId, [userId, otherId]));
      const allQaConversations = await db.select().from(contactConversations).where(eq(contactConversations.email, `public.contact.${nonce}@example.com`));
      const conversationIds = [...conversations, ...allQaConversations].map((conversation) => conversation.id);
      if (conversationIds.length) await db.delete(contactMessages).where(inArray(contactMessages.contactConversationId, conversationIds));
      if (conversationIds.length) await db.delete(contactConversations).where(inArray(contactConversations.id, conversationIds));
      await db.delete(workspaceNotifications).where(inArray(workspaceNotifications.recipientAccountId, [adminId, userId, otherId]));
      await db.delete(workspaceSessions).where(inArray(workspaceSessions.accountId, [adminId, userId, otherId]));
      await db.delete(workspaceAccounts).where(inArray(workspaceAccounts.id, [adminId, userId, otherId]));
    }
  }, 15_000);
});
