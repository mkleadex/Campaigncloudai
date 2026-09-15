/**
 * Silver, Gold, and Premium Partner membership domain logic.
 * Application administrators remain separate from membership tiers.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { partnerMembershipProfiles, partnerProgramAudit, partnerTierSettings, walletTransactions, workspaceAccounts, workspaceCampaigns, workspaceWallets } from "../drizzle/schema";
import { getDb } from "./db";

export const PARTNER_TIERS = ["silver", "gold", "premium"] as const;
export type PartnerTier = typeof PARTNER_TIERS[number];
export type MembershipTier = "customer" | PartnerTier;
export type PartnerCampaignType = "SMS" | "Voice" | "Manual SMS";

const TIER_RANK: Record<MembershipTier, number> = { customer: 0, silver: 1, gold: 2, premium: 3 };
const DEFAULT_TIER_SETTINGS = [
  { tier: "silver" as const, label: "Silver Partner", upgradeFee: 100_000 },
  { tier: "gold" as const, label: "Gold Partner", upgradeFee: 250_000 },
  { tier: "premium" as const, label: "Premium Partner", upgradeFee: 500_000 },
];

function reference(prefix: string) {
  return `${prefix}-${randomBytes(8).toString("hex").toUpperCase()}`;
}

function cleanTags(tags: string[]) {
  return Array.from(new Set(tags.map((tag) => tag.trim().replace(/\s+/g, " ")).filter((tag) => tag.length >= 2 && tag.length <= 40))).slice(0, 8);
}

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new Error("Workspace database is unavailable.");
  return db;
}

export async function bootstrapPartnerTiers() {
  const db = await dbOrThrow();
  for (const setting of DEFAULT_TIER_SETTINGS) {
    await db.insert(partnerTierSettings).values({ ...setting, commissionPercent: 0, active: "yes", allowAssignedCustomerView: "no", autoCreditCommission: "no" }).onDuplicateKeyUpdate({ set: { tier: setting.tier } });
  }
}

export async function partnerTierSettingsForAdmin() {
  await bootstrapPartnerTiers();
  const db = await dbOrThrow();
  return db.select().from(partnerTierSettings).orderBy(partnerTierSettings.upgradeFee);
}

export async function membershipProfileForAccount(accountId: number) {
  const db = await dbOrThrow();
  await db.insert(partnerMembershipProfiles).values({ accountId, tier: "customer", status: "active", tags: "[]", assignedCustomerViewOverride: "inherit" }).onDuplicateKeyUpdate({ set: { accountId } });
  return (await db.select().from(partnerMembershipProfiles).where(eq(partnerMembershipProfiles.accountId, accountId)).limit(1))[0]!;
}

export function parseMembershipTags(value: string) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every((tag) => typeof tag === "string") ? cleanTags(parsed) : [];
  } catch {
    return [];
  }
}

export async function partnerCampaignPriceForAccount(accountId: number, type: PartnerCampaignType) {
  await bootstrapPartnerTiers();
  const db = await dbOrThrow();
  const profile = await membershipProfileForAccount(accountId);
  if (profile.status !== "active") return { tier: profile.tier, tierLabel: profile.tier === "customer" ? "Customer" : `${profile.tier[0].toUpperCase()}${profile.tier.slice(1)} Partner`, overrideRate: null, membershipActive: false };
  if (profile.tier === "customer") return { tier: "customer" as const, tierLabel: "Customer", overrideRate: null, membershipActive: true };
  const setting = (await db.select().from(partnerTierSettings).where(and(eq(partnerTierSettings.tier, profile.tier), eq(partnerTierSettings.active, "yes"))).limit(1))[0];
  if (!setting) return { tier: profile.tier, tierLabel: profile.tier[0].toUpperCase() + profile.tier.slice(1), overrideRate: null, membershipActive: false };
  const configuredRate = type === "SMS" ? setting.smsPricePerRecipient : type === "Voice" ? setting.voicePricePerRecipient : setting.manualSmsPricePerPage;
  const overrideRate = Number(configuredRate);
  return { tier: profile.tier, tierLabel: setting.label, overrideRate: Number.isInteger(overrideRate) && overrideRate > 0 ? overrideRate : null, membershipActive: true };
}

export async function partnerProgramForAccount(accountId: number) {
  await bootstrapPartnerTiers();
  const [profile, settings] = await Promise.all([membershipProfileForAccount(accountId), partnerTierSettingsForAdmin()]);
  return {
    membership: { ...profile, tags: parseMembershipTags(profile.tags) },
    tiers: settings.map((setting) => ({ ...setting, priceOverrides: { sms: setting.smsPricePerRecipient, voice: setting.voicePricePerRecipient, manualSms: setting.manualSmsPricePerPage } })),
  };
}

export async function upgradePartnerMembership(input: { accountId: number; targetTier: PartnerTier }) {
  await bootstrapPartnerTiers();
  const db = await dbOrThrow();
  return db.transaction(async (tx) => {
    const [profile, setting] = await Promise.all([
      membershipProfileForAccount(input.accountId),
      tx.select().from(partnerTierSettings).where(and(eq(partnerTierSettings.tier, input.targetTier), eq(partnerTierSettings.active, "yes"))).limit(1),
    ]);
    const selected = setting[0];
    if (!selected) throw new Error("That Partner membership is not currently available.");
    if (profile.status !== "active") throw new Error("Your Partner membership is suspended. Contact the administrator for assistance.");
    if (TIER_RANK[profile.tier] >= TIER_RANK[input.targetTier]) throw new Error("Choose a higher Partner membership tier to upgrade.");
    const walletDebit = await tx.update(workspaceWallets).set({ balance: sql`${workspaceWallets.balance} - ${selected.upgradeFee}` }).where(and(eq(workspaceWallets.accountId, input.accountId), sql`${workspaceWallets.balance} >= ${selected.upgradeFee}`));
    if (Number(walletDebit[0].affectedRows ?? 0) !== 1) throw new Error("Your available wallet balance is not enough for this Partner upgrade. Fund your wallet first.");
    await tx.update(partnerMembershipProfiles).set({ tier: input.targetTier, upgradedAt: new Date(), updatedByAccountId: input.accountId }).where(eq(partnerMembershipProfiles.accountId, input.accountId));
    await tx.insert(walletTransactions).values({ accountId: input.accountId, amount: -selected.upgradeFee, type: "partner_upgrade", status: "confirmed", reference: reference("CC-PARTNER"), provider: "wallet", note: `${selected.label} one-time membership upgrade` });
    await tx.insert(partnerProgramAudit).values({ actorAccountId: input.accountId, subjectAccountId: input.accountId, action: "wallet_membership_upgrade", detail: JSON.stringify({ tier: input.targetTier, fee: selected.upgradeFee }) });
    return { tier: input.targetTier, label: selected.label, fee: selected.upgradeFee };
  });
}

export async function adminSetPartnerMembership(input: { adminId: number; accountId: number; tier: MembershipTier; status: "active" | "suspended"; tags: string[] }) {
  const db = await dbOrThrow();
  const account = (await db.select({ id: workspaceAccounts.id, accessStatus: workspaceAccounts.accessStatus }).from(workspaceAccounts).where(eq(workspaceAccounts.id, input.accountId)).limit(1))[0];
  if (!account) throw new Error("Workspace account not found.");
  await membershipProfileForAccount(input.accountId);
  const tags = cleanTags(input.tags);
  await db.update(partnerMembershipProfiles).set({ tier: input.tier, status: input.status, tags: JSON.stringify(tags), updatedByAccountId: input.adminId, upgradedAt: input.tier === "customer" ? null : new Date() }).where(eq(partnerMembershipProfiles.accountId, input.accountId));
  await db.insert(partnerProgramAudit).values({ actorAccountId: input.adminId, subjectAccountId: input.accountId, action: "admin_membership_update", detail: JSON.stringify({ tier: input.tier, status: input.status, tags }) });
}

export async function adminSetPartnerTierSettings(input: { adminId: number; tier: PartnerTier; upgradeFee: number; smsPricePerRecipient: number | null; voicePricePerRecipient: number | null; manualSmsPricePerPage: number | null; active: "yes" | "no" }) {
  const db = await dbOrThrow();
  const setting = (await db.select().from(partnerTierSettings).where(eq(partnerTierSettings.tier, input.tier)).limit(1))[0];
  if (!setting) throw new Error("Partner tier not found.");
  await db.update(partnerTierSettings).set({ upgradeFee: input.upgradeFee, smsPricePerRecipient: input.smsPricePerRecipient, voicePricePerRecipient: input.voicePricePerRecipient, manualSmsPricePerPage: input.manualSmsPricePerPage, active: input.active, updatedByAccountId: input.adminId }).where(eq(partnerTierSettings.id, setting.id));
  await db.insert(partnerProgramAudit).values({ actorAccountId: input.adminId, action: "tier_pricing_update", detail: JSON.stringify({ tier: input.tier, upgradeFee: input.upgradeFee, smsPricePerRecipient: input.smsPricePerRecipient, voicePricePerRecipient: input.voicePricePerRecipient, manualSmsPricePerPage: input.manualSmsPricePerPage, active: input.active }) });
}

export async function partnerProgrammeAdminDashboard() {
  await bootstrapPartnerTiers();
  const db = await dbOrThrow();
  const [settings, accounts, audits, campaigns] = await Promise.all([
    partnerTierSettingsForAdmin(),
    db.select({ id: workspaceAccounts.id, fullName: workspaceAccounts.fullName, email: workspaceAccounts.email, accessStatus: workspaceAccounts.accessStatus }).from(workspaceAccounts),
    db.select().from(partnerProgramAudit).orderBy(desc(partnerProgramAudit.createdAt)).limit(100),
    db.select({ accountId: workspaceCampaigns.accountId, id: workspaceCampaigns.id, amount: workspaceCampaigns.amount, createdAt: workspaceCampaigns.createdAt }).from(workspaceCampaigns),
  ]);
  for (const account of accounts) await membershipProfileForAccount(account.id);
  const profiles = await db.select().from(partnerMembershipProfiles).orderBy(desc(partnerMembershipProfiles.updatedAt));
  return {
    settings,
    memberships: profiles.map((profile) => ({ ...profile, tags: parseMembershipTags(profile.tags), account: accounts.find((account) => account.id === profile.accountId) ?? null, campaignCount: campaigns.filter((campaign) => campaign.accountId === profile.accountId).length })),
    audit: audits.map((record) => ({ ...record, actor: record.actorAccountId ? accounts.find((account) => account.id === record.actorAccountId) ?? null : null, subject: record.subjectAccountId ? accounts.find((account) => account.id === record.subjectAccountId) ?? null : null })),
  };
}

export function validatePartnerPricing(input: { upgradeFee: number; smsPricePerRecipient: number | null; voicePricePerRecipient: number | null; manualSmsPricePerPage: number | null }) {
  if (!Number.isInteger(input.upgradeFee) || input.upgradeFee < 1) throw new Error("Set a one-time upgrade fee of at least ₦1.");
  for (const price of [input.smsPricePerRecipient, input.voicePricePerRecipient, input.manualSmsPricePerPage]) {
    if (price !== null && (!Number.isInteger(price) || price < 1)) throw new Error("Custom campaign prices must be whole naira amounts of at least ₦1, or left blank to use standard pricing.");
  }
}
