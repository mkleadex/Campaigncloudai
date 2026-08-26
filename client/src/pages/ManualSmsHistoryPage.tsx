import DashboardLayout from "@/components/DashboardLayout";
import { useAdminData } from "@/contexts/AdminDataContext";
import { downloadManualSmsRecipientCsv } from "@/lib/manualSmsRecipientCsv";
import { AlertCircle, Download, FileClock, Send, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";

const formatNaira = (value: number) => `₦${value.toLocaleString("en-NG")}`;
const pendingStatuses = new Set(["", "SUBMITTED", "PENDING", "ACCEPTED"]);
const processedStatuses = new Set(["PROCESSING", "PROCESSED"]);
const statusMatches = (status: string, filter: string) => filter === "all" || (filter === "delivered" && status === "DELIVRD") || (filter === "pending" && pendingStatuses.has(status)) || (filter === "processed" && processedStatuses.has(status)) || (filter === "undelivered" && Boolean(status) && status !== "DELIVRD" && !pendingStatuses.has(status) && !processedStatuses.has(status));

export default function ManualSmsHistoryPage() {
  const data = useAdminData();
  const [statusFilter, setStatusFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [exporting, setExporting] = useState(false);
  const campaigns = useMemo(() => data.manualSmsCampaigns.filter((campaign) => {
    const timestamp = new Date(campaign.createdAt).getTime();
    const start = startDate ? new Date(`${startDate}T00:00:00`).getTime() : -Infinity;
    const end = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : Infinity;
    const reports = campaign.deliveryReports ?? [];
    return timestamp >= start && timestamp <= end && (statusFilter === "all" || reports.some((report) => statusMatches(report.status, statusFilter)));
  }), [data.manualSmsCampaigns, endDate, startDate, statusFilter]);
  const exportRecipientReport = async () => {
    setExporting(true);
    const report = await data.getManualSmsRecipientExport({ startDate: startDate || undefined, endDate: endDate || undefined });
    setExporting(false);
    if (!report.ok) return toast.error(report.message);
    const rows = report.rows.filter((row) => statusMatches(row.deliveryStatus, statusFilter));
    if (!rows.length) return toast.error("No recipient rows match the selected history filters.");
    downloadManualSmsRecipientCsv(rows, startDate, endDate);
    if (report.legacyCampaignCount) toast.success(`Downloaded ${rows.length} recipient rows. ${report.legacyCampaignCount} earlier campaign${report.legacyCampaignCount === 1 ? "" : "s"} remains masked because it was created before secure recipient exports were available.`);
    else toast.success(`Downloaded ${rows.length} recipient rows with individual delivery status.`);
  };
  return <DashboardLayout title="Manual SMS history" eyebrow="Your recipient campaigns" action={<Link href="/dashboard/manual-sms" className="hidden items-center gap-2 rounded-xl bg-[#0A263C] px-3.5 py-2.5 text-xs font-extrabold text-white sm:inline-flex"><Send className="h-4 w-4" />Send Manual SMS</Link>}><section className="rounded-3xl border border-[#DCE7E9] bg-white p-5 shadow-[0_14px_40px_rgba(18,57,73,0.06)] sm:p-7"><div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between"><div className="flex gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#E4F8F1] text-[#078E6F]"><FileClock className="h-5 w-5" /></span><div><h2 className="font-display text-2xl font-extrabold tracking-[-0.04em] text-[#0A263C]">Manual SMS history</h2><p className="mt-1 max-w-2xl text-sm leading-6 text-[#6B8088]">Review each direct-recipient campaign, then download a customer-only CSV with one recipient and one delivery status per row.</p></div></div><button type="button" onClick={exportRecipientReport} disabled={exporting} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0A263C] px-4 text-xs font-extrabold text-white disabled:opacity-60"><Download className="h-4 w-4" />{exporting ? "Preparing CSV…" : "Download recipient CSV"}</button></div><div className="mt-6 grid gap-3 rounded-2xl border border-[#DCE8E9] bg-[#F7FBFB] p-4 sm:grid-cols-4"><label className="grid gap-1.5 text-xs font-extrabold text-[#36515D]"><span>Delivery status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 rounded-lg border border-[#CDE0E2] bg-white px-3 text-xs font-bold"><option value="all">All statuses</option><option value="delivered">Delivered</option><option value="undelivered">Undelivered</option><option value="pending">Pending</option><option value="processed">Processed</option></select></label><label className="grid gap-1.5 text-xs font-extrabold text-[#36515D]"><span>Start date</span><input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="h-10 rounded-lg border border-[#CDE0E2] bg-white px-3 text-xs" /></label><label className="grid gap-1.5 text-xs font-extrabold text-[#36515D]"><span>End date</span><input type="date" value={endDate} min={startDate || undefined} onChange={(event) => setEndDate(event.target.value)} className="h-10 rounded-lg border border-[#CDE0E2] bg-white px-3 text-xs" /></label><div className="flex items-end"><button type="button" onClick={() => { setStatusFilter("all"); setStartDate(""); setEndDate(""); }} className="h-10 w-full rounded-lg border border-[#CDE0E2] bg-white px-3 text-xs font-extrabold text-[#36515D]">Clear filters</button></div></div><div className="mt-5 rounded-2xl border border-[#CDE9E0] bg-[#EEF9F5] p-4"><div className="flex gap-3"><ShieldCheck className="h-5 w-5 shrink-0 text-[#087E64]" /><p className="text-xs leading-5 text-[#38685D]"><strong>Customer-only report.</strong> Full phone numbers are encrypted at rest and are available only to the workspace that submitted them. They are not shown in administrator views, aggregate reporting, notifications, or operational logs.</p></div></div>{campaigns.length ? <div className="mt-6 divide-y divide-[#E8EFF1]">{campaigns.map((campaign) => <article key={campaign.id} className="grid gap-3 py-5 first:pt-0 sm:grid-cols-[1.2fr_repeat(3,minmax(0,1fr))]"><div><p className="font-bold text-[#17394A]">{campaign.senderId} <span className="ml-2 font-mono text-xs text-[#74909A]">MSMS-{campaign.id}</span></p><p className="mt-1 text-xs text-[#73858D]">{new Date(campaign.createdAt).toLocaleString()} · {campaign.recipientCount.toLocaleString("en-NG")} recipients</p></div><div><p className="text-xs text-[#71838C]">Campaign status</p><p className="mt-1 text-sm font-bold capitalize text-[#153C4D]">{campaign.status}</p></div><div><p className="text-xs text-[#71838C]">Delivery reports</p><p className="mt-1 text-sm font-bold text-[#153C4D]">{campaign.deliveredCount.toLocaleString("en-NG")} delivered / {campaign.reportCount.toLocaleString("en-NG")}</p></div><div><p className="text-xs text-[#71838C]">Charged</p><p className="mt-1 text-sm font-bold text-[#153C4D]">{formatNaira(campaign.amount)}</p></div></article>)}</div> : <div className="mt-6 grid place-items-center rounded-2xl border border-dashed border-[#D6E5E7] bg-[#FBFDFD] px-6 py-12 text-center"><AlertCircle className="h-6 w-6 text-[#89A1A9]" /><h3 className="mt-3 font-display text-lg font-extrabold text-[#244555]">No matching Manual SMS history</h3><p className="mt-1 max-w-md text-sm leading-6 text-[#748790]">Adjust the delivery status or date range, or send a Manual SMS campaign to create your first history record.</p></div>}</section></DashboardLayout>;
}
