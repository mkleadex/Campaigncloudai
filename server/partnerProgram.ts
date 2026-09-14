import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { partnerCommissionEarnings, partnerCustomerAssignments, partnerMembershipProfiles, partnerProgramAudit, partnerTierSettings, walletTransactions, workspaceAccounts, workspaceCampaigns, workspaceNotifications, workspaceWallets } from "../drizzle/schema";
import { getDb } from "./db";

export const PARTNER_TIERS = ["customer", "agent", "partner", "super_partner"] as const;
export const UPGRADEABLE_PARTNER_TIERS = ["agent", "partner", "super_partner"] as const;
export type PartnerTier = typeof PARTNER_TIERS[number];
export type UpgradeablePartnerTier = typeof UPGRADEABLE_PARTNER_TIERS[number];
export type PartnerProfileStatus = "active" | "suspended";
export type PartnerViewOverride = "inherit" | "enabled" | "disabled";

const DEFAULT_PARTNER_TIERS = [
  { tier: "agent" as const, label: "Agent", upgradeFee: 100_000, commissionPercent: 0, active: "yes" as const, allowAssignedCustomerView: "yes" as const, autoCreditCommission: "no" as const },
  { tier: "partner" as const, label: "Partner", upgradeFee: 250_000, commissionPercent: 0, active: "yes" as const, allowAssignedCustomerView: "yes" as const, autoCreditCommission: "no" as const },
  { tier: "super_partner" as const, label: "Super Partner", upgradeFee: 500_000, commissionPercent: 0, active: "yes" as const, allowAssignedCustomerView: "yes" as const, autoCreditCommission: "no" as const },
] as const;

function programmeReference(prefix: string) {
  return `${prefix}-${randomBytes(8).toString("hex").toUpperCase()}`;
}

function rank(tier: PartnerTier) {
  return PARTNER_TIERS.indexOf(tier);
}

function parseTags(value: string) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every((tag) => typeof tag === "string") ? parsed : [];
  } catch {
    return [];
  }
}

export function normalizePartnerTags(tags: string[]) {
  return Array.from(new Set(tags.map((tag) => tag.trim()).filter((tag) => tag.length >= 2 && tag.length <= 40))).slice(0, 8);
}

async function database() {
  const db = await getDb();
  if (!db) throw new Error("The workspace database is unavailable.");
  return db;
}

async function ensureWallet(db: Awaited<ReturnType<typeof database>>, accountId: number) {
  await db.insert(workspaceWallets).values({ accountId, balance: 0 }).onDuplicateKeyUpdate({ set: { accountId } });
  return (await db.select().from(workspaceWallets).where(eq(workspaceWallets.accountId, accountId)).limit(1))[0]!;
}

export async function bootstrapPartnerProgram() {
  const db = await database();
  for (const setting of DEFAULT_PARTNER_TIERS) {
    await db.insert(partnerTierSettings).values(setting).onDuplicateKeyUpdate({ set: { tier: setting.tier } });
  }
}

async function profileForAccount(accountId: number) {
  const db = await database();
  await db.insert(partnerMembershipProfiles).values({ accountId, tier: "customer", status: "active", tags: "[]", assignedCustomerViewOverride: "inherit" }).onDuplicateKeyUpdate({ set: { accountId } });
  return (await db.select().from(partnerMembershipProfiles).where(eq(partnerMembershipProfiles.accountId, accountId)).limit(1))[0]!;
}

async function tierSettingsFor(tier: UpgradeablePartnerTier) {
  await bootstrapPartnerProgram();
  const db = await database();
  return (await db.select().from(partnerTierSettings).where(eq(partnerTierSettings.tier, tier)).limit(1))[0]!;
}

async function audit(input: { actorAccountId?: number | null; subjectAccountId?: number | null; action: string; detail?: string }) {
  const db = await database();
  await db.insert(partnerProgramAudit).values({ actorAccountId: input.actorAccountId ?? null, subjectAccountId: input.subjectAccountId ?? null, action: input.action, detail: input.detail ?? null });
}

function canViewAssignedCustomers(profile: typeof partnerMembershipProfiles.$inferSelect, setting: typeof partnerTierSettings.$inferSelect | null) {
  if (profile.tier === "customer" || profile.status !== "active" || !setting || setting.active !== "yes") return false;
  if (profile.assignedCustomerViewOverride === "enabled") return true;
  if (profile.assignedCustomerViewOverride === "disabled") return false;
  return setting.allowAssignedCustomerView === "yes";
}

export async function partnerProgrammeForAccount(accountId: number) {
  await bootstrapPartnerProgram();
  const db = await database();
  const profile = await profileForAccount(accountId);
  const settings = await db.select().from(partnerTierSettings).orderBy(partnerTierSettings.upgradeFee);
  const setting = profile.tier === "customer" ? null : settings.find((row) => row.tier === profile.tier) ?? null;
  const earnings = await db.select().from(partnerCommissionEarnings).where(eq(partnerCommissionEarnings.beneficiaryAccountId, accountId)).orderBy(desc(partnerCommissionEarnings.createdAt)).limit(100);
  const assignments = await db.select().from(partnerCustomerAssignments).where(eq(partnerCustomerAssignments.partnerAccountId, accountId));
  const currentRank = rank(profile.tier);
  return {
    membership: {
      tier: profile.tier,
      status: profile.status,
      tags: parseTags(profile.tags),
      upgradedAt: profile.upgradedAt,
      commissionPercent: profile.commissionPercentOverride ?? setting?.commissionPercent ?? 0,
      canViewAssignedCustomers: canViewAssignedCustomers(profile, setting),
      label: setting?.label ?? "Customer",
    },
    upgradeOptions: settings.filter((row) => row.active === "yes" && rank(row.tier) > currentRank).map((row) => ({ tier: row.tier, label: row.label, upgradeFee: row.upgradeFee, active: row.active })),
    assignmentCount: assignments.length,
    commission: {
      pendingAmount: earnings.filter((earning) => earning.status === "pending").reduce((total, earning) => total + earning.amount, 0),
      creditedAmount: earnings.filter((earning) => earning.status === "credited").reduce((total, earning) => total + earning.amount, 0),
      earnings: earnings.map((earning) => ({ id: earning.id, beneficiaryAccountId: earning.beneficiaryAccountId, customerAccountId: earning.customerAccountId, workspaceCampaignId: earning.workspaceCampaignId, sourceAmount: earning.sourceAmount, commissionPercent: earning.commissionPercent, amount: earning.amount, status: earning.status, createdAt: earning.createdAt, creditedAt: earning.creditedAt, note: earning.note })),
    },
  };
}

export async function upgradePartnerMembership(input: { accountId: number; targetTier: UpgradeablePartnerTier }) {
  await bootstrapPartnerProgram();
  const db = await database();
  const [profile, setting] = await Promise.all([profileForAccount(input.accountId), tierSettingsFor(input.targetTier)]);
  if (profile.status !== "active") throw new Error("Your programme membership is suspended. Contact the administrator before upgrading.");
  if (setting.active !== "yes") throw new Error("This membership upgrade is not currently available.");
  if (rank(input.targetTier) <= rank(profile.tier)) throw new Error("Choose a membership tier above your current account type.");
  const wallet = await ensureWallet(db, input.accountId);
  if (wallet.balance < setting.upgradeFee) throw new Error(`Your wallet balance is too low. Fund at least ₦${setting.upgradeFee.toLocaleString("en-NG")} to upgrade.`);
  const now = new Date();
  const reference = programmeReference("UPG");
  await db.transaction(async (tx) => {
    const debit = await tx.update(workspaceWallets).set({ balance: sql`${workspaceWallets.balance} - ${setting.upgradeFee}` }).where(and(eq(workspaceWallets.accountId, input.accountId), sql`${workspaceWallets.balance} >= ${setting.upgradeFee}`));
    if (Number(debit[0].affectedRows ?? 0) !== 1) throw new Error("Your wallet balance changed before the upgrade could be completed. Refresh and try again.");
    await tx.update(partnerMembershipProfiles).set({ tier: input.targetTier, status: "active", upgradedAt: now, updatedByAccountId: input.accountId }).where(eq(partnerMembershipProfiles.accountId, input.accountId));
    await tx.insert(walletTransactions).values({ accountId: input.accountId, amount: -setting.upgradeFee, type: "partner_upgrade", status: "confirmed", reference, note: `One-time ${setting.label} membership upgrade` });
    await tx.insert(partnerProgramAudit).values({ actorAccountId: input.accountId, subjectAccountId: input.accountId, action: "membership_self_upgrade", detail: JSON.stringify({ targetTier: input.targetTier, fee: setting.upgradeFee, reference }) });
    await tx.insert(workspaceNotifications).values({ recipientAccountId: input.accountId, title: "Membership upgraded", body: `Your account is now a ${setting.label}. ₦${setting.upgradeFee.toLocaleString("en-NG")} was paid once from your wallet.`, type: "account", createdByAccountId: input.accountId });
  });
  return { tier: input.targetTier, label: setting.label, fee: setting.upgradeFee };
}

export async function setPartnerMembershipByAdmin(input: { actorAccountId: number; accountId: number; tier: PartnerTier; status: PartnerProfileStatus; tags: string[]; assignedCustomerViewOverride: PartnerViewOverride; commissionPercentOverride?: number | null }) {
  const db = await database();
  const account = (await db.select({ id: workspaceAccounts.id, accessStatus: workspaceAccounts.accessStatus }).from(workspaceAccounts).where(eq(workspaceAccounts.id, input.accountId)).limit(1))[0];
  if (!account) throw new Error("Registered user not found.");
  if (input.tier !== "customer") await tierSettingsFor(input.tier);
  const tags = normalizePartnerTags(input.tags);
  await db.insert(partnerMembershipProfiles).values({ accountId: input.accountId, tier: input.tier, status: input.status, tags: JSON.stringify(tags), assignedCustomerViewOverride: input.assignedCustomerViewOverride, commissionPercentOverride: input.commissionPercentOverride ?? null, updatedByAccountId: input.actorAccountId, upgradedAt: input.tier === "customer" ? null : new Date() }).onDuplicateKeyUpdate({ set: { tier: input.tier, status: input.status, tags: JSON.stringify(tags), assignedCustomerViewOverride: input.assignedCustomerViewOverride, commissionPercentOverride: input.commissionPercentOverride ?? null, updatedByAccountId: input.actorAccountId, upgradedAt: input.tier === "customer" ? null : new Date() } });
  await audit({ actorAccountId: input.actorAccountId, subjectAccountId: input.accountId, action: "membership_admin_set", detail: JSON.stringify({ tier: input.tier, status: input.status, tags, assignedCustomerViewOverride: input.assignedCustomerViewOverride, commissionPercentOverride: input.commissionPercentOverride ?? null }) });
  await db.insert(workspaceNotifications).values({ recipientAccountId: input.accountId, title: "Programme membership updated", body: input.tier === "customer" ? "An administrator returned your account to Customer membership." : `An administrator set your membership to ${input.tier.replace("_", " ")}.`, type: "account", createdByAccountId: input.actorAccountId });
  return { accountId: input.accountId, tier: input.tier, status: input.status, tags };
}

export async function savePartnerTierSetting(input: { actorAccountId: number; tier: UpgradeablePartnerTier; label: string; upgradeFee: number; commissionPercent: number; active: "yes" | "no"; allowAssignedCustomerView: "yes" | "no"; autoCreditCommission: "yes" | "no" }) {
  const db = await database();
  await bootstrapPartnerProgram();
  await db.update(partnerTierSettings).set({ label: input.label, upgradeFee: input.upgradeFee, commissionPercent: input.commissionPercent, active: input.active, allowAssignedCustomerView: input.allowAssignedCustomerView, autoCreditCommission: input.autoCreditCommission, updatedByAccountId: input.actorAccountId }).where(eq(partnerTierSettings.tier, input.tier));
  await audit({ actorAccountId: input.actorAccountId, action: "tier_setting_updated", detail: JSON.stringify({ tier: input.tier, upgradeFee: input.upgradeFee, commissionPercent: input.commissionPercent, active: input.active, allowAssignedCustomerView: input.allowAssignedCustomerView, autoCreditCommission: input.autoCreditCommission }) });
  return { success: true };
}

export async function assignCustomerToPartner(input: { actorAccountId: number; customerAccountId: number; partnerAccountId: number; note?: string | null }) {
  const db = await database();
  const [customer, partner] = await Promise.all([
    db.select({ id: workspaceAccounts.id }).from(workspaceAccounts).where(eq(workspaceAccounts.id, input.customerAccountId)).limit(1),
    db.select({ id: workspaceAccounts.id, accessStatus: workspaceAccounts.accessStatus }).from(workspaceAccounts).where(eq(workspaceAccounts.id, input.partnerAccountId)).limit(1),
  ]);
  if (!customer[0] || !partner[0]) throw new Error("Choose an existing customer and programme member.");
  if (input.customerAccountId === input.partnerAccountId) throw new Error("An account cannot be assigned to itself.");
  const membership = await profileForAccount(input.partnerAccountId);
  if (partner[0].accessStatus !== "active" || membership.status !== "active" || membership.tier === "customer") throw new Error("Assign customers only to active Agent, Partner, or Super Partner accounts.");
  const note = input.note?.trim() || null;
  await db.insert(partnerCustomerAssignments).values({ partnerAccountId: input.partnerAccountId, customerAccountId: input.customerAccountId, assignedByAccountId: input.actorAccountId, note }).onDuplicateKeyUpdate({ set: { partnerAccountId: input.partnerAccountId, assignedByAccountId: input.actorAccountId, note } });
  await audit({ actorAccountId: input.actorAccountId, subjectAccountId: input.partnerAccountId, action: "customer_assigned", detail: JSON.stringify({ customerAccountId: input.customerAccountId, note }) });
  await db.insert(workspaceNotifications).values({ recipientAccountId: input.partnerAccountId, title: "Customer assigned", body: "A customer has been assigned to your programme view. You may view eligible campaign activity but cannot edit customer records.", type: "admin", createdByAccountId: input.actorAccountId });
  return { success: true };
}

export async function unassignCustomerFromPartner(input: { actorAccountId: number; customerAccountId: number }) {
  const db = await database();
  const assignment = (await db.select().from(partnerCustomerAssignments).where(eq(partnerCustomerAssignments.customerAccountId, input.customerAccountId)).limit(1))[0];
  if (!assignment) return { success: true };
  await db.delete(partnerCustomerAssignments).where(eq(partnerCustomerAssignments.id, assignment.id));
  await audit({ actorAccountId: input.actorAccountId, subjectAccountId: assignment.partnerAccountId, action: "customer_unassigned", detail: JSON.stringify({ customerAccountId: input.customerAccountId }) });
  return { success: true };
}

export async function assignedCustomerViewsForPartner(accountId: number) {
  const db = await database();
  const profile = await profileForAccount(accountId);
  const setting = profile.tier === "customer" ? null : await tierSettingsFor(profile.tier);
  if (!canViewAssignedCustomers(profile, setting)) return { canViewAssignedCustomers: false, customers: [] };
  const assignments = await db.select().from(partnerCustomerAssignments).where(eq(partnerCustomerAssignments.partnerAccountId, accountId)).orderBy(desc(partnerCustomerAssignments.updatedAt));
  if (!assignments.length) return { canViewAssignedCustomers: true, customers: [] };
  const customerIds = assignments.map((assignment) => assignment.customerAccountId);
  const [customers, campaigns] = await Promise.all([
    db.select({ id: workspaceAccounts.id, fullName: workspaceAccounts.fullName, organization: workspaceAccounts.organization, email: workspaceAccounts.email }).from(workspaceAccounts).where(inArray(workspaceAccounts.id, customerIds)),
    db.select().from(workspaceCampaigns).where(inArray(workspaceCampaigns.accountId, customerIds)).orderBy(desc(workspaceCampaigns.createdAt)),
  ]);
  return {
    canViewAssignedCustomers: true,
    customers: assignments.map((assignment) => {
      const customer = customers.find((item) => item.id === assignment.customerAccountId);
      return {
        assignmentId: assignment.id,
        assignedAt: assignment.assignedAt,
        note: assignment.note,
        customer: customer ? { id: customer.id, fullName: customer.fullName, organization: customer.organization, email: customer.email.replace(/(^.).*(@.*$)/, "$1•••$2") } : null,
        campaigns: campaigns.filter((campaign) => campaign.accountId === assignment.customerAccountId).slice(0, 50).map((campaign) => ({ id: campaign.id, reference: `CC-${String(campaign.id).padStart(6, "0")}`, type: campaign.type, requestedQuantity: campaign.requestedQuantity, paymentStatus: campaign.paymentStatus, reviewStatus: campaign.reviewStatus, deliveryStatus: campaign.deliveryStatus, scheduledFor: campaign.scheduledFor, createdAt: campaign.createdAt })),
      };
    }),
  };
}

export async function recordPartnerCommissionForPaidCampaign(campaignId: number) {
  const db = await database();
  const existing = (await db.select().from(partnerCommissionEarnings).where(eq(partnerCommissionEarnings.workspaceCampaignId, campaignId)).limit(1))[0];
  if (existing) return existing;
  const campaign = (await db.select().from(workspaceCampaigns).where(eq(workspaceCampaigns.id, campaignId)).limit(1))[0];
  if (!campaign || campaign.paymentStatus !== "paid") return null;
  const assignment = (await db.select().from(partnerCustomerAssignments).where(eq(partnerCustomerAssignments.customerAccountId, campaign.accountId)).limit(1))[0];
  if (!assignment) return null;
  const profile = await profileForAccount(assignment.partnerAccountId);
  if (profile.tier === "customer" || profile.status !== "active") return null;
  const setting = await tierSettingsFor(profile.tier);
  if (setting.active !== "yes") return null;
  const commissionPercent = profile.commissionPercentOverride ?? setting.commissionPercent;
  if (commissionPercent <= 0) return null;
  const amount = Math.round(campaign.amount * commissionPercent / 100);
  if (amount <= 0) return null;
  let earningId: number;
  try {
    const result = await db.insert(partnerCommissionEarnings).values({ beneficiaryAccountId: assignment.partnerAccountId, customerAccountId: campaign.accountId, workspaceCampaignId: campaign.id, sourceAmount: campaign.amount, commissionPercent, amount, status: "pending", note: `Commission from ${`CC-${String(campaign.id).padStart(6, "0")}`}` });
    earningId = Number(result[0].insertId);
  } catch {
    return (await db.select().from(partnerCommissionEarnings).where(eq(partnerCommissionEarnings.workspaceCampaignId, campaignId)).limit(1))[0] ?? null;
  }
  await audit({ subjectAccountId: assignment.partnerAccountId, action: "commission_recorded", detail: JSON.stringify({ earningId, campaignId: campaign.id, customerAccountId: campaign.accountId, amount, commissionPercent }) });
  if (setting.autoCreditCommission === "yes") await creditPartnerCommission({ earningId, actorAccountId: null, note: "Automatically credited under active tier setting." });
  return (await db.select().from(partnerCommissionEarnings).where(eq(partnerCommissionEarnings.id, earningId)).limit(1))[0] ?? null;
}

export async function creditPartnerCommission(input: { earningId: number; actorAccountId: number | null; note?: string }) {
  const db = await database();
  const now = new Date();
  const reference = programmeReference("COM");
  const result = await db.transaction(async (tx) => {
    const earning = (await tx.select().from(partnerCommissionEarnings).where(eq(partnerCommissionEarnings.id, input.earningId)).limit(1))[0];
    if (!earning) throw new Error("Commission earning not found.");
    if (earning.status === "credited") return { earning, credited: false };
    if (earning.status !== "pending") throw new Error("This commission earning cannot be credited.");
    const claimed = await tx.update(partnerCommissionEarnings).set({ status: "credited", creditedAt: now, note: input.note ?? earning.note }).where(and(eq(partnerCommissionEarnings.id, earning.id), eq(partnerCommissionEarnings.status, "pending")));
    if (Number(claimed[0].affectedRows ?? 0) !== 1) return { earning, credited: false };
    await tx.insert(workspaceWallets).values({ accountId: earning.beneficiaryAccountId, balance: 0 }).onDuplicateKeyUpdate({ set: { accountId: earning.beneficiaryAccountId } });
    const walletTransaction = await tx.insert(walletTransactions).values({ accountId: earning.beneficiaryAccountId, campaignId: earning.workspaceCampaignId, amount: earning.amount, type: "partner_commission", status: "confirmed", reference, note: input.note ?? `Commission credit for campaign ${earning.workspaceCampaignId}` });
    await tx.update(workspaceWallets).set({ balance: sql`${workspaceWallets.balance} + ${earning.amount}` }).where(eq(workspaceWallets.accountId, earning.beneficiaryAccountId));
    await tx.update(partnerCommissionEarnings).set({ walletTransactionId: Number(walletTransaction[0].insertId), creditedAt: now }).where(eq(partnerCommissionEarnings.id, earning.id));
    await tx.insert(workspaceNotifications).values({ recipientAccountId: earning.beneficiaryAccountId, title: "Commission credited", body: `₦${earning.amount.toLocaleString("en-NG")} commission was added to your wallet.`, type: "payment", createdByAccountId: input.actorAccountId });
    return { earning, credited: true };
  });
  if (result.credited) await audit({ actorAccountId: input.actorAccountId, subjectAccountId: result.earning.beneficiaryAccountId, action: "commission_credited", detail: JSON.stringify({ earningId: result.earning.id, amount: result.earning.amount, reference }) });
  return result;
}

export async function partnerProgramAdminDashboard() {
  await bootstrapPartnerProgram();
  const db = await database();
  const [settings, profiles, assignments, earnings, audits] = await Promise.all([
    db.select().from(partnerTierSettings).orderBy(partnerTierSettings.upgradeFee),
    db.select().from(partnerMembershipProfiles).orderBy(desc(partnerMembershipProfiles.updatedAt)),
    db.select().from(partnerCustomerAssignments).orderBy(desc(partnerCustomerAssignments.updatedAt)),
    db.select().from(partnerCommissionEarnings).orderBy(desc(partnerCommissionEarnings.createdAt)).limit(250),
    db.select().from(partnerProgramAudit).orderBy(desc(partnerProgramAudit.createdAt)).limit(250),
  ]);
  return { settings, memberships: profiles.map((profile) => ({ ...profile, tags: parseTags(profile.tags) })), assignments, earnings, audits };
}
