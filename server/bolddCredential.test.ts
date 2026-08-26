import { describe, expect, it } from "vitest";

const baseUrl = "https://api.oneappgo.com/v1";

describe.runIf(Boolean(process.env.BOLDD_SECRET_KEY))("Boldd credential", () => {
  it("authorizes a lightweight webhook-history request with the configured server secret", async () => {
    const response = await fetch(`${baseUrl}/webhookevents`, {
      headers: {
        Authorization: `Bearer ${process.env.BOLDD_SECRET_KEY}`,
        Accept: "application/json",
      },
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as { status?: boolean };
    expect(body.status).toBe(true);
  }, 15_000);
});
