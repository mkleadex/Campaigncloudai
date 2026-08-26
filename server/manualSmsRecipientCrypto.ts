import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { ENV } from "./_core/env";

const ALGORITHM = "aes-256-gcm";

function encryptionKey() {
  if (!ENV.cookieSecret) throw new Error("Recipient report encryption is not configured.");
  return createHash("sha256").update(`campaigncloud-manual-sms-recipient-v1:${ENV.cookieSecret}`).digest();
}

/** Encrypts a customer-provided recipient number before it can be stored for owner-only reports. */
export function encryptManualSmsRecipient(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${ciphertext.toString("base64url")}`;
}

/** Decrypts an owner-scoped record only inside the server procedure that authorises that owner. */
export function decryptManualSmsRecipient(value: string) {
  const [ivValue, tagValue, ciphertextValue] = value.split(".");
  if (!ivValue || !tagValue || !ciphertextValue) throw new Error("Recipient report data is unavailable.");
  try {
    const decipher = createDecipheriv(ALGORITHM, encryptionKey(), Buffer.from(ivValue, "base64url"));
    decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ciphertextValue, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Recipient report data could not be decrypted.");
  }
}

/** A keyed lookup digest links provider responses to encrypted records without storing a reversible number. */
export function manualSmsRecipientLookupHash(value: string) {
  if (!ENV.cookieSecret) throw new Error("Recipient report encryption is not configured.");
  return createHmac("sha256", ENV.cookieSecret).update(`campaigncloud-manual-sms-recipient-lookup-v1:${value}`).digest("hex");
}
