import { COOKIE_NAME } from "@shared/const";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createWorkspaceAccount, createWorkspaceSession, deleteWorkspaceSession, getWorkspaceAccountByEmail, getWorkspaceAccountForSession, touchWorkspaceAccount } from "./db";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { ADMIN_EMAIL, createSessionToken, hashPassword, hashSessionToken, normalizeEmail, SESSION_TTL_SECONDS, verifyPassword, WORKSPACE_SESSION_COOKIE } from "./workspaceAuth";
import { workspaceManagementRouter } from "./workspaceManagement";

const workspaceAccountInput = z.object({
  fullName: z.string().trim().min(2).max(200),
  organization: z.string().trim().max(200).optional().default(""),
  email: z.string().trim().email().max(320),
  phone: z.string().trim().min(5).max(64),
  password: z.string().min(8).max(128),
});

function readCookie(cookieHeader: string | undefined, cookieName: string) {
  if (!cookieHeader) return undefined;
  const encoded = cookieHeader.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  return encoded ? decodeURIComponent(encoded) : undefined;
}

function workspaceCookieOptions() {
  return { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_TTL_SECONDS * 1000 };
}

function safeWorkspaceAccount(account: { fullName: string; organization: string; email: string; phone: string; role: "user" | "admin" }) {
  return { fullName: account.fullName, organization: account.organization, email: account.email, phone: account.phone, role: account.role };
}

async function establishWorkspaceSession(accountId: number, ctx: { res: { cookie: Function } }) {
  const token = createSessionToken();
  await createWorkspaceSession(accountId, hashSessionToken(token), new Date(Date.now() + SESSION_TTL_SECONDS * 1000));
  ctx.res.cookie(WORKSPACE_SESSION_COOKIE, token, workspaceCookieOptions());
}

export const appRouter = router({
    // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  workspaceAuth: router({
    me: publicProcedure.query(async ({ ctx }) => {
      const token = readCookie(ctx.req.headers.cookie, WORKSPACE_SESSION_COOKIE);
      if (!token) return null;
      const account = await getWorkspaceAccountForSession(hashSessionToken(token));
      if (account?.accessStatus === "blocked") {
        ctx.res.clearCookie(WORKSPACE_SESSION_COOKIE, { ...workspaceCookieOptions(), maxAge: -1 });
        return null;
      }
      return account ? safeWorkspaceAccount(account) : null;
    }),
    register: publicProcedure.input(workspaceAccountInput).mutation(async ({ input, ctx }) => {
      const email = normalizeEmail(input.email);
      const existing = await getWorkspaceAccountByEmail(email);
      if (existing) throw new TRPCError({ code: "CONFLICT", message: "An online workspace already exists for this email. Please sign in." });
      const account = await createWorkspaceAccount({
        fullName: input.fullName.trim(),
        organization: input.organization.trim() || "Individual workspace",
        email,
        phone: input.phone.trim(),
        passwordHash: await hashPassword(input.password),
        role: email === ADMIN_EMAIL ? "admin" : "user",
        lastSignedIn: new Date(),
      });
      await establishWorkspaceSession(account.id, ctx);
      return safeWorkspaceAccount(account);
    }),
    login: publicProcedure.input(z.object({ email: z.string().trim().email().max(320), password: z.string().min(1).max(128) })).mutation(async ({ input, ctx }) => {
      const account = await getWorkspaceAccountByEmail(normalizeEmail(input.email));
      if (!account || !(await verifyPassword(input.password, account.passwordHash))) throw new TRPCError({ code: "UNAUTHORIZED", message: "The email or password is incorrect." });
      if (account.accessStatus === "blocked") throw new TRPCError({ code: "FORBIDDEN", message: "This workspace has been blocked. Contact CampaignCloud AI support for assistance." });
      await touchWorkspaceAccount(account.id);
      await establishWorkspaceSession(account.id, ctx);
      return safeWorkspaceAccount(account);
    }),
    logout: publicProcedure.mutation(async ({ ctx }) => {
      const token = readCookie(ctx.req.headers.cookie, WORKSPACE_SESSION_COOKIE);
      if (token) await deleteWorkspaceSession(hashSessionToken(token));
      ctx.res.clearCookie(WORKSPACE_SESSION_COOKIE, { ...workspaceCookieOptions(), maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  workspace: workspaceManagementRouter,

  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),
});

export type AppRouter = typeof appRouter;
