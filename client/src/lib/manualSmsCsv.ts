import type { ManualSmsCampaign } from "../contexts/AdminDataContext";

const escapeCsv = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;

export function manualSmsCampaignCsv(campaign: ManualSmsCampaign) {
  const header = ["Campaign ID", "Created at", "Sender ID", "Campaign status", "Recipients", "Pages", "Price per page (NGN)", "Charged (NGN)", "Batch", "Batch status", "Masked recipient", "Delivery status", "Status code", "Operator", "Provider cost", "Completed at"];
  const reports = campaign.deliveryReports?.length ? campaign.deliveryReports : [null];
  const batches = campaign.providerBatches?.length ? campaign.providerBatches : [null];
  const rows = reports.map((report, index) => {
    const batch = batches[index] ?? batches[0] ?? null;
    return [campaign.id, new Date(campaign.createdAt).toISOString(), campaign.senderId, campaign.status, campaign.recipientCount, campaign.messagePages, campaign.pricePerPage, campaign.amount, batch ? batch.batchIndex + 1 : "", batch?.status ?? "", report?.recipientMasked ?? "", report?.status ?? "", report?.statusCode ?? "", report?.operator ?? "", report?.providerCost ?? "", report?.completedAt ? new Date(report.completedAt).toISOString() : ""];
  });
  return [header, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\r\n");
}

export function downloadManualSmsCampaignCsv(campaign: ManualSmsCampaign) {
  const blob = new Blob([manualSmsCampaignCsv(campaign)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `campaigncloud-manual-sms-${campaign.id}-report.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}
