import DashboardLayout from "@/components/DashboardLayout";
import { useAdminData } from "@/contexts/AdminDataContext";
import { AlertCircle, CheckCircle2, ClipboardList, Info, Loader2, Send, ShieldCheck, WalletCards } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

const formatNaira = (value: number) => `₦${value.toLocaleString("en-NG")}`;

function previewRecipientCount(value: string) {
  const recipients = new Set<string>();
  value.split(/[\s,;\n\r]+/).forEach((item) => {
    const cleaned = item.replace(/[()\-+]/g, "").trim();
    if (!cleaned) return;
    recipients.add(/^0\d{10}$/.test(cleaned) ? `234${cleaned.slice(1)}` : cleaned);
  });
  return recipients.size;
}

function messagePages(value: string) { return Math.max(1, Math.ceil(value.trim().length / 160)); }

const statusClass: Record<string, string> = {
  submitted: "bg-[#E4F9F1] text-[#08765E]",
  completed: "bg-[#E4F9F1] text-[#08765E]",
  partial: "bg-[#FFF4D8] text-[#936411]",
  failed: "bg-[#FFF0EE] text-[#B44532]",
  processing: "bg-[#EAF2FF] text-[#315E9E]",
};

export default function ManualSmsPage() {
  const data = useAdminData();
  const [recipients, setRecipients] = useState("");
  const [senderId, setSenderId] = useState("");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const recipientCount = useMemo(() => previewRecipientCount(recipients), [recipients]);
  const pricing = data.manualSmsPricing;
  const pages = messagePages(message);
  const active = pricing?.status === "active" && pricing.pricePerPage > 0;
  const estimate = recipientCount * pages * (pricing?.pricePerPage ?? 0);

  async function submit() {
    if (!active) return toast.error("Manual SMS is not available until an administrator activates its price.");
    if (!consent) return toast.error("Confirm recipient consent before continuing.");
    setSubmitting(true);
    const result = await data.submitManualSms(recipients, senderId, message, consent);
    setSubmitting(false);
    if (!result.ok) return toast.error(result.message);
    toast.success(result.message);
    setRecipients(""); setSenderId(""); setMessage(""); setConsent(false);
  }

  return <DashboardLayout title="Manual SMS campaign" eyebrow="Direct recipient delivery">
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="rounded-3xl border border-[#DCE7E9] bg-white p-5 shadow-[0_14px_40px_rgba(18,57,73,0.06)] sm:p-7">
        <div className="flex flex-col justify-between gap-4 border-b border-[#E8EFF1] pb-6 sm:flex-row sm:items-start">
          <div><div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-[#DCF8EF] text-[#078E6F]"><Send className="h-5 w-5" /></div><h2 className="font-display text-2xl font-extrabold tracking-[-0.04em] text-[#0A263C]">Send to your own recipient list</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-[#667A84]">This service is separate from CampaignCloud’s aggregate automated campaigns. Enter numbers only for people who have agreed to receive this message.</p></div>
          {active ? <div className="rounded-2xl bg-[#EAF9F3] px-4 py-3 text-right"><p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#3D786A]">Active rate</p><p className="mt-1 font-display text-xl font-extrabold text-[#08765E]">{formatNaira(pricing.pricePerPage)} <span className="text-xs font-bold">/ 160-char page</span></p></div> : <div className="rounded-2xl bg-[#FFF7E6] px-4 py-3 text-sm font-bold text-[#9B6813]">Awaiting administrator pricing</div>}
        </div>

        <div className="mt-6 grid gap-5">
          <label className="grid gap-2"><span className="text-sm font-bold text-[#1D4152]">Recipient phone numbers</span><textarea value={recipients} onChange={(event) => setRecipients(event.target.value)} placeholder={"One number per line, or comma-separated\n2348030000000\n2348012345678"} className="min-h-44 rounded-2xl border border-[#CFE0E4] bg-[#FBFDFD] px-4 py-3 font-mono text-sm leading-6 text-[#183A4B] outline-none transition focus:border-[#0C9574] focus:ring-4 focus:ring-[#D9F7ED]" /><span className="text-xs leading-5 text-[#70838C]">Use international format without a plus sign, such as <strong>2348030000000</strong>. Nigerian local numbers beginning with 0 are converted automatically. Duplicate numbers count once.</span></label>
          <div className="grid gap-5 sm:grid-cols-2"><label className="grid gap-2"><span className="text-sm font-bold text-[#1D4152]">Sender ID</span><input value={senderId} onChange={(event) => setSenderId(event.target.value)} placeholder="Your sender name" maxLength={16} className="h-12 rounded-xl border border-[#CFE0E4] bg-[#FBFDFD] px-4 text-sm font-semibold text-[#183A4B] outline-none focus:border-[#0C9574] focus:ring-4 focus:ring-[#D9F7ED]" /><span className="text-xs text-[#70838C]">Up to 11 alphanumeric characters, or 16 numeric characters.</span></label><div className="rounded-2xl border border-[#E3ECEE] bg-[#F8FBFB] p-4"><p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#78909A]">Recipient count</p><p className="mt-1 font-display text-3xl font-extrabold text-[#0A263C]">{recipientCount.toLocaleString("en-NG")}</p><p className="mt-1 text-xs text-[#6C7F88]">Maximum 5,000 per campaign; sent in secure provider batches of 500.</p></div></div>
          <label className="grid gap-2"><span className="flex items-center justify-between text-sm font-bold text-[#1D4152]">Message <span className="font-mono text-xs text-[#6D818A]">{message.length}/905 · {pages} page{pages === 1 ? "" : "s"}</span></span><textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={905} placeholder="Write the SMS message your recipients agreed to receive…" className="min-h-36 rounded-2xl border border-[#CFE0E4] bg-[#FBFDFD] px-4 py-3 text-sm leading-6 text-[#183A4B] outline-none transition focus:border-[#0C9574] focus:ring-4 focus:ring-[#D9F7ED]" /></label>
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#D5E9E4] bg-[#F3FBF8] p-4"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5 h-4 w-4 accent-[#078E6F]" /><span className="text-sm leading-6 text-[#315867]"><strong className="text-[#0A5E4B]">Recipient consent confirmed.</strong> I confirm that these recipients provided their phone numbers for this message and that I have the right to contact them. I understand CampaignCloud does not retain the raw list after submission.</span></label>
          <div className="flex flex-col gap-4 rounded-2xl bg-[#09293D] p-5 text-white sm:flex-row sm:items-center sm:justify-between"><div><p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#72D6C0]">Wallet estimate</p><p className="mt-1 font-display text-2xl font-extrabold">{formatNaira(estimate)}</p><p className="mt-1 text-xs leading-5 text-[#B8CBD0]">{recipientCount.toLocaleString("en-NG")} recipient{recipientCount === 1 ? "" : "s"} × {pages} page{pages === 1 ? "" : "s"}. Your wallet is charged only for provider-accepted recipients; unaccepted recipients are automatically refunded.</p></div><button type="button" onClick={submit} disabled={submitting || !active || !recipientCount || !senderId.trim() || !message.trim() || !consent} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#2EE6B8] px-5 text-sm font-extrabold text-[#073044] transition hover:bg-[#5AF0CC] disabled:cursor-not-allowed disabled:opacity-50">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{submitting ? "Submitting…" : "Send Manual SMS"}</button></div>
        </div>
      </section>

      <aside className="space-y-5"><div className="rounded-3xl border border-[#DCE7E9] bg-white p-5"><div className="flex items-center gap-2 text-[#0A263C]"><ShieldCheck className="h-5 w-5 text-[#078E6F]" /><h3 className="font-display text-lg font-extrabold">Privacy boundary</h3></div><p className="mt-3 text-sm leading-6 text-[#667A84]">Raw recipient lists are used only to submit your provider batch. Campaign history keeps counts, spend, status, and masked delivery details—not your original list.</p></div><div className="rounded-3xl border border-[#DCE7E9] bg-white p-5"><div className="flex items-center gap-2 text-[#0A263C]"><WalletCards className="h-5 w-5 text-[#0A8D70]" /><h3 className="font-display text-lg font-extrabold">Available wallet</h3></div><p className="mt-3 font-display text-3xl font-extrabold text-[#0A263C]">{formatNaira(data.wallet.balance)}</p><p className="mt-1 text-xs leading-5 text-[#6C7F88]">Fund your wallet before submitting a Manual SMS campaign.</p></div><div className="rounded-3xl border border-[#E7DDBB] bg-[#FFF9EC] p-5"><div className="flex items-start gap-3"><Info className="mt-0.5 h-5 w-5 shrink-0 text-[#A86B13]" /><p className="text-sm leading-6 text-[#7F591A]">Provider delivery reports appear as they arrive. A submitted SMS is not the same as a confirmed delivered SMS.</p></div></div></aside>
    </div>

    <section className="mt-7 rounded-3xl border border-[#DCE7E9] bg-white p-5 sm:p-7"><div className="flex items-center gap-3"><ClipboardList className="h-5 w-5 text-[#0A8D70]" /><div><h2 className="font-display text-xl font-extrabold text-[#0A263C]">Manual SMS history</h2><p className="mt-1 text-sm text-[#71838C]">Recipient details remain private; this view shows your campaign outcome only.</p></div></div>{data.manualSmsCampaigns.length ? <div className="mt-5 divide-y divide-[#E8EFF1]">{data.manualSmsCampaigns.map((campaign) => <div key={campaign.id} className="grid gap-3 py-4 sm:grid-cols-[1.2fr_repeat(3,minmax(0,1fr))_auto] sm:items-center"><div><p className="font-bold text-[#17394A]">{campaign.senderId} <span className="ml-2 font-mono text-xs text-[#74909A]">MSMS-{campaign.id}</span></p><p className="mt-1 text-xs text-[#73858D]">{new Date(campaign.createdAt).toLocaleString()} · {campaign.recipientCount.toLocaleString("en-NG")} recipients</p></div><div><p className="text-xs text-[#71838C]">Accepted</p><p className="font-bold text-[#153C4D]">{campaign.acceptedCount.toLocaleString("en-NG")}</p></div><div><p className="text-xs text-[#71838C]">Delivered reports</p><p className="font-bold text-[#153C4D]">{campaign.deliveredCount.toLocaleString("en-NG")} / {campaign.reportCount.toLocaleString("en-NG")}</p></div><div><p className="text-xs text-[#71838C]">Charged</p><p className="font-bold text-[#153C4D]">{formatNaira(campaign.amount)}</p></div><div className="sm:text-right"><span className={`inline-flex rounded-full px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] ${statusClass[campaign.status] ?? "bg-slate-100 text-slate-600"}`}>{campaign.status}</span>{campaign.statusDetail && <p className="mt-1 max-w-52 text-xs leading-4 text-[#A14B3A]">{campaign.statusDetail}</p>}</div></div>)}</div> : <div className="mt-6 rounded-2xl border border-dashed border-[#D5E3E6] bg-[#FBFDFD] px-5 py-8 text-center"><AlertCircle className="mx-auto h-6 w-6 text-[#88A1AA]" /><p className="mt-3 font-bold text-[#335364]">No Manual SMS campaigns yet</p><p className="mt-1 text-sm text-[#7C9098]">Your direct-recipient campaign outcome will appear here after provider submission.</p></div>}</section>
  </DashboardLayout>;
}
