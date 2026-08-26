type WalletSummaryRow = {
  account: { fullName: string; organization: string; email: string; phone: string | null; accessStatus: string };
  balance: number; totalFunding: number; onlineFunding: number; couponFunding: number; administratorFunding: number; totalSpend: number;
  lastFunding?: { amount: number; type: string; createdAt: Date } | null;
};
type WalletTotals = { registeredUsers: number; walletBalance: number; totalFunding: number; onlineFunding: number; couponFunding: number; administratorFunding: number; totalSpend?: number };

const escapeCsv = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
function saveCsv(filename: string, csv: string) { const blob = new Blob([csv], { type: "text/csv;charset=utf-8" }); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url); }

export function walletSummaryCsv(users: WalletSummaryRow[], totals: WalletTotals) {
  const generatedAt = new Date().toISOString();
  const totalsRow = ["Wallet summary generated at", generatedAt, "Registered users", totals.registeredUsers, "Combined balance", totals.walletBalance, "Confirmed funding", totals.totalFunding, "Online funding", totals.onlineFunding, "Coupon funding", totals.couponFunding, "Administrator funding", totals.administratorFunding, "Total spend", totals.totalSpend ?? users.reduce((sum, row) => sum + row.totalSpend, 0)];
  const header = ["Full name", "Organisation", "Email", "Phone", "Access status", "Wallet balance (NGN)", "Total funded (NGN)", "Online funding (NGN)", "Coupon funding (NGN)", "Administrator funding (NGN)", "Total spent (NGN)", "Latest funding amount (NGN)", "Latest funding type", "Latest funding date"];
  const rows = users.map((row) => [row.account.fullName, row.account.organization, row.account.email, row.account.phone, row.account.accessStatus, row.balance, row.totalFunding, row.onlineFunding, row.couponFunding, row.administratorFunding, row.totalSpend, row.lastFunding?.amount ?? "", row.lastFunding?.type ?? "", row.lastFunding?.createdAt ? new Date(row.lastFunding.createdAt).toISOString() : ""]);
  return [totalsRow, [], header, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\r\n");
}
export function downloadWalletSummaryCsv(users: WalletSummaryRow[], totals: WalletTotals) { saveCsv(`campaigncloud-wallet-summary-${new Date().toISOString().slice(0, 10)}.csv`, walletSummaryCsv(users, totals)); }
