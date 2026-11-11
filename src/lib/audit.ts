import { db } from "./db";

/** Who is acting. Phase 2 replaces this with the signed-in Microsoft 365 user. */
export function currentActor(): string {
  return process.env.DEV_ACTOR || "Kat (dev, no sign-in yet)";
}

export async function audit(action: string, opts: { candidateId?: string; detail?: string; actor?: string } = {}) {
  await db.auditLog.create({
    data: { action, candidateId: opts.candidateId, detail: opts.detail, actor: opts.actor ?? currentActor() },
  });
}
