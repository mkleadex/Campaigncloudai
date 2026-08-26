import { describe, expect, it } from "vitest";
import { decryptManualSmsRecipient, encryptManualSmsRecipient, manualSmsRecipientLookupHash } from "./manualSmsRecipientCrypto";

describe("Manual SMS recipient encryption", () => {
  it("encrypts recipient values with authenticated encryption and derives a non-reversible lookup digest", () => {
    const recipient = "2348012345678";
    const ciphertext = encryptManualSmsRecipient(recipient);
    expect(ciphertext).not.toContain(recipient);
    expect(ciphertext.split(".")).toHaveLength(3);
    expect(decryptManualSmsRecipient(ciphertext)).toBe(recipient);
    expect(manualSmsRecipientLookupHash(recipient)).toMatch(/^[a-f0-9]{64}$/);
    expect(manualSmsRecipientLookupHash(recipient)).not.toContain(recipient);
  });
});
