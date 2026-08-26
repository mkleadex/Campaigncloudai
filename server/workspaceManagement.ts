/**
 * Shared CampaignCloud AI operations. All mutable records live in the database
 * so administrator changes are reflected for every signed-in workspace user.
 */
import { TRPCError } from "@trpc/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { campaignLgas, campaignStates, paymentSettings, walletCoupons, walletTransactions, workspaceAccounts, workspaceCampaigns, workspaceWallets } from "../drizzle/schema";
import { getDb, getWorkspaceAccountForSession } from "./db";
import { storagePut } from "./storage";
import { hashSessionToken, WORKSPACE_SESSION_COOKIE } from "./workspaceAuth";
import { publicProcedure, router } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";
import { createBolddCheckout, newBolddReference } from "./bolddPayments";

const campaignKind = z.enum(["SMS", "Voice"]);
const paymentStatus = z.enum(["unpaid", "pending_online", "paid"]);
const reviewStatus = z.enum(["not_submitted", "pending_review", "approved", "rejected"]);
const deliveryStatus = z.enum(["not_scheduled", "scheduled", "completed"]);
const storedAudioUrl = z.string().regex(/^\/manus-storage\/workspace-audio\/\d+\//, "Audio must be a stored workspace recording.");

const DEFAULT_GEOGRAPHY = [
  { name: "Lagos", lgas: [{ name: "Ikeja", estimatedReach: 20000 }, { name: "Surulere", estimatedReach: 18000 }] },
  { name: "Federal Capital Territory", lgas: [{ name: "Abuja Municipal", estimatedReach: 25000 }] },
] as const;

function cookieValue(cookieHeader: string | undefined, name: string) {
  return cookieHeader?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

async function accountForRequest(ctx: TrpcContext) {
  const token = cookieValue(ctx.req.headers.cookie, WORKSPACE_SESSION_COOKIE);
  if (!token) throw new TRPCError({ code: "UNAUTHORIZED", message: "Please sign in to continue." });
  const account = await getWorkspaceAccountForSession(hashSessionToken(decodeURIComponent(token)));
  if (!account) throw new TRPCError({ code: "UNAUTHORIZED", message: "Your session has expired. Please sign in again." });
  return account;
}

async function adminForRequest(ctx: TrpcContext) {
  const account = await accountForRequest(ctx);
  if (account.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Administrator access is required." });
  return account;
}

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The workspace database is unavailable." });
  return db;
}

async function ensureWallet(accountId: number) {
  const db = await dbOrThrow();
  await db.insert(workspaceWallets).values({ accountId, balance: 0 }).onDuplicateKeyUpdate({ set: { accountId } });
  const wallet = await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, accountId)).limit(1);
  return wallet[0]!;
}

function paymentRate(quantity: number) {
  if (quantity >= 50_000) return 80;
  if (quantity >= 20_000) return 85;
  if (quantity >= 5_000) return 95;
  return 100;
}

function campaignReference(id: number) {
  return `CC-${String(id).padStart(6, "0")}`;
}

function requestOrigin(ctx: TrpcContext) {
  const forwarded = ctx.req.headers["x-forwarded-proto"];
  const protocol = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0] || ctx.req.protocol || "https";
  const host = ctx.req.get("host");
  if (!host) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to establish the payment return address." });
  return `${protocol}://${host}`;
}

async function geographyRows() {
  const db = await dbOrThrow();
  const states = await db.select().from(campaignStates).orderBy(campaignStates.name);
  const lgas = await db.select().from(campaignLgas).orderBy(campaignLgas.name);
  return states.map((state) => ({ ...state, lgas: lgas.filter((lga) => lga.stateId === state.id) }));
}

async function bootstrapGeography() {
  const db = await dbOrThrow();
  const current = await db.select().from(campaignStates).limit(1);
  if (current.length) return;
  for (const state of DEFAULT_GEOGRAPHY) {
    const result = await db.insert(campaignStates).values({ name: state.name });
    const stateId = Number(result[0].insertId);
    await db.insert(campaignLgas).values(state.lgas.map((lga) => ({ stateId, name: lga.name, estimatedReach: lga.estimatedReach })));
  }
}

async function paymentLink() {
  const db = await dbOrThrow();
  const setting = await db.select().from(paymentSettings).orderBy(desc(paymentSettings.updatedAt)).limit(1);
  return setting[0]?.paymentLink ?? null;
}

async function campaignsFor(accountId: number, all = false) {
  const db = await dbOrThrow();
  const rows = all ? await db.select().from(workspaceCampaigns).orderBy(desc(workspaceCampaigns.createdAt)) : await db.select().from(workspaceCampaigns).where(eq(workspaceCampaigns.accountId, accountId)).orderBy(desc(workspaceCampaigns.createdAt));
  const states = await db.select().from(campaignStates);
  const lgas = await db.select().from(campaignLgas);
  const accounts = all ? await db.select({ id: workspaceAccounts.id, fullName: workspaceAccounts.fullName, email: workspaceAccounts.email }).from(workspaceAccounts) : [];
  return rows.map((row) => ({
    ...row,
    reference: campaignReference(row.id),
    stateName: states.find((state) => state.id === row.stateId)?.name ?? "Removed state",
    lgaName: lgas.find((lga) => lga.id === row.lgaId)?.name ?? "Removed local government",
    account: all ? accounts.find((account) => account.id === row.accountId) ?? null : undefined,
  }));
}

export const workspaceManagementRouter = router({
  bootstrap: publicProcedure.mutation(async ({ ctx }) => {
    await accountForRequest(ctx);
    await bootstrapGeography();
    return { success: true };
  }),
  overview: publicProcedure.query(async ({ ctx }) => {
    const account = await accountForRequest(ctx);
    await bootstrapGeography();
    const wallet = await ensureWallet(account.id);
    const [geography, campaigns, transactions, link] = await Promise.all([
      geographyRows(),
      campaignsFor(account.id),
      (await dbOrThrow()).select().from(walletTransactions).where(eq(walletTransactions.accountId, account.id)).orderBy(desc(walletTransactions.createdAt)).limit(25),
      paymentLink(),
    ]);
    return { geography, campaigns, transactions, paymentLink: link, wallet, profile: { fullName: account.fullName, organization: account.organization, email: account.email, phone: account.phone, role: account.role } };
  }),
  createCampaign: publicProcedure.input(z.object({ type: campaignKind, stateId: z.number().int().positive(), lgaId: z.number().int().positive(), requestedQuantity: z.number().int().positive(), senderId: z.string().trim().max(32).optional(), message: z.string().trim().max(1600).optional(), dedicatedNumber: z.boolean().default(false), scheduledFor: z.string().datetime().optional(), audioKey: z.string().max(512).optional(), audioUrl: z.union([z.string().url().max(1024), storedAudioUrl.max(1024)]).optional(), audioDurationSeconds: z.number().int().min(1).max(30).optional() })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    const lga = await db.select().from(campaignLgas).where(and(eq(campaignLgas.id, input.lgaId), eq(campaignLgas.stateId, input.stateId))).limit(1);
    if (!lga[0]) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose an active state and local government." });
    if (input.requestedQuantity > lga[0].estimatedReach) throw new TRPCError({ code: "BAD_REQUEST", message: "The requested quantity exceeds the configured aggregate reach." });
    if (input.type === "Voice" && (!input.audioKey || !input.audioUrl || !input.audioDurationSeconds)) throw new TRPCError({ code: "BAD_REQUEST", message: "Upload a voice recording of 30 seconds or less before submitting a Voice campaign." });
    if (input.type === "Voice" && (!input.audioKey?.startsWith(`workspace-audio/${account.id}/`) || !input.audioUrl?.includes(input.audioKey))) throw new TRPCError({ code: "BAD_REQUEST", message: "The uploaded voice recording does not belong to this workspace." });
    const amount = input.requestedQuantity * paymentRate(input.requestedQuantity) + (input.type === "Voice" && input.dedicatedNumber ? 95_000 : 0);
    const result = await db.insert(workspaceCampaigns).values({ accountId: account.id, type: input.type, stateId: input.stateId, lgaId: input.lgaId, requestedQuantity: input.requestedQuantity, amount, senderId: input.senderId || null, message: input.message || null, dedicatedNumber: input.dedicatedNumber ? "yes" : "no", scheduledFor: input.scheduledFor ? new Date(input.scheduledFor) : null, audioKey: input.audioKey || null, audioUrl: input.audioUrl || null, audioDurationSeconds: input.audioDurationSeconds ?? null, paymentStatus: "unpaid", reviewStatus: "not_submitted", deliveryStatus: "not_scheduled" });
    return { id: Number(result[0].insertId), amount, paymentStatus: "unpaid" as const };
  }),
  uploadVoice: publicProcedure.input(z.object({ fileName: z.string().trim().min(1).max(180), contentType: z.enum(["audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4", "audio/webm"]), dataUrl: z.string().min(30).max(20_000_000), durationSeconds: z.number().int().min(1).max(30) })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const base64 = input.dataUrl.includes(",") ? input.dataUrl.slice(input.dataUrl.indexOf(",") + 1) : input.dataUrl;
    const bytes = Buffer.from(base64, "base64");
    if (!bytes.length || bytes.length > 12 * 1024 * 1024) throw new TRPCError({ code: "BAD_REQUEST", message: "Upload an audio file smaller than 12 MB." });
    const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const stored = await storagePut(`workspace-audio/${account.id}/${Date.now()}-${safeName}`, bytes, input.contentType);
    return { ...stored, durationSeconds: input.durationSeconds };
  }),
  payCampaignFromWallet: publicProcedure.input(z.object({ campaignId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    const campaign = await db.select().from(workspaceCampaigns).where(and(eq(workspaceCampaigns.id, input.campaignId), eq(workspaceCampaigns.accountId, account.id))).limit(1);
    if (!campaign[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign request not found." });
    if (campaign[0].paymentStatus === "paid") throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign has already been paid." });
    if (campaign[0].paymentStatus === "pending_online") throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign is awaiting Boldd payment verification. Please wait before choosing another payment method." });
    const wallet = await ensureWallet(account.id);
    if (wallet.balance < campaign[0].amount) throw new TRPCError({ code: "BAD_REQUEST", message: "Your wallet balance is too low. Fund the wallet or redeem a coupon first." });
    await db.update(workspaceWallets).set({ balance: wallet.balance - campaign[0].amount }).where(eq(workspaceWallets.accountId, account.id));
    await db.update(workspaceCampaigns).set({ paymentStatus: "paid", reviewStatus: "pending_review" }).where(eq(workspaceCampaigns.id, input.campaignId));
    await db.insert(walletTransactions).values({ accountId: account.id, amount: -campaign[0].amount, type: "campaign_debit", status: "confirmed", reference: `CMP-${campaignReference(campaign[0].id)}`, note: `Payment for ${campaignReference(campaign[0].id)}` });
    return { success: true };
  }),
  createOnlinePaymentIntent: publicProcedure.input(z.object({ amount: z.number().int().positive().max(50_000_000).optional(), campaignId: z.number().int().positive().optional() }).refine((input) => Boolean(input.campaignId || input.amount), { message: "Enter an amount or choose a campaign to pay." })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const link = await paymentLink();
    if (!link) throw new TRPCError({ code: "BAD_REQUEST", message: "Online funding is not configured yet. Contact the administrator for a payment link or coupon." });
    const db = await dbOrThrow();
    const campaign = input.campaignId ? (await db.select().from(workspaceCampaigns).where(and(eq(workspaceCampaigns.id, input.campaignId), eq(workspaceCampaigns.accountId, account.id))).limit(1))[0] : null;
    if (input.campaignId && !campaign) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign request not found." });
    if (campaign?.paymentStatus === "paid") throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign has already been paid." });
    if (campaign?.paymentStatus === "pending_online") throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign is already awaiting payment confirmation." });
    const amount = campaign?.amount ?? input.amount!;
    const reference = newBolddReference();
    const checkout = await createBolddCheckout({ fullName: account.fullName, email: account.email, phone: account.phone, amount, reference, redirectUrl: `${requestOrigin(ctx)}/dashboard/${campaign ? "campaigns" : "wallet"}?payment=return` }).catch((error: unknown) => { throw new TRPCError({ code: "BAD_GATEWAY", message: error instanceof Error ? error.message : "Unable to begin the secure Boldd checkout." }); });
    await ensureWallet(account.id);
    await db.insert(walletTransactions).values({ accountId: account.id, campaignId: campaign?.id ?? null, amount, type: "online_payment", status: "pending", reference, provider: "boldd", providerReference: checkout.providerReference, note: campaign ? `Awaiting Boldd payment for ${campaignReference(campaign.id)}` : "Awaiting Boldd wallet funding confirmation" });
    if (campaign) await db.update(workspaceCampaigns).set({ paymentStatus: "pending_online" }).where(eq(workspaceCampaigns.id, campaign.id));
    return { reference, checkoutUrl: checkout.checkoutUrl };
  }),
  redeemCoupon: publicProcedure.input(z.object({ code: z.string().trim().min(4).max(64) })).mutation(async ({ ctx, input }) => {
    const account = await accountForRequest(ctx);
    const db = await dbOrThrow();
    const coupon = await db.select().from(walletCoupons).where(eq(walletCoupons.code, input.code.trim().toUpperCase())).limit(1);
    if (!coupon[0] || coupon[0].status !== "active") throw new TRPCError({ code: "BAD_REQUEST", message: "This coupon is invalid, redeemed, or no longer active." });
    const wallet = await ensureWallet(account.id);
    await db.update(walletCoupons).set({ status: "redeemed", redeemedByAccountId: account.id, redeemedAt: new Date() }).where(eq(walletCoupons.id, coupon[0].id));
    await db.update(workspaceWallets).set({ balance: wallet.balance + coupon[0].amount }).where(eq(workspaceWallets.accountId, account.id));
    await db.insert(walletTransactions).values({ accountId: account.id, amount: coupon[0].amount, type: "coupon_credit", status: "confirmed", reference: `CPN-${coupon[0].code}`, note: "Coupon wallet funding" });
    return { amount: coupon[0].amount };
  }),
  admin: router({
    dashboard: publicProcedure.query(async ({ ctx }) => {
      await adminForRequest(ctx);
      await bootstrapGeography();
      const db = await dbOrThrow();
      const [users, geography, campaigns, coupons, setting] = await Promise.all([
        db.select({ id: workspaceAccounts.id, fullName: workspaceAccounts.fullName, organization: workspaceAccounts.organization, email: workspaceAccounts.email, phone: workspaceAccounts.phone, role: workspaceAccounts.role, createdAt: workspaceAccounts.createdAt, lastSignedIn: workspaceAccounts.lastSignedIn }).from(workspaceAccounts).orderBy(desc(workspaceAccounts.createdAt)),
        geographyRows(),
        campaignsFor(0, true),
        db.select().from(walletCoupons).orderBy(desc(walletCoupons.createdAt)).limit(30),
        db.select().from(paymentSettings).orderBy(desc(paymentSettings.updatedAt)).limit(1),
      ]);
      return { users, geography, campaigns, coupons, paymentLink: setting[0]?.paymentLink ?? "" };
    }),
    setPaymentLink: publicProcedure.input(z.object({ paymentLink: z.string().trim().url().max(1024) })).mutation(async ({ ctx, input }) => {
      const account = await adminForRequest(ctx);
      const db = await dbOrThrow();
      const settings = await db.select().from(paymentSettings).limit(1);
      if (settings[0]) await db.update(paymentSettings).set({ paymentLink: input.paymentLink, updatedByAccountId: account.id }).where(eq(paymentSettings.id, settings[0].id));
      else await db.insert(paymentSettings).values({ paymentLink: input.paymentLink, updatedByAccountId: account.id });
      return { paymentLink: input.paymentLink };
    }),
    createCoupon: publicProcedure.input(z.object({ amount: z.number().int().positive().max(50_000_000) })).mutation(async ({ ctx, input }) => {
      const account = await adminForRequest(ctx);
      const db = await dbOrThrow();
      const code = `CC-${randomBytes(5).toString("hex").toUpperCase()}`;
      await db.insert(walletCoupons).values({ code, amount: input.amount, createdByAccountId: account.id, status: "active" });
      return { code, amount: input.amount };
    }),
    voidCoupon: publicProcedure.input(z.object({ couponId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.update(walletCoupons).set({ status: "void" }).where(and(eq(walletCoupons.id, input.couponId), eq(walletCoupons.status, "active")));
      return { success: true };
    }),
    addState: publicProcedure.input(z.object({ name: z.string().trim().min(2).max(120) })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      const result = await db.insert(campaignStates).values({ name: input.name.trim() });
      return { id: Number(result[0].insertId) };
    }),
    deleteState: publicProcedure.input(z.object({ stateId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.delete(campaignLgas).where(eq(campaignLgas.stateId, input.stateId));
      await db.delete(campaignStates).where(eq(campaignStates.id, input.stateId));
      return { success: true };
    }),
    addLga: publicProcedure.input(z.object({ stateId: z.number().int().positive(), name: z.string().trim().min(2).max(120), estimatedReach: z.number().int().min(0).max(100_000_000) })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      const result = await db.insert(campaignLgas).values(input);
      return { id: Number(result[0].insertId) };
    }),
    updateReach: publicProcedure.input(z.object({ lgaId: z.number().int().positive(), estimatedReach: z.number().int().min(0).max(100_000_000) })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.update(campaignLgas).set({ estimatedReach: input.estimatedReach }).where(eq(campaignLgas.id, input.lgaId));
      return { success: true };
    }),
    deleteLga: publicProcedure.input(z.object({ lgaId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.delete(campaignLgas).where(eq(campaignLgas.id, input.lgaId));
      return { success: true };
    }),
    deleteCampaign: publicProcedure.input(z.object({ campaignId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await adminForRequest(ctx);
      const db = await dbOrThrow();
      await db.delete(workspaceCampaigns).where(eq(workspaceCampaigns.id, input.campaignId));
      return { success: true };
    }),
  }),
});
