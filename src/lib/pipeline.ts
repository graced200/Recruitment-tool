// Moving candidates through a job's stages. Every move is made by a person (Kat or the
// job's hiring manager) and logged. Scorers only recommend.
import { db } from "./db";
import { audit } from "./audit";
import { isJobManager, type Viewer } from "./access";
import { sendNow } from "./mail/queue";
import { nextStage, parseStages, stageByKey, type StageKind } from "./stages";
import { retentionDeadline } from "./retention";
import { MANUAL_CHECKS } from "./applications";
import type { TemplateKey } from "./mail/templates";

export const actorOf = (v: Viewer) => `${v.name} <${v.email}>`;

async function loadManaged(v: Viewer, candidateId: string) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { role: true } });
  if (!isJobManager(v, c.roleId)) throw new Error("Only Kat or this job's hiring manager can do that");
  if (c.anonymisedAt) throw new Error("This candidate's data has been deleted");
  return { c, stages: parseStages(c.role.stagesJson) };
}

const REJECTION_TEMPLATE: Partial<Record<StageKind, TemplateKey>> = {
  prescreen: "prescreenRejection",
  cv_screening: "cvRejection",
  round1: "round1Rejection",
  round2: "round2Rejection",
};

async function closeHistory(candidateId: string, result: string, at: Date) {
  await db.stageHistory.updateMany({ where: { candidateId, leftAt: null }, data: { leftAt: at, result } });
}

/** Reject at the candidate's current stage and send that stage's rejection email straight away. */
export async function rejectCandidate(v: Viewer, candidateId: string, reason: string, opts: { feedback?: string; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const { c, stages } = await loadManaged(v, candidateId);
  if (c.outcome !== "active" && c.outcome !== "on_hold") throw new Error("This candidate is no longer active");
  if (!reason.trim()) throw new Error("Give a reason");
  const stage = stageByKey(stages, c.stage)!;
  const template = REJECTION_TEMPLATE[stage.kind];
  if (template === "round2Rejection" && !opts.feedback?.trim()) throw new Error("Write the feedback for the Round 2 rejection email");

  await db.candidate.update({
    where: { id: candidateId },
    data: {
      outcome: "rejected", outcomeAt: now, outcomeReason: reason, rejectedStage: stage.name,
      prescreenState: stage.kind === "prescreen" ? "rejected" : c.prescreenState,
      deleteAfter: retentionDeadline(now),
    },
  });
  await closeHistory(candidateId, "rejected", now);
  await audit("reject", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: `${stage.name}: ${reason}` });
  if (template) await sendNow({ candidateId, template, extraVars: opts.feedback?.trim() ? { feedback: opts.feedback.trim() } : {} });
}

/** Move to the next stage of the job. */
export async function progressCandidate(v: Viewer, candidateId: string, now = new Date()) {
  const { c, stages } = await loadManaged(v, candidateId);
  if (c.outcome !== "active") throw new Error("Only active candidates can progress");
  const current = stageByKey(stages, c.stage)!;
  if (current.kind === "prescreen") throw new Error("Use the pre-screening checks to move a candidate on");
  const next = nextStage(stages, c.stage);
  if (!next) throw new Error("This is the last stage");
  await enterStage(candidateId, next.key, now);
  await audit("progress", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: `${current.name} → ${next.name}` });
  // The Round 1 invite needs the candidate's private booking link, which arrives with Round 1 booking (phase 3).
  return next;
}

async function enterStage(candidateId: string, stageKey: string, now: Date) {
  await closeHistory(candidateId, "progressed", now);
  await db.candidate.update({ where: { id: candidateId }, data: { stage: stageKey, stageEnteredAt: now } });
  await db.stageHistory.create({ data: { candidateId, stage: stageKey, enteredAt: now } });
}

/** Withdrawn, On hold, or back to active from On hold. Kept separate from rejections. */
export async function setCandidateOutcome(v: Viewer, candidateId: string, outcome: "withdrawn" | "on_hold" | "active", reason: string, now = new Date()) {
  const { c } = await loadManaged(v, candidateId);
  if (outcome === "active" && c.outcome !== "on_hold") throw new Error("Only candidates on hold can be resumed");
  if (outcome !== "active" && c.outcome !== "active" && !(outcome === "withdrawn" && c.outcome === "on_hold")) {
    throw new Error("This candidate is no longer active");
  }
  await db.candidate.update({
    where: { id: candidateId },
    data: {
      outcome, outcomeAt: now, outcomeReason: reason || null,
      deleteAfter: outcome === "withdrawn" ? retentionDeadline(now) : null,
    },
  });
  if (outcome === "withdrawn") await closeHistory(candidateId, "withdrawn", now);
  await audit("status", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: `${outcome}${reason ? `: ${reason}` : ""}` });
}

// ---- Pre-screening ----

/** Kat's daily batch: confirm the selected pending auto-rejections, overturn the rest she picks. */
export async function confirmAutoRejections(v: Viewer, jobId: string, confirmIds: string[], overturnIds: string[], now = new Date()) {
  if (!isJobManager(v, jobId)) throw new Error("Only Kat or this job's hiring manager can do that");
  const pending = await db.candidate.findMany({ where: { roleId: jobId, prescreenState: "pending_auto_reject", outcome: "active" } });
  const ids = new Set(pending.map((p) => p.id));
  for (const id of overturnIds) {
    if (!ids.has(id)) continue;
    await db.candidate.update({ where: { id }, data: { prescreenState: "awaiting_manual" } });
    await audit("override", { candidateId: id, roleId: jobId, actor: actorOf(v), detail: "Overturned automatic rejection; moved to manual check" });
  }
  let confirmed = 0;
  for (const id of confirmIds) {
    if (!ids.has(id) || overturnIds.includes(id)) continue;
    const p = pending.find((x) => x.id === id)!;
    const reasons = (JSON.parse(p.prescreenChecks) as { result: string; reason: string }[]).filter((x) => x.result === "reject").map((x) => x.reason);
    await rejectCandidate(v, id, `Automatic check: ${reasons.join("; ")}`, { now });
    confirmed++;
  }
  return { confirmed, overturned: overturnIds.filter((i) => ids.has(i)).length };
}

/** Kat decides a "held for review" application: on to the manual check, or reject. */
export async function decideHeld(v: Viewer, candidateId: string, decision: "pass" | "reject", reason: string, now = new Date()) {
  const { c } = await loadManaged(v, candidateId);
  if (c.prescreenState !== "held") throw new Error("This application isn't held for review");
  if (!reason.trim()) throw new Error("Give a reason");
  if (decision === "reject") return rejectCandidate(v, candidateId, `Held for review: ${reason}`, { now });
  await db.candidate.update({ where: { id: candidateId }, data: { prescreenState: "awaiting_manual" } });
  await audit("review_decision", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: `Passed review: ${reason}` });
}

/** The required manual check. Pass moves the candidate to the next stage (CV screening). */
export async function manualCheck(
  v: Viewer,
  candidateId: string,
  input: { checks: Record<string, "ok" | "issue">; decision: "pass" | "reject"; reason: string },
  now = new Date(),
) {
  const { c, stages } = await loadManaged(v, candidateId);
  if (c.prescreenState !== "awaiting_manual") throw new Error("This application isn't awaiting the manual check");
  if (!input.reason.trim()) throw new Error("Give a reason");
  const missing = MANUAL_CHECKS.filter((m) => !input.checks[m.key]);
  if (missing.length) throw new Error(`Complete every check (missing: ${missing.map((m) => m.label).join("; ")})`);
  await db.candidate.update({
    where: { id: candidateId },
    data: { manualChecksJson: JSON.stringify(input.checks), manualDecisionBy: actorOf(v), manualReason: input.reason },
  });
  if (input.decision === "reject") return rejectCandidate(v, candidateId, `Manual check: ${input.reason}`, { now });
  await db.candidate.update({ where: { id: candidateId }, data: { prescreenState: "passed" } });
  const next = nextStage(stages, c.stage);
  if (next) await enterStage(candidateId, next.key, now);
  await audit("manual_check", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: `Passed: ${input.reason}` });
}

/** Round 2 is scheduled outside the tool; Kat records the date and time here. */
export async function recordRound2(v: Viewer, candidateId: string, at: Date | null) {
  const { c } = await loadManaged(v, candidateId);
  await db.candidate.update({ where: { id: candidateId }, data: { round2At: at } });
  await audit("round2_date", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: at ? at.toISOString() : "cleared" });
}
