import { describe, expect, it } from "vitest";
import { manualSmsReportMatchesFilter } from "./manualSmsFilters";

describe("Manual SMS delivery filters", () => {
  it("finds provider undelivered final states without exposing recipient values", () => {
    expect(manualSmsReportMatchesFilter("UNDELIV", "undelivered")).toBe(true);
    expect(manualSmsReportMatchesFilter("EXPIRED", "undelivered")).toBe(true);
    expect(manualSmsReportMatchesFilter("DELIVRD", "undelivered")).toBe(false);
  });

  it("separates delivered and pending statuses", () => {
    expect(manualSmsReportMatchesFilter("DELIVRD", "delivered")).toBe(true);
    expect(manualSmsReportMatchesFilter("SUBMITTED", "pending")).toBe(true);
    expect(manualSmsReportMatchesFilter("DELIVRD", "pending")).toBe(false);
  });
});
