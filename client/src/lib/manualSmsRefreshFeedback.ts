export function manualSmsRefreshFeedback(result: { checkedCount: number; updatedCount: number; errorCount: number }) {
  if (result.errorCount && !result.updatedCount) return { ok: false, message: "The provider did not return a newer delivery status. Your last known status is still shown." };
  if (!result.checkedCount) return { ok: true, message: "No pending provider delivery statuses need checking." };
  return { ok: true, message: `Delivery status refreshed for ${result.checkedCount} message${result.checkedCount === 1 ? "" : "s"}.` };
}
