// Signed session tokens: "<userId>.<expiresAt>.<hmac>". The cookie is httpOnly,
// so the browser can't read or change it, and the HMAC stops forgery.
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "stl_session";
export const SESSION_HOURS = 10;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (32+ characters)");
  return s;
}

const mac = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

export function signSession(userId: string, now = Date.now()): string {
  const payload = `${userId}.${now + SESSION_HOURS * 3600_000}`;
  return `${payload}.${mac(payload)}`;
}

export function verifySession(token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, exp, sig] = parts;
  const expected = Buffer.from(mac(`${userId}.${exp}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (!(Number(exp) > now)) return null;
  return userId;
}

/** Mock sign-in stands in for Microsoft 365 until STL's admin approves the app. Never in live. */
export function authMode(): "mock" | "entra" {
  return process.env.AUTH_MODE === "entra" ? "entra" : "mock";
}

export function mockSignInAllowed(): boolean {
  return authMode() === "mock" && process.env.APP_ENV !== "live";
}
