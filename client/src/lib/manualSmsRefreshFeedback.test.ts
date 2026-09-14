import { describe, expect, it } from "vitest";
import { manualSmsRefreshFeedback } from "./manualSmsRefreshFeedback";

describe("Manual SMS refresh feedback", () => {
  it("keeps the customer’s last known status visible when the provider has no newer status", () => {
    expect(manualSmsRefreshFeedback({ checkedCount: 1, updatedCount: 0, errorCount: 1 })).toEqual({ ok: false, message: "The provider did not return a newer delivery status. Your last known status is still shown." });
  });

  it("confirms when no pending provider report needs polling", () => {
    expect(manualSmsRefreshFeedback({ checkedCount: 0, updatedCount: 0, errorCount: 0 })).toEqual({ ok: true, message: "No pending provider delivery statuses need checking." });
  });

  it("explains when a provider-confirmed final delivery failure was automatically refunded", () => {
    expect(manualSmsRefreshFeedback({ checkedCount: 1, updatedCount: 1, errorCount: 0, refundedAmount: 40, refundedDeliveryCount: 2 })).toEqual({ ok: true, message: "Delivery status refreshed. ₦40 was automatically returned to your wallet for 2 confirmed failed deliveries." });
  });
});
