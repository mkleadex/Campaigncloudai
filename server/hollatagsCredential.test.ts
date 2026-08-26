import { describe, expect, it } from "vitest";

const endpoint = "https://sms.hollatags.com/api/credit/";

describe.runIf(Boolean(process.env.HOLLATAGS_USERNAME && process.env.HOLLATAGS_PASSWORD))("HollaTags credentials", () => {
  it("authenticates to the lightweight provider credit endpoint", async () => {
    const body = new URLSearchParams({ user: process.env.HOLLATAGS_USERNAME!, pass: process.env.HOLLATAGS_PASSWORD! });
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "text/plain" }, body });
    const result = (await response.text()).trim().toLowerCase();

    // HollaTags reports business errors as HTTP 200/plain text. `error_user`
    // specifically means the supplied server-only account credentials were rejected.
    expect(response.status).toBe(200);
    expect(result).not.toBe("error_user");
    expect(result).not.toBe("error_param");
    expect(result.length).toBeGreaterThan(0);
  }, 20_000);
});
