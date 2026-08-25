/** Simple authenticated account profile and security destinations. */
import DashboardLayout from "@/components/DashboardLayout";
import { useWorkspaceAuth } from "@/contexts/AuthContext";
import { LockKeyhole, Mail, Phone, ShieldCheck, UserRound } from "lucide-react";
import { useLocation } from "wouter";

export default function AccountPage() {
  const [location] = useLocation();
  const { workspace } = useWorkspaceAuth();
  const security = location.includes("security");
  if (!workspace) return null;
  if (security) return <DashboardLayout title="Security" eyebrow="Account protection"><section className="max-w-3xl rounded-2xl border border-[#DCE7E8] bg-white p-6"><span className="grid h-12 w-12 place-items-center rounded-xl bg-[#E5F8F2] text-[#078E6F]"><LockKeyhole className="h-6 w-6" /></span><h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.05em] text-[#15384B]">Server-backed account access</h2><p className="mt-3 text-sm leading-6 text-[#637A84]">Your account uses a server-stored password hash and protected browser session. Signing out revokes the active session; your account remains available when you sign in from another browser.</p><div className="mt-6 rounded-xl bg-[#F4F8F8] p-4 text-sm leading-6 text-[#516B76]"><ShieldCheck className="mr-2 inline h-4 w-4 text-[#078E6F]" />Password recovery can be added next so users can securely reset access by email.</div></section></DashboardLayout>;
  return <DashboardLayout title="Profile" eyebrow="Workspace account"><section className="max-w-3xl rounded-2xl border border-[#DCE7E8] bg-white p-6"><span className="grid h-12 w-12 place-items-center rounded-xl bg-[#EAF0FE] text-[#3B68C0]"><UserRound className="h-6 w-6" /></span><h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.05em] text-[#15384B]">{workspace.fullName}</h2><p className="mt-1 text-sm text-[#6E838B]">{workspace.organization}</p><div className="mt-7 grid gap-4 sm:grid-cols-2"><div className="rounded-xl bg-[#F4F8F8] p-4"><Mail className="h-4 w-4 text-[#078E6F]" /><p className="mt-3 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#7A9099]">Email</p><p className="mt-1 text-sm font-bold text-[#17394B]">{workspace.email}</p></div><div className="rounded-xl bg-[#F4F8F8] p-4"><Phone className="h-4 w-4 text-[#078E6F]" /><p className="mt-3 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#7A9099]">Phone</p><p className="mt-1 text-sm font-bold text-[#17394B]">{workspace.phone}</p></div></div></section></DashboardLayout>;
}
