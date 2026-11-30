// Data retention (STL HR Data Retention Policy): unsuccessful candidates' data is deleted
// 6 months after rejection or withdrawal (offer declined: 6 months after the offer was made),
// unless Kat has placed a legal hold. Deletion anonymises the record so it can no longer be
// linked to the person, keeping only anonymised totals for reports.
import { db } from "./db";
import { deleteStored } from "./storage";
import { audit } from "./audit";
import { emailKey, removeIfEmpty } from "./people";
import { canCorrectOrDeleteCandidate, canSetLegalHold, isJobManager, type Viewer } from "./access";

export const RETENTION_MONTHS = 6;

export function retentionDeadline(from: Date): Date {
  const d = new Date(from);
  d.setUTCMonth(d.getUTCMonth() + RETENTION_MONTHS);
  return d;
}

const actorOf = (v: Viewer) => `${v.name} <${v.email}>`;

/** Wipe everything that identifies the candidate. Stage, outcome and dates stay for anonymised totals. */
export async function anonymiseCandidate(candidateId: string, reason: string, actor: string, now = new Date()) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { documents: true } });
  if (c.anonymisedAt) return;
  for (const d of c.documents) await deleteStored(d.storageKey);
  await db.$transaction([
    db.document.deleteMany({ where: { candidateId } }),
    db.emailLog.deleteMany({ where: { candidateId } }),
    db.auditLog.deleteMany({ where: { candidateId } }),
    db.score.updateMany({ where: { candidateId }, data: { itemsJson: "[]", overallComment: null } }),
    db.assignment.updateMany({ where: { candidateId }, data: { conflictNote: null } }),
    db.candidate.update({
      where: { id: candidateId },
      data: {
        firstName: "Deleted", lastName: "candidate", email: "", phone: "", linkedIn: null, sourceOther: null,
        applicationJson: "{}", adjustments: null, adjustmentsResponse: null, redactedAnswersJson: null,
        manualChecksJson: "{}", manualReason: null, outcomeReason: null, prescreenChecks: "[]",
        anonymisedAt: now, deleteAfter: null,
        // Unlink from the candidate profile, so a deleted application can't be tied back to the person.
        personId: null, emailKey: "",
      },
    }),
  ]);
  await removeIfEmpty(c.personId);
  // The equal opportunities row has no identifying data and stays linked only to this anonymised row,
  // so anonymised EO breakdowns remain possible.
  await audit("anonymise", { roleId: c.roleId, actor, detail: `A candidate's data was deleted (${reason})` });
}

/** Daily job: delete data whose retention period has ended, skipping legal holds. */
export async function runRetention(now = new Date()): Promise<number> {
  const due = await db.candidate.findMany({ where: { deleteAfter: { lte: now }, legalHold: false, anonymisedAt: null }, select: { id: true } });
  for (const { id } of due) await anonymiseCandidate(id, "retention period ended", "System (retention)", now);
  await deleteOldUnfiledEmails(now);
  return due.length;
}

/** Received emails nobody filed against an application have no application clock: delete them 6 months after arrival. */
export async function deleteOldUnfiledEmails(now = new Date()): Promise<number> {
  const unfiled = await db.emailLog.findMany({ where: { candidateId: null, direction: "in" }, select: { id: true, sentAt: true, createdAt: true } });
  const due = unfiled.filter((e) => retentionDeadline(e.sentAt ?? e.createdAt) <= now).map((e) => e.id);
  if (due.length) await db.emailLog.deleteMany({ where: { id: { in: due } } });
  return due.length;
}

export async function setLegalHold(v: Viewer, candidateId: string, hold: boolean, reason: string) {
  if (!canSetLegalHold(v)) throw new Error("Only Kat can place or remove a legal hold");
  if (hold && !reason.trim()) throw new Error("Give a reason for the legal hold");
  const c = await db.candidate.update({ where: { id: candidateId }, data: { legalHold: hold } });
  await audit(hold ? "legal_hold_on" : "legal_hold_off", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: reason || undefined });
}

/** Right to erasure: Kat deletes one candidate's data on request. */
export async function eraseOnRequest(v: Viewer, candidateId: string, reason: string) {
  if (!canCorrectOrDeleteCandidate(v)) throw new Error("Only Kat can delete a candidate's data");
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId } });
  if (c.legalHold) throw new Error("This candidate is under a legal hold. Remove the hold first");
  await anonymiseCandidate(candidateId, `erasure request: ${reason || "no reason given"}`, actorOf(v));
}

/** Right to correction: Kat corrects contact details on request. */
export async function correctCandidate(v: Viewer, candidateId: string, data: { firstName: string; lastName: string; email: string; phone: string }) {
  if (!canCorrectOrDeleteCandidate(v)) throw new Error("Only Kat can correct a candidate's data");
  if (!data.firstName.trim() || !data.lastName.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email)) throw new Error("Check the name and email address");
  const c = await db.candidate.update({ where: { id: candidateId }, data: { ...data, emailKey: emailKey(data.email) } });
  await audit("correct", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: "Contact details corrected on request" });
}

/** Offer stage outcomes. A declined offer starts the 6-month clock from when the offer was made. */
export async function offerDeclined(v: Viewer, candidateId: string, now = new Date()) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId } });
  if (!isJobManager(v, c.roleId)) throw new Error("Only Kat or this job's hiring manager can do that");
  await db.candidate.update({ where: { id: candidateId }, data: { outcome: "offer_declined", outcomeAt: now, deleteAfter: retentionDeadline(c.stageEnteredAt) } });
  await db.stageHistory.updateMany({ where: { candidateId, leftAt: null }, data: { leftAt: now, result: "offer_declined" } });
  await audit("status", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: "Offer declined" });
}

/** Successful candidate: Kat has exported the record and moved it to SafeHR; it is deleted here. */
export async function confirmMovedToSafeHR(v: Viewer, candidateId: string, now = new Date()) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId } });
  if (!isJobManager(v, c.roleId)) throw new Error("Only Kat or this job's hiring manager can do that");
  await db.candidate.update({ where: { id: candidateId }, data: { outcome: "hired", outcomeAt: now } });
  await db.stageHistory.updateMany({ where: { candidateId, leftAt: null }, data: { leftAt: now, result: "hired" } });
  await anonymiseCandidate(candidateId, "moved to SafeHR", actorOf(v), now);
}
