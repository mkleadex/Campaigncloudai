/** Shared server-backed workspace data used by both customer and admin screens. */
import { trpc } from "@/lib/trpc";
import { TRPCClientError } from "@trpc/client";
import { createContext, ReactNode, useContext, useMemo } from "react";
import { useWorkspaceAuth } from "./AuthContext";
import { manualSmsSubmissionFeedback } from "../lib/manualSmsFeedback";
import { manualSmsRefreshFeedback } from "../lib/manualSmsRefreshFeedback";

export type ManagedLga = { id: number; stateId: number; name: string; estimatedReach: number };
export type ManagedState = { id: number; name: string; lgas: ManagedLga[] };
export type ManagedUser = { id: number; fullName: string; organization: string; email: string; phone: string; role: "admin" | "user"; accessStatus: "active" | "blocked"; blockedReason: string | null; createdAt: Date; lastSignedIn: Date };
export type ManagedCampaign = { id: number; reference: string; type: "SMS" | "Voice"; stateName: string; lgaName: string; requestedQuantity: number; amount: number; dedicatedNumber: "yes" | "no"; dedicatedNumberId: number | null; dedicatedNumberValue: string | null; paymentStatus: "unpaid" | "pending_online" | "paid"; reviewStatus: "not_submitted" | "pending_review" | "approved" | "rejected"; deliveryStatus: "not_scheduled" | "scheduled" | "completed"; scheduledFor: Date | null; scheduleType: "standard" | "urgent"; urgentReason: string | null; audioUrl: string | null; audioDurationSeconds: number | null; createdAt: Date; account?: { id: number; fullName: string; email: string } | null };
export type WalletTransaction = { id: number; campaignId: number | null; manualSmsCampaignId: number | null; amount: number; type: "online_payment" | "coupon_credit" | "campaign_debit" | "manual_sms_debit" | "manual_sms_refund" | "admin_adjustment"; status: "pending" | "confirmed" | "void"; reference: string; note: string | null; createdAt: Date };
export type WalletCoupon = { id: number; code: string; amount: number; status: "active" | "redeemed" | "void"; createdAt: Date };
export type WorkspaceNotification = { id: number; title: string; body: string; type: "admin" | "payment" | "campaign" | "account"; readAt: Date | null; createdAt: Date };
export type DedicatedNumber = { id: number; number: string; label: string | null; status: "available" | "assigned" | "inactive"; assignedAccountId: number | null; assignedByAccountId: number | null; assignedAt: Date | null; createdAt: Date };
export type PricingTier = { id: number; label: string; minQuantity: number; maxQuantity: number | null; pricePerRecipient: number; discountPercent: number; status: "active" | "inactive"; createdAt: Date; updatedAt: Date };
export type ManualSmsPricing = { id: number; pricePerPage: number; status: "active" | "inactive"; updatedAt: Date; createdAt: Date };
export type ManualSmsCampaign = { id: number; senderId: string; message?: string; recipientCount: number; messagePages: number; pricePerPage: number; amount: number; status: "processing" | "submitted" | "partial" | "failed" | "completed"; statusDetail: string | null; createdAt: Date; acceptedCount: number; deliveredCount: number; reportCount: number; providerBatches?: Array<{ batchIndex: number; recipientCount: number; acceptedRecipientCount: number; status: "pending" | "accepted" | "failed"; submittedAt: Date | null }>; deliveryReports?: Array<{ recipientMasked: string; status: string; statusCode: string | null; operator: string | null; providerCost: string | null; completedAt: Date | null; lastPolledAt: Date | null }>; account?: { id: number; fullName: string; email: string } | null };
export type ManualSmsReportPreset = { id: number; name: string; statusFilter: "all" | "undelivered" | "pending" | "delivered"; startDate: string | null; endDate: string | null; createdAt: Date; updatedAt: Date };
export type DashboardShortcutPreferences = { order: Array<"new-sms" | "manual-sms" | "new-voice" | "campaigns" | "wallet" | "transactions">; hiddenIds: Array<"new-sms" | "manual-sms" | "new-voice" | "campaigns" | "wallet" | "transactions"> };
export type WorkspaceProfile = { fullName: string; organization: string; email: string; phone: string; role: "admin" | "user"; accessStatus: "active" | "blocked" };
export type TrainingGuidance = { id: number; title: string; description: string; videoUrl: string; active: "yes" | "no"; updatedByAccountId: number; updatedAt: Date; createdAt: Date };

type Result = { ok: boolean; message: string };
type AdminDataContextValue = {
  ready: boolean; loading: boolean; geography: ManagedState[]; users: ManagedUser[]; campaigns: ManagedCampaign[];
  wallet: { balance: number }; transactions: WalletTransaction[]; coupons: WalletCoupon[]; paymentLink: string;
  notifications: WorkspaceNotification[]; unreadNotifications: number; dedicatedNumbers: DedicatedNumber[]; pricingTiers: PricingTier[]; manualSmsPricing: ManualSmsPricing | null; manualSmsCampaigns: ManualSmsCampaign[]; reportPresets: ManualSmsReportPreset[]; shortcutPreferences: DashboardShortcutPreferences; trainingGuidance: TrainingGuidance | null;
  profile: WorkspaceProfile | null;
  refresh: () => Promise<void>;
  addState: (name: string) => Promise<Result>; deleteState: (stateId: number) => Promise<Result>;
  addLga: (stateId: number, name: string, estimatedReach: number) => Promise<Result>; updateReach: (lgaId: number, estimatedReach: number) => Promise<Result>; deleteLga: (lgaId: number) => Promise<Result>;
  setPaymentLink: (link: string) => Promise<Result>; createCoupon: (amount: number) => Promise<{ ok: boolean; message: string; code?: string }>; voidCoupon: (couponId: number) => Promise<Result>;
  deleteCampaign: (campaignId: number) => Promise<Result>; updateCampaignStatus: (campaignId: number, reviewStatus?: ManagedCampaign["reviewStatus"], deliveryStatus?: ManagedCampaign["deliveryStatus"]) => Promise<Result>;
  payCampaignFromWallet: (campaignId: number) => Promise<Result>; createOnlinePaymentIntent: (amount: number) => Promise<{ ok: boolean; message: string; checkoutUrl?: string }>; createOnlineCampaignPayment: (campaignId: number) => Promise<{ ok: boolean; message: string; checkoutUrl?: string }>; redeemCoupon: (code: string) => Promise<Result>;
  markNotificationRead: (notificationId: number) => Promise<Result>; markAllNotificationsRead: () => Promise<Result>;
  sendNotification: (audience: "all" | "specific", identifier: string | undefined, title: string, body: string) => Promise<Result>;
  adjustWallet: (identifier: string, amount: number, note: string) => Promise<Result>; setAccountAccess: (accountId: number, accessStatus: ManagedUser["accessStatus"], reason?: string) => Promise<Result>;
  addDedicatedNumber: (number: string, label?: string) => Promise<Result>; assignDedicatedNumber: (numberId: number, accountId: number) => Promise<Result>; unassignDedicatedNumber: (numberId: number) => Promise<Result>;
  addPricingTier: (tier: Omit<PricingTier, "id" | "status" | "createdAt" | "updatedAt">) => Promise<Result>; updatePricingTier: (tier: Omit<PricingTier, "createdAt" | "updatedAt">) => Promise<Result>; deletePricingTier: (tierId: number) => Promise<Result>;
  setManualSmsPricing: (pricePerPage: number, status: "active" | "inactive") => Promise<Result>; submitManualSms: (recipients: string, senderId: string, message: string, consentConfirmed: boolean) => Promise<{ ok: boolean; message: string; campaignId?: number }>; refreshManualSmsDelivery: (campaignId?: number) => Promise<Result>;
  saveManualSmsReportPreset: (preset: { presetId?: number; name: string; statusFilter: ManualSmsReportPreset["statusFilter"]; startDate?: string | null; endDate?: string | null }) => Promise<Result>; deleteManualSmsReportPreset: (presetId: number) => Promise<Result>; updateDashboardShortcutPreferences: (order: DashboardShortcutPreferences["order"], hiddenIds: DashboardShortcutPreferences["hiddenIds"]) => Promise<Result>;
  updateProfile: (organization: string) => Promise<Result>;
  saveTrainingGuidance: (guidance: { title: string; description: string; videoUrl: string; active: TrainingGuidance["active"] }) => Promise<Result>;
};

const AdminDataContext = createContext<AdminDataContextValue | undefined>(undefined);
const failure = (error: unknown): Result => ({ ok: false, message: error instanceof TRPCClientError ? error.message : "The requested change could not be completed." });

export function AdminDataProvider({ children }: { children: ReactNode }) {
  const { isAdmin, workspace } = useWorkspaceAuth();
  const utils = trpc.useUtils();
  const overview = trpc.workspace.overview.useQuery(undefined, { retry: false, enabled: Boolean(workspace), refetchInterval: 10_000 });
  const admin = trpc.workspace.admin.dashboard.useQuery(undefined, { retry: false, enabled: Boolean(workspace && isAdmin), refetchInterval: 10_000 });
  const addStateMutation = trpc.workspace.admin.addState.useMutation(); const deleteStateMutation = trpc.workspace.admin.deleteState.useMutation(); const addLgaMutation = trpc.workspace.admin.addLga.useMutation(); const updateReachMutation = trpc.workspace.admin.updateReach.useMutation(); const deleteLgaMutation = trpc.workspace.admin.deleteLga.useMutation();
  const paymentLinkMutation = trpc.workspace.admin.setPaymentLink.useMutation(); const createCouponMutation = trpc.workspace.admin.createCoupon.useMutation(); const voidCouponMutation = trpc.workspace.admin.voidCoupon.useMutation(); const deleteCampaignMutation = trpc.workspace.admin.deleteCampaign.useMutation(); const updateCampaignMutation = trpc.workspace.admin.updateCampaignStatus.useMutation();
  const payCampaignMutation = trpc.workspace.payCampaignFromWallet.useMutation(); const paymentIntentMutation = trpc.workspace.createOnlinePaymentIntent.useMutation(); const redeemCouponMutation = trpc.workspace.redeemCoupon.useMutation(); const submitManualSmsMutation = trpc.workspace.submitManualSms.useMutation(); const refreshManualSmsDeliveryMutation = trpc.workspace.refreshManualSmsDelivery.useMutation(); const saveManualSmsReportPresetMutation = trpc.workspace.saveManualSmsReportPreset.useMutation(); const deleteManualSmsReportPresetMutation = trpc.workspace.deleteManualSmsReportPreset.useMutation(); const shortcutPreferencesMutation = trpc.workspace.updateDashboardShortcutPreferences.useMutation();
  const profileMutation = trpc.workspace.updateProfile.useMutation();
  const trainingGuidanceMutation = trpc.workspace.admin.saveTrainingGuidance.useMutation();
  const markNotificationMutation = trpc.workspace.markNotificationRead.useMutation(); const markAllNotificationsMutation = trpc.workspace.markAllNotificationsRead.useMutation(); const sendNotificationMutation = trpc.workspace.admin.sendNotification.useMutation(); const adjustWalletMutation = trpc.workspace.admin.adjustWallet.useMutation(); const accountAccessMutation = trpc.workspace.admin.setAccountAccess.useMutation(); const addNumberMutation = trpc.workspace.admin.addDedicatedNumber.useMutation(); const assignNumberMutation = trpc.workspace.admin.assignDedicatedNumber.useMutation(); const unassignNumberMutation = trpc.workspace.admin.unassignDedicatedNumber.useMutation(); const addPricingMutation = trpc.workspace.admin.addPricingTier.useMutation(); const updatePricingMutation = trpc.workspace.admin.updatePricingTier.useMutation(); const deletePricingMutation = trpc.workspace.admin.deletePricingTier.useMutation(); const manualSmsPricingMutation = trpc.workspace.admin.setManualSmsPricing.useMutation();

  const refresh = async () => { await Promise.all([utils.workspace.overview.invalidate(), utils.workspace.notifications.invalidate(), utils.workspace.admin.dashboard.invalidate(), utils.workspace.admin.financeAudit.invalidate()]); };
  const geography = (overview.data?.geography ?? admin.data?.geography ?? []) as ManagedState[];
  const users = (admin.data?.users ?? []) as ManagedUser[];
  const campaigns = ((isAdmin ? admin.data?.campaigns : overview.data?.campaigns) ?? []) as ManagedCampaign[];
  const transactions = (overview.data?.transactions ?? []) as WalletTransaction[];
  const coupons = (admin.data?.coupons ?? []) as WalletCoupon[];
  const paymentLink = isAdmin ? (admin.data?.paymentLink ?? overview.data?.paymentLink ?? "") : (overview.data?.paymentLink ?? "");
  const notifications = (overview.data?.notifications ?? []) as WorkspaceNotification[];
  const dedicatedNumbers = ((isAdmin ? admin.data?.dedicatedNumbers : overview.data?.dedicatedNumbers) ?? []) as DedicatedNumber[];
  const pricingTiers = ((isAdmin ? admin.data?.pricingTiers : overview.data?.pricingTiers) ?? []) as PricingTier[];
  const manualSmsPricing = ((isAdmin ? admin.data?.manualSmsPricing : overview.data?.manualSmsPricing) ?? null) as ManualSmsPricing | null;
  const manualSmsCampaigns = ((isAdmin ? admin.data?.manualSmsCampaigns : overview.data?.manualSmsCampaigns) ?? []) as ManualSmsCampaign[];
  const reportPresets = (overview.data?.reportPresets ?? []) as ManualSmsReportPreset[];
  const shortcutPreferences = (overview.data?.shortcutPreferences ?? { order: ["new-sms", "manual-sms", "new-voice", "campaigns", "wallet", "transactions"], hiddenIds: [] }) as DashboardShortcutPreferences;
  const profile = (overview.data?.profile ?? null) as WorkspaceProfile | null;
  const trainingGuidance = ((isAdmin ? admin.data?.trainingGuidance : overview.data?.trainingGuidance) ?? null) as TrainingGuidance | null;

  const value = useMemo<AdminDataContextValue>(() => ({
    ready: !overview.isLoading, loading: overview.isLoading || (isAdmin && admin.isLoading), geography, users, campaigns, wallet: overview.data?.wallet ?? { balance: 0 }, transactions, coupons, paymentLink, notifications, unreadNotifications: notifications.filter((notification) => !notification.readAt).length, dedicatedNumbers, pricingTiers, manualSmsPricing, manualSmsCampaigns, reportPresets, shortcutPreferences, trainingGuidance, profile, refresh,
    addState: async (name) => { try { await addStateMutation.mutateAsync({ name }); await refresh(); return { ok: true, message: "State added for all users." }; } catch (error) { return failure(error); } },
    deleteState: async (stateId) => { try { await deleteStateMutation.mutateAsync({ stateId }); await refresh(); return { ok: true, message: "State and local governments removed for all users." }; } catch (error) { return failure(error); } },
    addLga: async (stateId, name, estimatedReach) => { try { await addLgaMutation.mutateAsync({ stateId, name, estimatedReach }); await refresh(); return { ok: true, message: "Local government and reach estimate added for all users." }; } catch (error) { return failure(error); } },
    updateReach: async (lgaId, estimatedReach) => { try { await updateReachMutation.mutateAsync({ lgaId, estimatedReach }); await refresh(); return { ok: true, message: "Aggregate reach updated for all users." }; } catch (error) { return failure(error); } },
    deleteLga: async (lgaId) => { try { await deleteLgaMutation.mutateAsync({ lgaId }); await refresh(); return { ok: true, message: "Local government removed for all users." }; } catch (error) { return failure(error); } },
    setPaymentLink: async (link) => { try { await paymentLinkMutation.mutateAsync({ paymentLink: link }); await refresh(); return { ok: true, message: "Payment link is now available in all user wallets." }; } catch (error) { return failure(error); } },
    createCoupon: async (amount) => { try { const coupon = await createCouponMutation.mutateAsync({ amount }); await refresh(); return { ok: true, code: coupon.code, message: "Coupon created. Give this code to the intended user." }; } catch (error) { return failure(error); } },
    voidCoupon: async (couponId) => { try { await voidCouponMutation.mutateAsync({ couponId }); await refresh(); return { ok: true, message: "Coupon voided." }; } catch (error) { return failure(error); } },
    deleteCampaign: async (campaignId) => { try { await deleteCampaignMutation.mutateAsync({ campaignId }); await refresh(); return { ok: true, message: "Campaign removed from the shared record." }; } catch (error) { return failure(error); } },
    updateCampaignStatus: async (campaignId, reviewStatus, deliveryStatus) => { try { await updateCampaignMutation.mutateAsync({ campaignId, reviewStatus, deliveryStatus }); await refresh(); return { ok: true, message: "Campaign status updated and the customer has been notified." }; } catch (error) { return failure(error); } },
    payCampaignFromWallet: async (campaignId) => { try { await payCampaignMutation.mutateAsync({ campaignId }); await refresh(); return { ok: true, message: "Wallet payment recorded. The campaign is now pending administrative review." }; } catch (error) { return failure(error); } },
    createOnlinePaymentIntent: async (amount) => { try { const intent = await paymentIntentMutation.mutateAsync({ amount }); await refresh(); return { ok: true, checkoutUrl: intent.checkoutUrl, message: `Secure Boldd checkout ${intent.reference} is ready. Your wallet updates after provider verification.` }; } catch (error) { return failure(error); } },
    createOnlineCampaignPayment: async (campaignId) => { try { const intent = await paymentIntentMutation.mutateAsync({ campaignId }); await refresh(); return { ok: true, checkoutUrl: intent.checkoutUrl, message: `Secure Boldd checkout ${intent.reference} is ready. The campaign moves to review only after payment verification.` }; } catch (error) { return failure(error); } },
    redeemCoupon: async (code) => { try { const result = await redeemCouponMutation.mutateAsync({ code }); await refresh(); return { ok: true, message: `₦${result.amount.toLocaleString("en-NG")} was added to your wallet.` }; } catch (error) { return failure(error); } },
    markNotificationRead: async (notificationId) => { try { await markNotificationMutation.mutateAsync({ notificationId }); await refresh(); return { ok: true, message: "Notification marked as read." }; } catch (error) { return failure(error); } },
    markAllNotificationsRead: async () => { try { await markAllNotificationsMutation.mutateAsync(); await refresh(); return { ok: true, message: "Notifications marked as read." }; } catch (error) { return failure(error); } },
    sendNotification: async (audience, identifier, title, body) => { try { const result = await sendNotificationMutation.mutateAsync({ audience, identifier, title, body }); await refresh(); return { ok: true, message: `Notification sent to ${result.count} user${result.count === 1 ? "" : "s"}.` }; } catch (error) { return failure(error); } },
    adjustWallet: async (identifier, amount, note) => { try { const result = await adjustWalletMutation.mutateAsync({ identifier, amount, note }); await refresh(); return { ok: true, message: `${result.fullName}'s wallet is now ₦${result.balance.toLocaleString("en-NG")}.` }; } catch (error) { return failure(error); } },
    setAccountAccess: async (accountId, accessStatus, reason) => { try { await accountAccessMutation.mutateAsync({ accountId, accessStatus, reason }); await refresh(); return { ok: true, message: accessStatus === "blocked" ? "User access blocked and active sessions removed." : "User access restored." }; } catch (error) { return failure(error); } },
    addDedicatedNumber: async (number, label) => { try { await addNumberMutation.mutateAsync({ number, label }); await refresh(); return { ok: true, message: "Dedicated number added to the available inventory." }; } catch (error) { return failure(error); } },
    assignDedicatedNumber: async (numberId, accountId) => { try { await assignNumberMutation.mutateAsync({ numberId, accountId }); await refresh(); return { ok: true, message: "Dedicated number assigned and visible to the user." }; } catch (error) { return failure(error); } },
    unassignDedicatedNumber: async (numberId) => { try { await unassignNumberMutation.mutateAsync({ numberId }); await refresh(); return { ok: true, message: "Dedicated number returned to available inventory." }; } catch (error) { return failure(error); } },
    addPricingTier: async (tier) => { try { await addPricingMutation.mutateAsync(tier); await refresh(); return { ok: true, message: "Pricing tier added for all campaign estimates." }; } catch (error) { return failure(error); } },
    updatePricingTier: async (tier) => { try { await updatePricingMutation.mutateAsync({ tierId: tier.id, label: tier.label, minQuantity: tier.minQuantity, maxQuantity: tier.maxQuantity, pricePerRecipient: tier.pricePerRecipient, discountPercent: tier.discountPercent, status: tier.status }); await refresh(); return { ok: true, message: "Pricing tier updated for all new campaign estimates." }; } catch (error) { return failure(error); } },
    deletePricingTier: async (tierId) => { try { await deletePricingMutation.mutateAsync({ tierId }); await refresh(); return { ok: true, message: "Pricing tier removed." }; } catch (error) { return failure(error); } },
    setManualSmsPricing: async (pricePerPage, status) => { try { await manualSmsPricingMutation.mutateAsync({ pricePerPage, status }); await refresh(); return { ok: true, message: status === "active" ? "Manual SMS page pricing is active for all workspaces." : "Manual SMS pricing has been paused." }; } catch (error) { return failure(error); } },
    submitManualSms: async (recipients, senderId, message, consentConfirmed) => { try { const result = await submitManualSmsMutation.mutateAsync({ recipients, senderId, message, consentConfirmed: true }); await refresh(); return { ok: true, campaignId: result.campaignId, message: manualSmsSubmissionFeedback(result) }; } catch (error) { return { ...failure(error), campaignId: undefined }; } },
    refreshManualSmsDelivery: async (campaignId) => { try { const result = await refreshManualSmsDeliveryMutation.mutateAsync({ campaignId }); await refresh(); return manualSmsRefreshFeedback(result); } catch (error) { return failure(error); } },
    saveManualSmsReportPreset: async (preset) => { try { await saveManualSmsReportPresetMutation.mutateAsync(preset); await refresh(); return { ok: true, message: "Report preset saved." }; } catch (error) { return failure(error); } },
    deleteManualSmsReportPreset: async (presetId) => { try { await deleteManualSmsReportPresetMutation.mutateAsync({ presetId }); await refresh(); return { ok: true, message: "Report preset removed." }; } catch (error) { return failure(error); } },
    updateDashboardShortcutPreferences: async (order, hiddenIds) => { try { await shortcutPreferencesMutation.mutateAsync({ order, hiddenIds }); await refresh(); return { ok: true, message: "Dashboard shortcuts saved." }; } catch (error) { return failure(error); } },
    updateProfile: async (organization) => { try { const result = await profileMutation.mutateAsync({ organization }); await refresh(); return { ok: true, message: result.organization === "Individual workspace" ? "Organisation name cleared." : "Organisation name updated." }; } catch (error) { return failure(error); } },
    saveTrainingGuidance: async (guidance) => { try { await trainingGuidanceMutation.mutateAsync(guidance); await refresh(); return { ok: true, message: guidance.active === "yes" ? "Training video is now visible to users." : "Training video saved as inactive." }; } catch (error) { return failure(error); } },
  }), [addLgaMutation, addNumberMutation, addPricingMutation, addStateMutation, accountAccessMutation, admin.isLoading, adjustWalletMutation, assignNumberMutation, campaigns, coupons, createCouponMutation, dedicatedNumbers, deleteCampaignMutation, deleteLgaMutation, deleteManualSmsReportPresetMutation, deletePricingMutation, deleteStateMutation, geography, isAdmin, manualSmsCampaigns, manualSmsPricing, manualSmsPricingMutation, markAllNotificationsMutation, markNotificationMutation, notifications, overview.data?.wallet, overview.isLoading, payCampaignMutation, paymentIntentMutation, paymentLink, paymentLinkMutation, pricingTiers, profile, profileMutation, redeemCouponMutation, refresh, refreshManualSmsDeliveryMutation, reportPresets, saveManualSmsReportPresetMutation, sendNotificationMutation, shortcutPreferences, shortcutPreferencesMutation, submitManualSmsMutation, trainingGuidance, trainingGuidanceMutation, transactions, unassignNumberMutation, updateCampaignMutation, updatePricingMutation, updateReachMutation, users, voidCouponMutation]);

  return <AdminDataContext.Provider value={value}>{children}</AdminDataContext.Provider>;
}

export function useAdminData() {
  const context = useContext(AdminDataContext);
  if (!context) throw new Error("useAdminData must be used inside AdminDataProvider");
  return context;
}
