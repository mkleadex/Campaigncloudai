/** Shared server-backed workspace data used by both customer and admin screens. */
import { trpc } from "@/lib/trpc";
import { TRPCClientError } from "@trpc/client";
import { createContext, ReactNode, useContext, useMemo } from "react";
import { useWorkspaceAuth } from "./AuthContext";

export type ManagedLga = { id: number; stateId: number; name: string; estimatedReach: number };
export type ManagedState = { id: number; name: string; lgas: ManagedLga[] };
export type ManagedUser = { id: number; fullName: string; organization: string; email: string; phone: string; role: "admin" | "user"; createdAt: Date; lastSignedIn: Date };
export type ManagedCampaign = { id: number; reference: string; type: "SMS" | "Voice"; stateName: string; lgaName: string; requestedQuantity: number; amount: number; paymentStatus: "unpaid" | "pending_online" | "paid"; reviewStatus: "not_submitted" | "pending_review" | "approved" | "rejected"; deliveryStatus: "not_scheduled" | "scheduled" | "completed"; audioUrl: string | null; audioDurationSeconds: number | null; createdAt: Date; account?: { id: number; fullName: string; email: string } | null };
export type WalletTransaction = { id: number; amount: number; type: "online_payment" | "coupon_credit" | "campaign_debit" | "admin_adjustment"; status: "pending" | "confirmed" | "void"; reference: string; note: string | null; createdAt: Date };
export type WalletCoupon = { id: number; code: string; amount: number; status: "active" | "redeemed" | "void"; createdAt: Date };

type Result = { ok: boolean; message: string };
type AdminDataContextValue = {
  ready: boolean;
  loading: boolean;
  geography: ManagedState[];
  users: ManagedUser[];
  campaigns: ManagedCampaign[];
  wallet: { balance: number };
  transactions: WalletTransaction[];
  coupons: WalletCoupon[];
  paymentLink: string;
  refresh: () => Promise<void>;
  addState: (name: string) => Promise<Result>;
  deleteState: (stateId: number) => Promise<Result>;
  addLga: (stateId: number, name: string, estimatedReach: number) => Promise<Result>;
  updateReach: (lgaId: number, estimatedReach: number) => Promise<Result>;
  deleteLga: (lgaId: number) => Promise<Result>;
  setPaymentLink: (link: string) => Promise<Result>;
  createCoupon: (amount: number) => Promise<{ ok: boolean; message: string; code?: string }>;
  voidCoupon: (couponId: number) => Promise<Result>;
  deleteCampaign: (campaignId: number) => Promise<Result>;
  payCampaignFromWallet: (campaignId: number) => Promise<Result>;
  createOnlinePaymentIntent: (amount: number) => Promise<{ ok: boolean; message: string; checkoutUrl?: string }>;
  createOnlineCampaignPayment: (campaignId: number) => Promise<{ ok: boolean; message: string; checkoutUrl?: string }>;
  redeemCoupon: (code: string) => Promise<Result>;
};

const AdminDataContext = createContext<AdminDataContextValue | undefined>(undefined);
const failure = (error: unknown): Result => ({ ok: false, message: error instanceof TRPCClientError ? error.message : "The requested change could not be completed." });

export function AdminDataProvider({ children }: { children: ReactNode }) {
  const { isAdmin, workspace } = useWorkspaceAuth();
  const utils = trpc.useUtils();
  const overview = trpc.workspace.overview.useQuery(undefined, { retry: false, enabled: Boolean(workspace), refetchInterval: 10_000 });
  const admin = trpc.workspace.admin.dashboard.useQuery(undefined, { retry: false, enabled: Boolean(workspace && isAdmin), refetchInterval: 10_000 });
  const addStateMutation = trpc.workspace.admin.addState.useMutation();
  const deleteStateMutation = trpc.workspace.admin.deleteState.useMutation();
  const addLgaMutation = trpc.workspace.admin.addLga.useMutation();
  const updateReachMutation = trpc.workspace.admin.updateReach.useMutation();
  const deleteLgaMutation = trpc.workspace.admin.deleteLga.useMutation();
  const paymentLinkMutation = trpc.workspace.admin.setPaymentLink.useMutation();
  const createCouponMutation = trpc.workspace.admin.createCoupon.useMutation();
  const voidCouponMutation = trpc.workspace.admin.voidCoupon.useMutation();
  const deleteCampaignMutation = trpc.workspace.admin.deleteCampaign.useMutation();
  const payCampaignMutation = trpc.workspace.payCampaignFromWallet.useMutation();
  const paymentIntentMutation = trpc.workspace.createOnlinePaymentIntent.useMutation();
  const redeemCouponMutation = trpc.workspace.redeemCoupon.useMutation();

  const refresh = async () => {
    await Promise.all([utils.workspace.overview.invalidate(), utils.workspace.admin.dashboard.invalidate()]);
  };
  const geography = (overview.data?.geography ?? admin.data?.geography ?? []) as ManagedState[];
  const users = (admin.data?.users ?? []) as ManagedUser[];
  const campaigns = ((isAdmin ? admin.data?.campaigns : overview.data?.campaigns) ?? []) as ManagedCampaign[];
  const transactions = (overview.data?.transactions ?? []) as WalletTransaction[];
  const coupons = (admin.data?.coupons ?? []) as WalletCoupon[];
  const paymentLink = isAdmin ? (admin.data?.paymentLink ?? overview.data?.paymentLink ?? "") : (overview.data?.paymentLink ?? "");

  const value = useMemo<AdminDataContextValue>(() => ({
    ready: !overview.isLoading,
    loading: overview.isLoading || (isAdmin && admin.isLoading),
    geography,
    users,
    campaigns,
    wallet: overview.data?.wallet ?? { balance: 0 },
    transactions,
    coupons,
    paymentLink,
    refresh,
    addState: async (name) => { try { await addStateMutation.mutateAsync({ name }); await refresh(); return { ok: true, message: "State added for all users." }; } catch (error) { return failure(error); } },
    deleteState: async (stateId) => { try { await deleteStateMutation.mutateAsync({ stateId }); await refresh(); return { ok: true, message: "State and local governments removed for all users." }; } catch (error) { return failure(error); } },
    addLga: async (stateId, name, estimatedReach) => { try { await addLgaMutation.mutateAsync({ stateId, name, estimatedReach }); await refresh(); return { ok: true, message: "Local government and reach estimate added for all users." }; } catch (error) { return failure(error); } },
    updateReach: async (lgaId, estimatedReach) => { try { await updateReachMutation.mutateAsync({ lgaId, estimatedReach }); await refresh(); return { ok: true, message: "Aggregate reach updated for all users." }; } catch (error) { return failure(error); } },
    deleteLga: async (lgaId) => { try { await deleteLgaMutation.mutateAsync({ lgaId }); await refresh(); return { ok: true, message: "Local government removed for all users." }; } catch (error) { return failure(error); } },
    setPaymentLink: async (link) => { try { await paymentLinkMutation.mutateAsync({ paymentLink: link }); await refresh(); return { ok: true, message: "Payment link is now available in all user wallets." }; } catch (error) { return failure(error); } },
    createCoupon: async (amount) => { try { const coupon = await createCouponMutation.mutateAsync({ amount }); await refresh(); return { ok: true, code: coupon.code, message: "Coupon created. Give this code to the intended user." }; } catch (error) { return failure(error); } },
    voidCoupon: async (couponId) => { try { await voidCouponMutation.mutateAsync({ couponId }); await refresh(); return { ok: true, message: "Coupon voided." }; } catch (error) { return failure(error); } },
    deleteCampaign: async (campaignId) => { try { await deleteCampaignMutation.mutateAsync({ campaignId }); await refresh(); return { ok: true, message: "Campaign removed from the shared record." }; } catch (error) { return failure(error); } },
    payCampaignFromWallet: async (campaignId) => { try { await payCampaignMutation.mutateAsync({ campaignId }); await refresh(); return { ok: true, message: "Wallet payment recorded. The campaign is now pending administrative review." }; } catch (error) { return failure(error); } },
    createOnlinePaymentIntent: async (amount) => { try { const intent = await paymentIntentMutation.mutateAsync({ amount }); await refresh(); return { ok: true, checkoutUrl: intent.checkoutUrl, message: `Secure Boldd checkout ${intent.reference} is ready. Your wallet updates after provider verification.` }; } catch (error) { return failure(error); } },
    createOnlineCampaignPayment: async (campaignId) => { try { const intent = await paymentIntentMutation.mutateAsync({ campaignId }); await refresh(); return { ok: true, checkoutUrl: intent.checkoutUrl, message: `Secure Boldd checkout ${intent.reference} is ready. The campaign moves to review only after payment verification.` }; } catch (error) { return failure(error); } },
    redeemCoupon: async (code) => { try { const result = await redeemCouponMutation.mutateAsync({ code }); await refresh(); return { ok: true, message: `₦${result.amount.toLocaleString("en-NG")} was added to your wallet.` }; } catch (error) { return failure(error); } },
  }), [addLgaMutation, addStateMutation, admin.isLoading, campaigns, coupons, createCouponMutation, deleteCampaignMutation, deleteLgaMutation, deleteStateMutation, geography, isAdmin, overview.data?.wallet, overview.isLoading, payCampaignMutation, paymentIntentMutation, paymentLink, paymentLinkMutation, redeemCouponMutation, refresh, transactions, updateReachMutation, users, voidCouponMutation]);

  return <AdminDataContext.Provider value={value}>{children}</AdminDataContext.Provider>;
}

export function useAdminData() {
  const context = useContext(AdminDataContext);
  if (!context) throw new Error("useAdminData must be used inside AdminDataProvider");
  return context;
}
