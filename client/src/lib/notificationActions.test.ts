import { describe, expect, it } from "vitest";
import { notificationActionLabel, notificationActionOptions } from "./notificationActions";

describe("custom notification action menu", () => {
  it("offers only internal workspace destinations and no-action option", () => {
    expect(notificationActionOptions[0]).toEqual({ value: null, label: "No action button" });
    expect(notificationActionOptions.slice(1).every((option) => option.value?.startsWith("/dashboard"))).toBe(true);
  });

  it("returns a clear label for approved and unknown action values", () => {
    expect(notificationActionLabel("/dashboard/wallet")).toBe("Open wallet");
    expect(notificationActionLabel("/not-allowed")).toBe("Open workspace");
  });
});
