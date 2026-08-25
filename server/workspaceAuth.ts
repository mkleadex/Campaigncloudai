/**
 * Server-only password and opaque-session utilities for CampaignCloud AI
 * workspace accounts. Raw passwords and raw session tokens never enter the DB.
 */
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

export const WORKSPACE_SESSION_COOKIE = "cc_workspace_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
export const ADMIN_EMAIL = "muhammadkabir11111@gmail.com";

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createSessionToken() {
  return randomBytes(32).toString("base64url");
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string) {
  const [salt, hash] = storedHash.split(":");
  if (!salt || !hash) return false;
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  const expected = Buffer.from(hash, "hex");
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}
