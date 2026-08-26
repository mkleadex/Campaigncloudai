import { describe, expect, it } from "vitest";
import { manualSmsCampaignCsv, manualSmsCampaignsCsv } from "./manualSmsCsv";

describe("Manual SMS CSV reports", () => {
  it("exports batch and masked delivery information without a raw recipient number", () => {
    const csv = manualSmsCampaignCsv({ id: 42, senderId: "Test", recipientCount: 1, messagePages: 1, pricePerPage: 20, amount: 20, status: "submitted", statusDetail: null, createdAt: new Date("2026-08-26T10:00:00Z"), acceptedCount: 1, deliveredCount: 0, reportCount: 1, providerBatches: [{ batchIndex: 0, recipientCount: 1, acceptedRecipientCount: 1, status: "accepted", submittedAt: new Date("2026-08-26T10:00:00Z") }], deliveryReports: [{ recipientMasked: "23481••••915", status: "SUBMITTED", statusCode: null, operator: null, providerCost: null, completedAt: null, lastPolledAt: null }] });
    expect(csv).toContain("Masked recipient");
    expect(csv).toContain("23481••••915");
    expect(csv).toContain("SUBMITTED");
    expect(csv).not.toContain("2348159999915");
  });

  it("combines selected campaigns into one masked-only date-range report", () => {
    const report = { senderId: "Range", recipientCount: 1, messagePages: 1, pricePerPage: 20, amount: 20, status: "completed", statusDetail: null, acceptedCount: 1, deliveredCount: 1, reportCount: 1, providerBatches: [{ batchIndex: 0, recipientCount: 1, acceptedRecipientCount: 1, status: "accepted", submittedAt: new Date("2026-08-26T10:00:00Z") }], deliveryReports: [{ recipientMasked: "23480••••678", status: "DELIVRD", statusCode: "000", operator: "Carrier", providerCost: null, completedAt: new Date("2026-08-26T10:05:00Z"), lastPolledAt: null }] };
    const csv = manualSmsCampaignsCsv([{ ...report, id: 1, createdAt: new Date("2026-08-20T10:00:00Z") }, { ...report, id: 2, createdAt: new Date("2026-08-21T10:00:00Z") }]);
    expect(csv).toContain('"1"'); expect(csv).toContain('"2"'); expect(csv).toContain("23480••••678"); expect(csv).not.toContain("234800000678");
  });
});
