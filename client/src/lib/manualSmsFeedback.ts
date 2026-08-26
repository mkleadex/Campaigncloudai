export type ManualSmsSubmissionOutcome = {
  status: string;
  acceptedCount: number;
  detail: string | null;
};

export function manualSmsSubmissionFeedback(result: ManualSmsSubmissionOutcome) {
  if (result.status === "submitted") return `Manual SMS submitted to ${result.acceptedCount} recipient${result.acceptedCount === 1 ? "" : "s"}.`;
  return `Manual SMS processed with status: ${result.status}. ${result.detail ?? ""}`.trim();
}
