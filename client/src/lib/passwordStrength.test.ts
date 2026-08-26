import { describe, expect, it } from "vitest";
import { passwordStrength } from "./passwordStrength";

describe("passwordStrength", () => {
  it("identifies an empty or short single-style password as weak", () => {
    expect(passwordStrength("").label).toBe("Weak");
    expect(passwordStrength("password").label).toBe("Weak");
  });

  it("recognises a password with all recommended character types as strong", () => {
    const result = passwordStrength("CampaignCloud!2026");
    expect(result.label).toBe("Strong");
    expect(result.score).toBe(5);
    expect(result.checks.every((check) => check.met)).toBe(true);
  });
});
