import { describe, expect, it } from "vitest";
import { effectiveTierRate, hasActivePricingOverlap } from "./workspaceManagement";

describe("administrator pricing tiers", () => {
  it("uses the configured recipient price when no discount is set", () => {
    expect(effectiveTierRate({ pricePerRecipient: 100, discountPercent: 0 })).toBe(100);
    expect(5_000 * effectiveTierRate({ pricePerRecipient: 95, discountPercent: 0 })).toBe(475_000);
  });

  it("applies a special percentage discount before campaign totals are calculated", () => {
    expect(effectiveTierRate({ pricePerRecipient: 100, discountPercent: 15 })).toBe(85);
    expect(1_000_000 * effectiveTierRate({ pricePerRecipient: 100, discountPercent: 15 })).toBe(85_000_000);
  });

  it("excludes the tier being edited even when the database driver returns its id as a string", () => {
    const tiers = [
      { id: "2", minQuantity: 5_000, maxQuantity: 19_999, status: "active" as const },
      { id: 3, minQuantity: 20_000, maxQuantity: 49_999, status: "active" as const },
    ];

    expect(hasActivePricingOverlap({ minQuantity: 5_000, maxQuantity: 19_999 }, tiers, 2)).toBe(false);
    expect(hasActivePricingOverlap({ minQuantity: 6_000, maxQuantity: 25_000 }, tiers, 2)).toBe(true);
  });
});
