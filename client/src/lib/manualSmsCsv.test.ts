import { describe, expect, it } from "vitest";
import { manualSmsCampaignCsv } from "./manualSmsCsv";

describe("Manual SMS CSV reports", () => {
  it("exports batch and masked delivery information without a raw recipient number", () => {
    const csv = manualSmsCampaignCsv({ id: 42, senderId: "Test", recipientCount: 1, messagePages: 1, pricePerPage: 20, amount: 20, status: "submitted", statusDetail: null, createdAt: new Date("2026-08-26T10:00:00Z"), acceptedCount: 1, deliveredCount: 0, reportCount: 1, providerBatches: [{ batchIndex: 0, recipientCount: 1, acceptedRecipientCount: 1, status: "accepted", submittedAt: new Date("2026-08-26T10:00:00Z") }], deliveryReports: [{ recipientMasked: "23481••••915", status: "SUBMITTED", statusCode: null, operator: null, providerCost: null, completedAt: null, lastPolledAt: null }] });
    expect(csv).toContain("Masked recipient");
    expect(csv).toContain("23481••••915");
    expect(csv).toContain("SUBMITTED");
    expect(csv).not.toContain("2348159999915");
  });
});
