import { db } from "./db";

/** Every view of a candidate record and every change is logged with who and when. */
export async function audit(action: string, opts: { actor: string; candidateId?: string; detail?: string }) {
  await db.auditLog.create({
    data: { action, candidateId: opts.candidateId, detail: opts.detail, actor: opts.actor },
  });
}
