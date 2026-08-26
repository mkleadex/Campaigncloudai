import { describe, expect, it } from "vitest";
import { walletSummaryCsv } from "./walletSummaryCsv";

describe("wallet summary CSV", () => {
  it("exports confirmed reconciliation fields, user balances, and funding totals", () => {
    const csv = walletSummaryCsv([{ account: { fullName: "Finance QA", organization: "CampaignCloud", email: "finance@example.com", phone: "08000000000", accessStatus: "active" }, balance: 80, totalFunding: 100, onlineFunding: 100, couponFunding: 0, administratorFunding: 0, totalSpend: 20, lastFunding: { amount: 100, type: "online_payment", createdAt: new Date("2026-08-26T10:00:00Z") } }], { registeredUsers: 1, walletBalance: 80, totalFunding: 100, onlineFunding: 100, couponFunding: 0, administratorFunding: 0 });
    expect(csv).toContain("Wallet summary generated at"); expect(csv).toContain("Total spent"); expect(csv).toContain("Finance QA"); expect(csv).toContain('"20"'); expect(csv).toContain("online_payment");
  });
});
