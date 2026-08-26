import { describe, expect, it } from "vitest";
import { normalizeTrainingVideoUrl, STANDARD_CAMPAIGN_LEAD_MS, validateCampaignSchedule } from "./workspaceManagement";

describe("campaign schedule validation", () => {
  const now = new Date("2026-08-26T09:00:00.000Z");

  it("accepts normal campaigns scheduled at least 48 hours ahead", () => {
    const result = validateCampaignSchedule({ scheduledFor: new Date(now.getTime() + STANDARD_CAMPAIGN_LEAD_MS + 60_000).toISOString(), urgentRequest: false }, now);
    expect(result.scheduleType).toBe("standard");
    expect(result.urgentReason).toBeNull();
  });

  it("rejects past and too-soon standard schedules", () => {
    expect(() => validateCampaignSchedule({ scheduledFor: new Date(now.getTime() - 60_000).toISOString(), urgentRequest: false }, now)).toThrow("future campaign delivery");
    expect(() => validateCampaignSchedule({ scheduledFor: new Date(now.getTime() + STANDARD_CAMPAIGN_LEAD_MS - 60_000).toISOString(), urgentRequest: false }, now)).toThrow("at least 48 hours");
  });

  it("allows only explicit, explained urgent requests before the normal lead time", () => {
    expect(() => validateCampaignSchedule({ scheduledFor: new Date(now.getTime() + 60 * 60 * 1_000).toISOString(), urgentRequest: true, urgentReason: "Short" }, now)).toThrow("Briefly explain");
    const result = validateCampaignSchedule({ scheduledFor: new Date(now.getTime() + 60 * 60 * 1_000).toISOString(), urgentRequest: true, urgentReason: "Flood-response community update" }, now);
    expect(result.scheduleType).toBe("urgent");
    expect(result.urgentReason).toBe("Flood-response community update");
  });
});

describe("training video URL validation", () => {
  it("converts recognised YouTube and Vimeo URLs into safe embed URLs", () => {
    expect(normalizeTrainingVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("https://www.youtube.com/embed/dQw4w9WgXcQ");
    expect(normalizeTrainingVideoUrl("https://vimeo.com/12345678")).toBe("https://player.vimeo.com/video/12345678");
  });

  it("rejects insecure or malformed training links", () => {
    expect(() => normalizeTrainingVideoUrl("http://example.com/video")).toThrow("secure HTTPS");
    expect(() => normalizeTrainingVideoUrl("not a link")).toThrow("valid HTTPS");
  });
});
