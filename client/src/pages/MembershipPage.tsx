import DashboardLayout from "@/components/DashboardLayout";
import { PartnerTierSetting, useAdminData } from "@/contexts/AdminDataContext";
import { BadgeCheck, Crown, ShieldCheck, Sparkles, WalletCards } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;
const order = { silver: 1, gold: 2, premium: 3 } as const;
const tone = { silver: "border-[#B8C6D0] bg-[#F4F7F8]", gold: "border-[#EDC76A] bg-[#FFFAE9]", premium: "border-[#CAB8F5] bg-[#F7F3FF]" } as const;

function rate(value: number | null, unit: string) {
  return value ? `${naira(value)} / ${unit}` : "Standard live pricing";
}

export default function MembershipPage() {
  const data = useAdminData();
  const programme = data.partnerProgramme;
  const membership = programme?.membership;
  const tiers = programme?.tiers ?? [];
  const currentRank = membership?.tier === "customer" || !membership ? 0 : order[membership.tier];

  async function upgrade(tier: PartnerTierSetting) {
    if (!window.confirm(`Upgrade to ${tier.label} for a one-time wallet payment of ${naira(tier.upgradeFee)}?`)) return;
    const result = await data.upgradePartnerMembership(tier.tier);
    result.ok ? toast.success(result.message) : toast.error(result.message);
  }

  return <DashboardLayout title="Partner membership" eyebrow="Membership and campaign pricing">
    <section className="rounded-2xl border border-[#CDE9E0] bg-[#E8F9F3] p-5 sm:p-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><p className="font-mono text-[10px] font-bold uppercase tracking-[.14em] text-[#0A8168]">Your membership</p><h2 className="mt-2 font-display text-2xl font-extrabold tracking-[-.05em] text-[#13394A]">{membership?.tier === "customer" || !membership ? "Customer account" : `${membership.tier[0].toUpperCase()}${membership.tier.slice(1)} Partner`}</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-[#4B6D73]">Upgrade once from your wallet. Any custom campaign price set by the administrator applies only to new campaigns after your membership is active.</p></div><Link href="/dashboard/wallet" className="inline-flex w-fit items-center gap-2 rounded-xl bg-[#09283D] px-4 py-3 text-xs font-extrabold text-white"><WalletCards className="h-4 w-4" />Fund wallet</Link></div>
      {membership?.status === "suspended" && <p className="mt-5 rounded-xl border border-[#F0D6C7] bg-[#FFF3EC] px-4 py-3 text-xs font-bold text-[#A95331]">Your Partner membership is suspended. Contact the administrator for assistance.</p>}
      {membership?.tags?.length ? <p className="mt-5 text-xs font-bold text-[#47666F]">Account tags: {membership.tags.join(" · ")}</p> : null}
    </section>
    <section className="mt-7"><div><p className="eyebrow">One-time upgrade options</p><h2 className="mt-1 font-display text-xl font-extrabold tracking-[-.04em] text-[#15384B]">Choose your Partner membership</h2><p className="mt-2 text-sm leading-6 text-[#6A8088]">Tier availability, one-time upgrade fees, and new-campaign prices are set centrally by the administrator.</p></div><div className="mt-5 grid gap-4 lg:grid-cols-3">{tiers.map((tier) => { const tierRank = order[tier.tier]; const isCurrent = membership?.tier === tier.tier; const canUpgrade = membership?.status === "active" && tier.active === "yes" && tierRank > currentRank; return <article key={tier.tier} className={`rounded-2xl border p-5 shadow-[0_10px_26px_rgba(9,38,58,.035)] ${tone[tier.tier]}`}><div className="flex items-start justify-between gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-white/80 text-[#15384B]"><Crown className="h-5 w-5" /></span>{isCurrent && <span className="rounded-md bg-[#0A8168] px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-[.1em] text-white">Current</span>}</div><h3 className="mt-5 font-display text-xl font-extrabold text-[#16394B]">{tier.label}</h3><p className="mt-2 font-display text-2xl font-extrabold tracking-[-.05em] text-[#09283D]">{naira(tier.upgradeFee)}</p><p className="mt-1 text-xs text-[#5E757D]">One-time wallet upgrade</p><div className="mt-5 space-y-2 rounded-xl bg-white/70 p-3 text-xs text-[#46636C]"><p><strong>SMS:</strong> {rate(tier.smsPricePerRecipient, "recipient")}</p><p><strong>Voice:</strong> {rate(tier.voicePricePerRecipient, "recipient")}</p><p><strong>Manual SMS:</strong> {rate(tier.manualSmsPricePerPage, "page")}</p></div>{tier.active !== "yes" ? <p className="mt-5 text-xs font-bold text-[#98733A]">Currently unavailable</p> : isCurrent ? <p className="mt-5 inline-flex items-center gap-2 text-xs font-bold text-[#0A8065]"><BadgeCheck className="h-4 w-4" />Active on this workspace</p> : tierRank <= currentRank ? <p className="mt-5 text-xs font-bold text-[#617983]">Higher membership already active</p> : <button type="button" disabled={!canUpgrade} onClick={() => void upgrade(tier)} className="mt-5 w-full rounded-xl bg-[#09283D] px-4 py-3 text-xs font-extrabold text-white transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-45">Upgrade from wallet</button>}</article>; })}</div></section>
    <section className="mt-7 rounded-2xl border border-[#DCE7E8] bg-white p-5"><div className="flex gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#E5F8F2] text-[#078E6F]"><ShieldCheck className="h-4 w-4" /></span><p className="text-sm leading-6 text-[#617780]"><strong className="text-[#17394B]">Price protection.</strong> Your wallet is debited only when an upgrade is successfully confirmed. Existing campaign records and charges never change; tier pricing affects eligible new campaign estimates only.</p></div></section>
  </DashboardLayout>;
}
