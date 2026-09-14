import { describe, expect, it } from "vitest";
import { landingPositioning, organizationUseCases } from "./landingPositioning";

describe("landing positioning", () => {
  it("keeps CampaignCloud AI positioned for diverse organizations without unsupported data claims", () => {
    expect(organizationUseCases).toHaveLength(4);
    expect(landingPositioning.supportedAudiences).toEqual(expect.arrayContaining(["Political", "NGO", "Public sector", "Education", "Healthcare", "Business"]));
    const combinedCopy = `${landingPositioning.description} ${organizationUseCases.map((item) => `${item.title} ${item.description}`).join(" ")}`.toLowerCase();
    expect(combinedCopy).toContain("bulk sms");
    expect(combinedCopy).toContain("recorded voice");
    expect(combinedCopy).not.toMatch(/payless|voter database|personal voter/);
  });
});
