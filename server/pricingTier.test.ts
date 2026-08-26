import { describe, expect, it } from "vitest";
import { effectiveTierRate, hasActivePricingOverlap, wouldRemoveLastActivePricingTier } from "./workspaceManagement";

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

  it("allows contiguous replacement tiers and ignores inactive ranges while blocking active overlap", () => {
    const tiers = [
      { id: 1, minQuantity: 1, maxQuantity: 4_999, status: "active" as const },
      { id: 2, minQuantity: 5_000, maxQuantity: 9_999, status: "inactive" as const },
    ];

    expect(hasActivePricingOverlap({ minQuantity: 5_000, maxQuantity: 9_999 }, tiers)).toBe(false);
    expect(hasActivePricingOverlap({ minQuantity: 4_999, maxQuantity: 10_000 }, tiers)).toBe(true);
  });

  it("prevents removing or deactivating the final active tier while allowing other tier maintenance", () => {
    expect(wouldRemoveLastActivePricingTier("active", 1)).toBe(true);
    expect(wouldRemoveLastActivePricingTier("active", 2)).toBe(false);
    expect(wouldRemoveLastActivePricingTier("inactive", 0)).toBe(false);
  });
});
