/** Authenticated account profile and security destinations. */
import DashboardLayout from "@/components/DashboardLayout";
import { useWorkspaceAuth } from "@/contexts/AuthContext";
import { useAdminData } from "@/contexts/AdminDataContext";
import { Building2, CheckCircle2, LockKeyhole, Mail, Phone, ShieldCheck, UserRound } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

export default function AccountPage() {
  const [location] = useLocation();
  const { workspace } = useWorkspaceAuth();
  const { profile, updateProfile } = useAdminData();
  const [organization, setOrganization] = useState(profile?.organization ?? workspace?.organization ?? "");
  const [saving, setSaving] = useState(false);
  const security = location.includes("security");
  const account = profile ?? workspace;

  useEffect(() => {
    setOrganization(profile?.organization === "Individual workspace" ? "" : profile?.organization ?? workspace?.organization ?? "");
  }, [profile?.organization, workspace?.organization]);

  if (!account) return null;

  if (security) {
    return <DashboardLayout title="Security" eyebrow="Account protection"><section className="max-w-3xl rounded-2xl border border-[#DCE7E8] bg-white p-6"><span className="grid h-12 w-12 place-items-center rounded-xl bg-[#E5F8F2] text-[#078E6F]"><LockKeyhole className="h-6 w-6" /></span><h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.05em] text-[#15384B]">Server-backed account access</h2><p className="mt-3 text-sm leading-6 text-[#637A84]">Your account uses a server-stored password hash and protected browser session. Signing out revokes the active session; your account remains available when you sign in from another browser.</p><div className="mt-6 rounded-xl bg-[#F4F8F8] p-4 text-sm leading-6 text-[#516B76]"><ShieldCheck className="mr-2 inline h-4 w-4 text-[#078E6F]" />Use a unique, strong password and sign out when using a shared device.</div></section></DashboardLayout>;
  }

  async function saveOrganisation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    const result = await updateProfile(organization.trim());
    setSaving(false);
    if (result.ok) toast.success(result.message);
    else toast.error(result.message);
  }

  const organisationLabel = profile?.organization ?? account.organization;
  return <DashboardLayout title="Profile" eyebrow="Workspace account"><section className="max-w-3xl rounded-2xl border border-[#DCE7E8] bg-white p-6"><span className="grid h-12 w-12 place-items-center rounded-xl bg-[#EAF0FE] text-[#3B68C0]"><UserRound className="h-6 w-6" /></span><h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.05em] text-[#15384B]">{account.fullName}</h2><p className="mt-1 text-sm text-[#6E838B]">{organisationLabel}</p><div className="mt-7 grid gap-4 sm:grid-cols-2"><div className="rounded-xl bg-[#F4F8F8] p-4"><Mail className="h-4 w-4 text-[#078E6F]" /><p className="mt-3 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#7A9099]">Email</p><p className="mt-1 text-sm font-bold text-[#17394B]">{account.email}</p></div><div className="rounded-xl bg-[#F4F8F8] p-4"><Phone className="h-4 w-4 text-[#078E6F]" /><p className="mt-3 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#7A9099]">Phone</p><p className="mt-1 text-sm font-bold text-[#17394B]">{account.phone}</p></div></div><form onSubmit={saveOrganisation} className="mt-7 rounded-2xl border border-[#DCE7E8] bg-[#FAFCFC] p-5"><div className="flex gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#E5F8F2] text-[#078E6F]"><Building2 className="h-4 w-4" /></span><div><h3 className="font-display text-base font-extrabold text-[#15384B]">Organisation details</h3><p className="mt-1 text-xs leading-5 text-[#667D86]">Optional. Add or update this whenever it is useful for your workspace. Leave it blank if you are registering as an individual.</p></div></div><label className="mt-5 block"><span className="text-xs font-extrabold text-[#38515D]">Organisation name</span><input value={organization} maxLength={200} onChange={(event) => setOrganization(event.target.value)} placeholder="Optional organisation or company name" className="mt-2 w-full rounded-xl border border-[#D9E6E7] bg-white px-3.5 py-3 text-sm text-[#133145] outline-none transition-colors placeholder:text-[#A2B1B6] focus:border-[#2ABF9F] focus:ring-4 focus:ring-[#2EE6B8]/15" /></label><div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="inline-flex items-center gap-2 text-xs text-[#607880]"><CheckCircle2 className="h-4 w-4 text-[#0A9B78]" />Saved privately to your workspace profile.</p><button disabled={saving} type="submit" className="rounded-xl bg-[#0A263C] px-4 py-2.5 text-sm font-extrabold text-white transition-transform hover:-translate-y-0.5 active:scale-[0.97] disabled:cursor-wait disabled:opacity-60">{saving ? "Saving…" : "Save organisation"}</button></div></form></section></DashboardLayout>;
}
