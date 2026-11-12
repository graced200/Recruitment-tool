import { db } from "./db";

/** Every view, score, reassignment, release, status or setting change and export is logged with who and when. */
export async function audit(action: string, opts: { actor: string; candidateId?: string; roleId?: string; detail?: string }) {
  await db.auditLog.create({
    data: { action, candidateId: opts.candidateId, roleId: opts.roleId, detail: opts.detail, actor: opts.actor },
  });
}
