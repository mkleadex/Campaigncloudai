/** Wallet funding and transaction history backed by the shared workspace ledger. */
import DashboardLayout from "@/components/DashboardLayout";
import { useAdminData } from "@/contexts/AdminDataContext";
import { ArrowUpRight, CheckCircle2, CircleAlert, CreditCard, Loader2, Ticket, WalletCards } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

export default function WalletPage() {
  const data = useAdminData();
  const paymentReturnState = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("payment");
  const [onlineAmount, setOnlineAmount] = useState(0);
  const [coupon, setCoupon] = useState("");
  const [checkoutState, setCheckoutState] = useState<"idle" | "creating" | "error">("idle");
  const [checkoutMessage, setCheckoutMessage] = useState("");

  const fundOnline = async (event: FormEvent) => {
    event.preventDefault();
    setCheckoutState("creating");
    setCheckoutMessage("Creating your secure Boldd checkout…");
    const result = await data.createOnlinePaymentIntent(onlineAmount);
    if (!result.ok || !result.checkoutUrl) {
      setCheckoutState("error");
      setCheckoutMessage(result.message);
      return toast.error(result.message);
    }
    toast.success(result.message);
    setCheckoutMessage("Opening secure payment…");
    window.location.assign(result.checkoutUrl);
  };

  const redeem = async (event: FormEvent) => {
    event.preventDefault();
    const result = await data.redeemCoupon(coupon);
    result.ok ? toast.success(result.message) : toast.error(result.message);
    if (result.ok) setCoupon("");
  };

  return <DashboardLayout title="Wallet" eyebrow="Funding and balance">
    {paymentReturnState === "return" && <div className="mb-6 flex gap-3 rounded-2xl border border-[#BDEBDE] bg-[#E9FAF4] p-4 text-sm leading-6 text-[#296659]"><CheckCircle2 className="h-5 w-5 shrink-0 text-[#078E6F]" /><p><strong>Payment return received.</strong> Boldd is verifying your payment securely. Your balance updates only after verification succeeds; this page refreshes automatically.</p></div>}
    {(paymentReturnState === "cancel" || paymentReturnState === "cancelled") && <div className="mb-6 flex gap-3 rounded-2xl border border-[#F1D9AD] bg-[#FFF8E9] p-4 text-sm leading-6 text-[#8A5B14]"><CircleAlert className="h-5 w-5 shrink-0 text-[#B77919]" /><p><strong>Checkout cancelled.</strong> No funds were added to your wallet. You may begin a new secure checkout whenever you are ready.</p></div>}
    <div className="grid gap-6 xl:grid-cols-[.85fr_1.15fr]">
      <section className="rounded-2xl bg-[#09283D] p-6 text-white"><span className="grid h-11 w-11 place-items-center rounded-xl bg-[#2EE6B8]/15 text-[#7FF0D2]"><WalletCards className="h-5 w-5" /></span><p className="mt-7 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#7CEACF]">Available balance</p><p className="mt-2 font-display text-4xl font-extrabold tracking-[-0.07em]">{naira(data.wallet.balance)}</p><p className="mt-3 text-sm leading-6 text-[#B8CBD4]">Start a secure Boldd checkout or redeem an administrator-issued coupon. Wallet funds are added only after Boldd verifies the completed payment.</p></section>
      <section className="grid gap-5 sm:grid-cols-2">
        <form onSubmit={fundOnline} className="rounded-2xl border border-[#DCE7E8] bg-white p-5"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#EAF0FE] text-[#3B68C0]"><CreditCard className="h-5 w-5" /></span><h2 className="mt-5 font-display text-xl font-extrabold tracking-[-0.04em] text-[#15384B]">Fund online</h2><p className="mt-2 text-xs leading-5 text-[#70848D]">A unique secure checkout is created for this amount. Your wallet changes only after Boldd’s server verification succeeds.</p><input required min="1" disabled={checkoutState === "creating"} type="number" value={onlineAmount || ""} onChange={(event) => setOnlineAmount(Number(event.target.value))} placeholder="Amount in naira" className="mt-5 w-full rounded-xl border border-[#D8E5E6] px-3 py-3 text-sm outline-none focus:border-[#2ABF9F] disabled:bg-[#F4F7F7]" /><button disabled={!data.paymentLink || checkoutState === "creating"} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#09283D] px-4 py-3 text-xs font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-40">{checkoutState === "creating" ? <><Loader2 className="h-4 w-4 animate-spin" />Preparing secure checkout…</> : <>Continue to secure payment <ArrowUpRight className="h-4 w-4" /></>}</button>{checkoutState !== "idle" && <p className={`mt-3 flex items-start gap-2 text-xs leading-5 ${checkoutState === "error" ? "text-[#B85631]" : "text-[#247364]"}`}>{checkoutState === "error" ? <CircleAlert className="h-4 w-4 shrink-0" /> : <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}{checkoutMessage}</p>}{!data.paymentLink && <p className="mt-3 text-xs text-[#A56B18]">Online payment has not been configured by the administrator yet.</p>}</form>
        <form onSubmit={redeem} className="rounded-2xl border border-[#DCE7E8] bg-white p-5"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#E5F8F2] text-[#078E6F]"><Ticket className="h-5 w-5" /></span><h2 className="mt-5 font-display text-xl font-extrabold tracking-[-0.04em] text-[#15384B]">Redeem coupon</h2><p className="mt-2 text-xs leading-5 text-[#70848D]">Enter a one-time wallet coupon supplied by your administrator. A valid code credits your balance immediately.</p><input required value={coupon} onChange={(event) => setCoupon(event.target.value.toUpperCase())} placeholder="CC-XXXXXXXXXX" className="mt-5 w-full rounded-xl border border-[#D8E5E6] px-3 py-3 font-mono text-sm font-bold uppercase outline-none focus:border-[#2ABF9F]" /><button className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#BEE9DE] bg-[#F1FCF7] px-4 py-3 text-xs font-extrabold text-[#087E64]">Apply coupon</button></form>
      </section>
    </div>
    <section className="mt-7 rounded-2xl border border-[#DCE7E8] bg-white p-5 sm:p-6"><p className="eyebrow">Wallet record</p><h2 className="mt-1 font-display text-xl font-extrabold tracking-[-0.04em] text-[#15384B]">Transactions</h2><div className="mt-5 divide-y divide-[#E8EFF0]">{data.transactions.length ? data.transactions.map((transaction) => <div key={transaction.id} className="flex flex-col gap-2 py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-mono text-xs font-bold text-[#17394B]">{transaction.reference}</p><p className="mt-1 text-xs text-[#71858E]">{transaction.note ?? transaction.type.replace("_", " ")} · {new Date(transaction.createdAt).toLocaleString()}</p></div><div className="text-right"><p className={`font-mono text-sm font-extrabold ${transaction.amount >= 0 ? "text-[#078E6F]" : "text-[#A85A34]"}`}>{transaction.amount >= 0 ? "+" : ""}{naira(transaction.amount)}</p><p className="mt-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#78909A]">{transaction.status}</p></div></div>) : <p className="py-10 text-sm text-[#71858E]">No wallet transactions yet.</p>}</div></section>
  </DashboardLayout>;
}
