import type { ManualSmsRecipientExportRow } from "../contexts/AdminDataContext";

const escapeCsv = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
const header = ["Campaign ID", "Created at", "Sender ID", "Campaign status", "Recipient phone number", "Submission status", "Delivery status", "Status code", "Network", "Provider cost", "Completed at"];

export function manualSmsRecipientCsv(rows: ManualSmsRecipientExportRow[]) {
  return [header, ...rows.map((row) => [row.campaignId, new Date(row.createdAt).toISOString(), row.senderId, row.campaignStatus, row.recipient, row.submissionStatus, row.deliveryStatus, row.statusCode, row.operator, row.providerCost, row.completedAt ? new Date(row.completedAt).toISOString() : ""])].map((row) => row.map(escapeCsv).join(",")).join("\r\n");
}

export function downloadManualSmsRecipientCsv(rows: ManualSmsRecipientExportRow[], startDate: string, endDate: string) {
  const blob = new Blob([manualSmsRecipientCsv(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `campaigncloud-manual-sms-recipient-report-${startDate || "all"}-to-${endDate || "today"}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}
