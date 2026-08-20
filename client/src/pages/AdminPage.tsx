/**
 * Quiet Infrastructure admin entry: a deliberately constrained, role-gated
 * handoff point for the designated administrator account.
 */
import DashboardLayout from "@/components/DashboardLayout";
import { useWorkspaceAuth } from "@/contexts/AuthContext";
import { ArrowUpRight, LockKeyhole, ShieldCheck, UsersRound } from "lucide-react";
import { useEffect } from "react";
import { Link, useLocation } from "wouter";

export default function AdminPage() {
  const { isAdmin, ready } = useWorkspaceAuth();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (ready && !isAdmin) setLocation("/dashboard");
  }, [isAdmin, ready, setLocation]);

  if (!ready || !isAdmin) return <div className="grid min-h-screen place-items-center bg-[#F5F8F8] font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#5A7380]">Checking role access…</div>;

  return <DashboardLayout title="Administrator console" eyebrow="Restricted access"><div className="rounded-2xl border border-[#BDEBDE] bg-[#E9FAF4] p-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#08765E]"><ShieldCheck className="h-4 w-4" />Verified administrator</div><h2 className="mt-3 font-display text-2xl font-extrabold tracking-[-0.05em] text-[#103448]">Admin access is active for this workspace.</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-[#41636D]">This entry is visible only to the designated administrator account. Operational administration modules can be added here in the next build step.</p></div><span className="inline-flex w-fit items-center gap-2 rounded-xl bg-white px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#08765E]"><LockKeyhole className="h-3.5 w-3.5" />Role protected</span></div></div><section className="mt-7 grid gap-5 lg:grid-cols-2"><article className="console-card rounded-2xl border border-[#DCE7E8] bg-white p-6"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#E5F8F2] text-[#079475]"><UsersRound className="h-5 w-5" /></span><h3 className="mt-5 font-display text-xl font-extrabold tracking-[-0.04em]">Workspace administration</h3><p className="mt-2 text-sm leading-6 text-[#6A7F88]">Administrator tools will manage workspace-level users, permissions, review queues, and account controls.</p><span className="mt-5 inline-block rounded-lg bg-[#F2F7F7] px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#71848C]">Not configured yet</span></article><article className="rounded-2xl bg-[#09283D] p-6 text-white"><p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#7CEACF]">Controlled next step</p><h3 className="mt-3 font-display text-2xl font-extrabold tracking-[-0.05em]">Keep the user workspace clear.</h3><p className="mt-2 text-sm leading-6 text-[#B8CBD4]">The user dashboard stays focused on the owner’s own balance, campaign requests, and activity. Administration remains in this separate, restricted area.</p><Link href="/dashboard" className="mt-7 inline-flex items-center gap-2 rounded-xl bg-[#2EE6B8] px-4 py-3 text-xs font-extrabold text-[#08283B]">Return to workspace <ArrowUpRight className="h-4 w-4" /></Link></article></section></DashboardLayout>;
}
