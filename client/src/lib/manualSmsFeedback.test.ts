import { describe, expect, it } from "vitest";
import { manualSmsSubmissionFeedback } from "./manualSmsFeedback";

describe("Manual SMS customer feedback", () => {
  it("clearly reports a provider credit failure for the user-facing toast", () => {
    expect(manualSmsSubmissionFeedback({ status: "failed", acceptedCount: 0, detail: "error_credit" })).toBe("Manual SMS processed with status: failed. error_credit");
  });

  it("confirms accepted submitted recipients without exposing recipient data", () => {
    expect(manualSmsSubmissionFeedback({ status: "submitted", acceptedCount: 1, detail: null })).toBe("Manual SMS submitted to 1 recipient.");
  });
});
