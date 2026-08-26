import { describe, expect, it } from "vitest";
import { manualSmsRecipientCsv } from "./manualSmsRecipientCsv";

describe("customer Manual SMS recipient CSV", () => {
  it("exports one full recipient and delivery status per row", () => {
    const csv = manualSmsRecipientCsv([{ campaignId: 21, createdAt: new Date("2026-08-26T10:00:00Z"), senderId: "CampaignAI", campaignStatus: "submitted", recipient: "2348012345678", submissionStatus: "SUBMITTED", deliveryStatus: "DELIVRD", statusCode: "0", operator: "Example network", providerCost: "20", completedAt: new Date("2026-08-26T10:05:00Z") }]);
    expect(csv).toContain('"Recipient phone number"');
    expect(csv).toContain('"2348012345678"');
    expect(csv).toContain('"DELIVRD"');
    expect(csv.trim().split("\r\n")).toHaveLength(2);
  });
});
