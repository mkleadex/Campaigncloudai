import { jsPDF } from "jspdf";

type WalletRow = { account: { fullName: string; organization: string; email: string }; balance: number; totalFunding: number; onlineFunding: number; couponFunding: number; administratorFunding: number; totalSpend: number; lastFunding: { amount: number; type: string; createdAt: Date } | null };
type WalletTotals = { registeredUsers: number; walletBalance: number; totalFunding: number; onlineFunding: number; couponFunding: number; administratorFunding: number };
const money = (value: number) => `NGN ${value.toLocaleString("en-NG")}`;

export function walletSummaryPdfLines(users: WalletRow[], totals: WalletTotals) {
  return ["CampaignCloud AI — Wallet & funding summary", `Generated: ${new Date().toLocaleString()}`, `Registered users: ${totals.registeredUsers}`, `Combined balance: ${money(totals.walletBalance)}`, `Confirmed funding: ${money(totals.totalFunding)}`, `Total spend: ${money(users.reduce((sum, user) => sum + user.totalSpend, 0))}`, "", "Workspace reconciliation", ...users.flatMap((user) => [`${user.account.fullName} — ${user.account.organization}`, `${user.account.email} | Balance ${money(user.balance)} | Funded ${money(user.totalFunding)} | Spent ${money(user.totalSpend)}`, `Online ${money(user.onlineFunding)} | Coupons ${money(user.couponFunding)} | Administrator ${money(user.administratorFunding)}`, ""])];
}

export function downloadWalletSummaryPdf(users: WalletRow[], totals: WalletTotals) {
  const doc = new jsPDF({ unit: "pt", format: "a4" }); const lines = walletSummaryPdfLines(users, totals); let y = 116;
  doc.setFillColor(9, 40, 61); doc.rect(0, 0, 595, 94, "F"); doc.setTextColor(255, 255, 255); doc.setFontSize(18); doc.text("CampaignCloud AI", 42, 42); doc.setFontSize(10); doc.text("Confirmed wallet & funding reconciliation", 42, 62); doc.setTextColor(20, 54, 73);
  lines.slice(1).forEach((line, index) => { if (y > 790) { doc.addPage(); y = 54; } doc.setFontSize(index < 5 ? 10 : line.includes("—") ? 11 : 9); if (line.includes("—")) doc.setFont("helvetica", "bold"); else doc.setFont("helvetica", "normal"); doc.text(line, 42, y, { maxWidth: 510 }); y += line === "" ? 9 : line.includes("—") ? 18 : 14; });
  doc.setFontSize(8); doc.setTextColor(102, 122, 132); doc.text("Prepared from confirmed CampaignCloud AI wallet ledger records. Manual SMS recipient data is not included.", 42, 820); doc.save(`campaigncloud-wallet-summary-${new Date().toISOString().slice(0, 10)}.pdf`);
}
