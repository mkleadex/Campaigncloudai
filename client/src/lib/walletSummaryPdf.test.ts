import { describe, expect, it } from "vitest";
import { walletSummaryPdfLines } from "./walletSummaryPdf";

describe("wallet summary PDF content", () => {
  it("includes confirmed balance, funding, spend, and workspace reconciliation data", () => {
    const lines = walletSummaryPdfLines([{ account: { fullName: "Finance QA", organization: "CampaignCloud", email: "finance@example.com" }, balance: 80, totalFunding: 100, onlineFunding: 100, couponFunding: 0, administratorFunding: 0, totalSpend: 20, lastFunding: null }], { registeredUsers: 1, walletBalance: 80, totalFunding: 100, onlineFunding: 100, couponFunding: 0, administratorFunding: 0 });
    expect(lines.join("\n")).toContain("Confirmed funding: NGN 100"); expect(lines.join("\n")).toContain("Total spend: NGN 20"); expect(lines.join("\n")).toContain("Finance QA");
  });
});
