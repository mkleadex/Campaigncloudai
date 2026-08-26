/** Persistent campaign history with wallet and verified online-payment options. */
import DashboardLayout from "@/components/DashboardLayout";
import { useAdminData } from "@/contexts/AdminDataContext";
import { ArrowUpRight, CheckCircle2, CreditCard, FileAudio, Radar, WalletCards } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

export default function CampaignsPage() {
  const data = useAdminData();

  const startOnlineCampaignPayment = async (campaignId: number) => {
    const result = await data.createOnlineCampaignPayment(campaignId);
    if (!result.ok || !result.checkoutUrl) return toast.error(result.message);
    toast.success(result.message);
    window.location.assign(result.checkoutUrl);
  };

  return <DashboardLayout title="My campaigns" eyebrow="Campaign history">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="max-w-2xl text-sm leading-6 text-[#667A83]">Every campaign request stays unpaid until its wallet or secure online payment is confirmed. Confirmed online campaign payments enter the administrator review queue automatically.</p>
      <Link href="/dashboard/new-sms" className="inline-flex items-center gap-2 rounded-xl bg-[#09283D] px-4 py-3 text-xs font-extrabold text-white">New campaign <ArrowUpRight className="h-4 w-4" /></Link>
    </div>

    <section className="mt-6 rounded-2xl border border-[#DCE7E8] bg-white p-5 sm:p-6">
      <div className="flex items-center justify-between"><div><p className="eyebrow">Your requests</p><h2 className="mt-1 font-display text-xl font-extrabold tracking-[-0.04em] text-[#15384B]">Campaign status</h2></div><Link href="/dashboard/wallet" className="inline-flex items-center gap-2 text-xs font-extrabold text-[#087E64]"><WalletCards className="h-4 w-4" />Wallet {naira(data.wallet.balance)}</Link></div>
      <div className="mt-5 divide-y divide-[#E8EFF0]">
        {data.campaigns.length ? data.campaigns.map((campaign) => <article key={campaign.id} className="grid gap-4 py-5 first:pt-0 lg:grid-cols-[1fr_auto]">
          <div>
            <p className="font-mono text-xs font-bold text-[#17394B]">{campaign.reference}</p>
            <p className="mt-1 text-sm font-extrabold text-[#385562]">{campaign.type} · {campaign.lgaName}, {campaign.stateName}</p>
            <p className="mt-1 text-xs text-[#71858E]">{campaign.requestedQuantity.toLocaleString("en-NG")} requested · {naira(campaign.amount)} · {new Date(campaign.createdAt).toLocaleString()}</p>
            {campaign.audioUrl && <div className="mt-3 flex items-center gap-3 rounded-xl bg-[#F4F8F8] p-3"><FileAudio className="h-4 w-4 text-[#078E6F]" /><audio controls preload="metadata" className="h-8 flex-1" src={campaign.audioUrl}>Voice recording</audio><span className="font-mono text-[10px] text-[#728891]">{campaign.audioDurationSeconds}s</span></div>}
          </div>
          <div className="flex flex-col items-start gap-2 lg:items-end">
            <span className={`rounded-lg px-3 py-2 text-xs font-extrabold ${campaign.paymentStatus === "paid" ? "bg-[#E6F8F1] text-[#087A60]" : campaign.paymentStatus === "pending_online" ? "bg-[#EAF0FE] text-[#3B68C0]" : "bg-[#FFF4DF] text-[#A56B18]"}`}>{campaign.paymentStatus === "paid" ? "Paid · review pending" : campaign.paymentStatus === "pending_online" ? "Online payment pending" : "Unpaid"}</span>
            {campaign.paymentStatus === "unpaid" && <div className="flex flex-wrap gap-2 lg:justify-end">
              <button type="button" onClick={async () => { const result = await data.payCampaignFromWallet(campaign.id); result.ok ? toast.success(result.message) : toast.error(result.message); }} className="inline-flex items-center gap-2 rounded-xl bg-[#09283D] px-3.5 py-2.5 text-xs font-extrabold text-white"><WalletCards className="h-3.5 w-3.5" />Pay from wallet</button>
              <button type="button" disabled={!data.paymentLink} onClick={() => startOnlineCampaignPayment(campaign.id)} className="inline-flex items-center gap-2 rounded-xl border border-[#BEE9DE] bg-[#F1FCF7] px-3.5 py-2.5 text-xs font-extrabold text-[#087E64] disabled:cursor-not-allowed disabled:opacity-40"><CreditCard className="h-3.5 w-3.5" />Pay online</button>
            </div>}
          </div>
        </article>) : <div className="grid place-items-center rounded-xl border border-dashed border-[#D3E4E3] bg-[#F8FBFB] px-6 py-14 text-center"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#E5F8F2] text-[#079475]"><Radar className="h-5 w-5" /></span><h2 className="mt-4 font-display text-xl font-extrabold tracking-[-0.04em] text-[#143649]">No campaigns to show</h2><p className="mt-2 max-w-md text-sm leading-6 text-[#71848C]">Create an SMS or Voice campaign when you are ready. It will begin as unpaid and cannot move to review until a confirmed payment is recorded.</p><Link href="/dashboard/new-sms" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#0A263C] px-4 py-2.5 text-xs font-extrabold text-white">Create first campaign <ArrowUpRight className="h-3.5 w-3.5" /></Link></div>}
      </div>
    </section>

    <section className="mt-6 rounded-2xl bg-[#09283D] p-5 text-white"><div className="flex items-center gap-3"><CheckCircle2 className="h-5 w-5 text-[#7EF0D2]" /><div><p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#7CEACF]">Payment control</p><p className="mt-1 text-sm text-[#D7E6EA]">A campaign is never marked paid simply because it was submitted or a browser returns from checkout. Boldd must verify the matching amount and reference before the review state changes.</p></div></div></section>
  </DashboardLayout>;
}
