import { describe, expect, it } from "vitest";
import { isApiRequest } from "./_core/vite";

describe("API fallback guard", () => {
  it("identifies only API routes so browser navigation remains eligible for the application shell", () => {
    expect(isApiRequest("/api/trpc/workspaceAuth.me?batch=1")).toBe(true);
    expect(isApiRequest("/api")).toBe(true);
    expect(isApiRequest("/?from_webdev=1")).toBe(false);
    expect(isApiRequest("/dashboard/how-to")).toBe(false);
  });
});
