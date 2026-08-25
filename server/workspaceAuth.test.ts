import { describe, expect, it } from "vitest";
import { createSessionToken, hashPassword, hashSessionToken, normalizeEmail, verifyPassword } from "./workspaceAuth";

describe("workspace authentication utilities", () => {
  it("normalizes account emails consistently", () => {
    expect(normalizeEmail("  MuhammadKabir11111@GMAIL.com ")).toBe("muhammadkabir11111@gmail.com");
  });

  it("hashes passwords without storing the raw value and verifies only the matching password", async () => {
    const stored = await hashPassword("SecurePass123");
    expect(stored).not.toContain("SecurePass123");
    await expect(verifyPassword("SecurePass123", stored)).resolves.toBe(true);
    await expect(verifyPassword("wrong-password", stored)).resolves.toBe(false);
  });

  it("creates opaque session tokens with deterministic database-safe hashes", () => {
    const token = createSessionToken();
    expect(token.length).toBeGreaterThan(30);
    expect(hashSessionToken(token)).toHaveLength(64);
    expect(hashSessionToken(token)).toBe(hashSessionToken(token));
  });
});
