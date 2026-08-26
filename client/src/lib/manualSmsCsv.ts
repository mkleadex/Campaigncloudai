import type { ManualSmsCampaign } from "../contexts/AdminDataContext";

const escapeCsv = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
const header = ["Campaign ID", "Created at", "Sender ID", "Campaign status", "Recipients", "Pages", "Price per page (NGN)", "Charged (NGN)", "Batch", "Batch status", "Masked recipient", "Delivery status", "Status code", "Operator", "Provider cost", "Completed at"];

function campaignRows(campaign: ManualSmsCampaign) {
  const reports = campaign.deliveryReports?.length ? campaign.deliveryReports : [null];
  const batches = campaign.providerBatches?.length ? campaign.providerBatches : [null];
  return reports.map((report, index) => {
    const batch = batches[index] ?? batches[0] ?? null;
    return [campaign.id, new Date(campaign.createdAt).toISOString(), campaign.senderId, campaign.status, campaign.recipientCount, campaign.messagePages, campaign.pricePerPage, campaign.amount, batch ? batch.batchIndex + 1 : "", batch?.status ?? "", report?.recipientMasked ?? "", report?.status ?? "", report?.statusCode ?? "", report?.operator ?? "", report?.providerCost ?? "", report?.completedAt ? new Date(report.completedAt).toISOString() : ""];
  });
}

export function manualSmsCampaignsCsv(campaigns: ManualSmsCampaign[]) {
  return [header, ...campaigns.flatMap(campaignRows)].map((row) => row.map(escapeCsv).join(",")).join("\r\n");
}
export function manualSmsCampaignCsv(campaign: ManualSmsCampaign) { return manualSmsCampaignsCsv([campaign]); }

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function downloadManualSmsCampaignCsv(campaign: ManualSmsCampaign) { downloadCsv(`campaigncloud-manual-sms-${campaign.id}-report.csv`, manualSmsCampaignCsv(campaign)); }
export function downloadManualSmsCampaignRangeCsv(campaigns: ManualSmsCampaign[], startDate: string, endDate: string) { downloadCsv(`campaigncloud-manual-sms-${startDate || "all"}-to-${endDate || "today"}.csv`, manualSmsCampaignsCsv(campaigns)); }
