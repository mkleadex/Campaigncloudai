/**
 * Quiet Infrastructure workspace shell: a disciplined, responsive navigation rail
 * for planning communication campaigns with aggregate-only audience data.
 */
import Brand from "@/components/Brand";
import { useAdminData } from "@/contexts/AdminDataContext";
import { useWorkspaceAuth } from "@/contexts/AuthContext";
import {
  Bell,
  CircleHelp,
  CreditCard,
  Crown,
  Gauge,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Send,
  Plus,
  ShieldCheck,
  UserRound,
  Volume2,
  WalletCards,
  X,
} from "lucide-react";
import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation } from "wouter";

const navigation = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { label: "New SMS campaign", href: "/dashboard/new-sms", icon: MessageSquareText },
  { label: "Manual SMS campaign", href: "/dashboard/manual-sms", icon: Send },
  { label: "Manual SMS history", href: "/dashboard/manual-sms-history", icon: FileText },
  { label: "How to use CampaignCloud AI", href: "/dashboard/how-to", icon: CircleHelp },
  { label: "Partner membership", href: "/dashboard/membership", icon: Crown },
  { label: "New Voice campaign", href: "/dashboard/new-voice", icon: Volume2 },
  { label: "My campaigns", href: "/dashboard/campaigns", icon: FileText },
  { label: "Wallet", href: "/dashboard/wallet", icon: WalletCards },
  { label: "Transactions", href: "/dashboard/transactions", icon: CreditCard },
];

const secondary = [
  { label: "Notifications", icon: Bell, href: "/dashboard/notifications" },
  { label: "Profile", icon: UserRound, href: "/dashboard/profile" },
  { label: "Security", icon: ShieldCheck, href: "/dashboard/security" },
  { label: "Contact us", icon: CircleHelp, href: "/dashboard/contact" },
];

type Props = { children: ReactNode; title: string; eyebrow?: string; action?: ReactNode };

function NavItem({ item, active, onClick }: { item: (typeof navigation)[number] | (typeof secondary)[number]; active?: boolean; onClick?: () => void }) {
  const Icon = item.icon;
  const itemClass = `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
    active ? "bg-[#E5FFF7] text-[#0A8D70]" : "text-[#5D6D79] hover:bg-[#F1F6F7] hover:text-[#0A263C]"
  }`;
  if ("href" in item && item.href) {
    return <Link href={item.href} className={itemClass} onClick={onClick}><Icon className="h-[18px] w-[18px]" />{item.label}</Link>;
  }
  return <button type="button" className={`${itemClass} w-full text-left`} onClick={onClick}><Icon className="h-[18px] w-[18px]" />{item.label}</button>;
}

export default function DashboardLayout({ children, title, eyebrow = "Workspace", action }: Props) {
  const [location, setLocation] = useLocation();
  const { workspace, ready, signOut, isAdmin } = useWorkspaceAuth();
  const { unreadNotifications } = useAdminData();
  const [open, setOpen] = useState(false);
  const isActive = (href?: string) => Boolean(href && (location === href || (href !== "/dashboard" && location.startsWith(href))));
  const initials = workspace?.fullName.split(" ").filter(Boolean).slice(0, 2).map((name) => name[0]).join("").toUpperCase() || "CC";

  useEffect(() => {
    if (ready && !workspace) setLocation("/login");
  }, [ready, setLocation, workspace]);

  async function handleSignOut() {
    await signOut();
    setLocation("/login");
  }

  if (!ready || !workspace) return <div className="grid min-h-screen place-items-center bg-[#F5F8F8] font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#5A7380]">Preparing secure workspace…</div>;

  return (
    <div className="min-h-screen bg-[#F5F8F8] text-[#102D40] lg:grid lg:grid-cols-[252px_minmax(0,1fr)]">
      <aside className="console-rail sticky top-0 hidden h-screen flex-col border-r border-[#E1EAEC] bg-white px-4 py-5 lg:flex">
        <Brand />
        <div className="mt-7 flex items-center gap-2 px-3 font-mono text-[9px] font-bold uppercase tracking-[0.13em] text-[#91A5AD]"><span className="h-1.5 w-1.5 rounded-full bg-[#0A9372]" />CC / CONTROL</div>
        <div className="mt-9">
          <p className="px-3 font-mono text-[10px] font-bold uppercase tracking-[0.15em] text-[#91A2AA]">Campaign desk</p>
          <nav className="mt-3 space-y-1">
            {navigation.map((item) => <NavItem key={item.label} item={item} active={isActive(item.href)} />)}
          </nav>
        </div>
        <div className="mt-7 border-t border-[#E9EFF0] pt-5">
          <p className="px-3 font-mono text-[10px] font-bold uppercase tracking-[0.15em] text-[#91A2AA]">Account</p>
          <nav className="mt-3 space-y-1">
            {secondary.map((item) => <NavItem key={item.label} item={item} active={isActive(item.href)} />)}
          </nav>
        </div>
        {isAdmin && <div className="mt-5 border-t border-[#E9EFF0] pt-5"><p className="px-3 font-mono text-[10px] font-bold uppercase tracking-[0.15em] text-[#0A8D70]">Administration</p><nav className="mt-3 space-y-1"><NavItem item={{ label: "Admin console", href: "/admin", icon: Gauge }} active={isActive("/admin")} /><NavItem item={{ label: "Manual SMS controls", href: "/admin/manual-sms", icon: Send }} active={isActive("/admin/manual-sms")} /><NavItem item={{ label: "Wallet & funding", href: "/admin/wallets", icon: WalletCards }} active={isActive("/admin/wallets")} /></nav></div>}
        <div className="mt-auto rounded-2xl bg-[#09263A] p-4 text-white">
          <div className="flex items-center gap-2 text-xs font-bold"><ShieldCheck className="h-4 w-4 text-[#2EE6B8]" />Controlled workspace</div>
          <p className="mt-2 text-xs leading-5 text-[#B7C8CF]">Reach data is shown as an aggregate estimate only.</p>
          <button type="button" onClick={handleSignOut} className="mt-3 flex items-center gap-2 text-xs font-bold text-[#2EE6B8]"><LogOut className="h-3.5 w-3.5" />Sign out</button>
        </div>
      </aside>

      {open && <div className="fixed inset-0 z-40 bg-[#041722]/50 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col bg-white p-5 shadow-2xl transition-transform duration-200 lg:hidden ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center justify-between"><Brand /><button type="button" onClick={() => setOpen(false)} className="rounded-lg p-2 text-[#4E6470]"><X className="h-5 w-5" /></button></div>
        <nav className="mt-9 space-y-1">{navigation.map((item) => <NavItem key={item.label} item={item} active={isActive(item.href)} onClick={() => setOpen(false)} />)}</nav>
        <nav className="mt-5 border-t border-[#E9EFF0] pt-5 space-y-1">{secondary.map((item) => <NavItem key={item.label} item={item} active={isActive(item.href)} onClick={() => setOpen(false)} />)}{isAdmin && <><NavItem item={{ label: "Admin console", href: "/admin", icon: Gauge }} active={isActive("/admin")} onClick={() => setOpen(false)} /><NavItem item={{ label: "Manual SMS controls", href: "/admin/manual-sms", icon: Send }} active={isActive("/admin/manual-sms")} onClick={() => setOpen(false)} /><NavItem item={{ label: "Wallet & funding", href: "/admin/wallets", icon: WalletCards }} active={isActive("/admin/wallets")} onClick={() => setOpen(false)} /></>}</nav>
      </aside>

      <main className="min-w-0 pb-24 lg:pb-10">
        <header className="relative flex min-h-[86px] items-center justify-between overflow-hidden border-b border-[#E1EAEC] bg-white px-5 sm:px-8 lg:px-10">
          <div className="pointer-events-none absolute right-8 top-0 h-px w-44 bg-gradient-to-r from-transparent via-[#2EE6B8] to-transparent" />
          <div className="flex min-w-0 items-center gap-3"><button type="button" onClick={() => setOpen(true)} className="rounded-lg p-2 text-[#34505D] lg:hidden"><Menu className="h-5 w-5" /></button><div><p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#91A2AA]">{eyebrow}</p><h1 className="mt-0.5 truncate font-display text-xl font-extrabold tracking-[-0.04em] text-[#0A263C]">{title}</h1></div></div>
          <div className="flex items-center gap-3">{action}{isAdmin && <Link href="/admin" className="hidden items-center gap-2 rounded-xl border border-[#9FE1D0] bg-[#E7FBF4] px-3 py-2 text-xs font-extrabold text-[#08765E] sm:inline-flex"><Gauge className="h-3.5 w-3.5" />Admin</Link>}<Link href="/dashboard/notifications" aria-label="Open notifications" className="relative rounded-xl p-2 text-[#54707C] transition-colors hover:bg-[#F0F7F6]"><Bell className="h-5 w-5" />{unreadNotifications > 0 && <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#0A9372] px-1 font-mono text-[8px] font-bold text-white">{unreadNotifications > 9 ? "9+" : unreadNotifications}</span>}</Link><span title={workspace.fullName} className="grid h-9 w-9 place-items-center rounded-xl bg-[#DDF5EE] font-mono text-xs font-bold text-[#0A8D70]">{initials}</span></div>
        </header>
        <div className="console-canvas mx-auto max-w-[1480px] px-5 py-7 sm:px-8 lg:px-10">{children}</div>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-[#E1EAEC] bg-white px-3 py-2 lg:hidden">
        {[navigation[0], navigation[3], navigation[4], secondary[0], secondary[1]].map((item) => {
          const Icon = item.icon;
          return "href" in item && item.href ? <Link key={item.label} href={item.href} className={`flex flex-col items-center gap-1 px-2 py-1 text-[10px] font-bold ${isActive(item.href) ? "text-[#0A8D70]" : "text-[#6D7F87]"}`}><Icon className="h-[19px] w-[19px]" />{item.label.split(" ")[0]}</Link> : <button key={item.label} className="flex flex-col items-center gap-1 px-2 py-1 text-[10px] font-bold text-[#6D7F87]"><Icon className="h-[19px] w-[19px]" />{item.label}</button>;
        })}
      </nav>
    </div>
  );
}
