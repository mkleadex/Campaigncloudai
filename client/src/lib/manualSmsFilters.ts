export const undeliveredStatuses = ["UNDELIV", "EXPIRED", "REJECTD", "FAILED"];
const finalStatuses = ["DELIVRD", ...undeliveredStatuses];

export function manualSmsReportMatchesFilter(status: string, filter: string) {
  if (filter === "all") return true;
  if (filter === "undelivered") return undeliveredStatuses.includes(status);
  if (filter === "pending") return !finalStatuses.includes(status);
  return status === "DELIVRD";
}
