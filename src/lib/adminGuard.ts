import { notFound } from "next/navigation";

/**
 * Phase 1 has no sign-in (Microsoft 365 single sign-on arrives in phase 2).
 * Until then admin pages are only served when explicitly allowed for local development,
 * and never in the live environment.
 */
export function requireAdmin() {
  if (process.env.ALLOW_UNAUTHENTICATED_ADMIN !== "true" || process.env.APP_ENV === "live") notFound();
}
