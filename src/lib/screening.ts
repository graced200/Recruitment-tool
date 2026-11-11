// CV redaction check, screener assignment and CV screening.
import { db } from "./db";
import { audit } from "./audit";
import { extractCvText, redactText, MARK, type RedactionTerms } from "./redaction";
import { readDecrypted, storeEncrypted } from "./storage";
import type { University } from "./universities";
import { candidateView, canReopenScore, canScore, isRoleManager, type Stage, type Viewer } from "./access";
import { parseCriteria, maxTotal } from "./criteria";
import { cancelPending, scheduleEmail } from "./mail/queue";
import { parseSettings } from "./settings";

export const SCREENING_STATUS = "CV screening";

type App = { firstDegree: { university: string }; masters: { university: string } | null; answers: Record<string, string> };

async function termsFor(candidateId: string): Promise<RedactionTerms> {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { cycle: true } });
  const app = JSON.parse(c.applicationJson) as App;
  return {
    firstName: c.firstName,
    lastName: c.lastName,
    email: c.email,
    phone: c.phone,
    universities: [app.firstDegree.university, app.masters?.university].filter(Boolean) as string[],
    universityList: JSON.parse(c.cycle.universitiesJson) as University[],
  };
}

async function setRedactedCv(candidateId: string, text: string) {
  const storageKey = await storeEncrypted(Buffer.from(text, "utf8"));
  const existing = await db.document.findFirst({ where: { candidateId, kind: "cv_redacted" } });
  const data = { fileName: "redacted-cv.txt", mimeType: "text/plain", sizeBytes: Buffer.byteLength(text), storageKey };
  if (existing) await db.document.update({ where: { id: existing.id }, data });
  else await db.document.create({ data: { ...data, candidateId, kind: "cv_redacted" } });
}

/**
 * Runs on upload: extract the CV's text and redact it automatically. Written answers
 * start as entered; Kat redacts them if needed during her check.
 * Returns false if the text couldn't be extracted (e.g. a scanned PDF or a .doc file).
 */
export async function prepareRedaction(candidateId: string): Promise<boolean> {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { documents: true } });
  const original = c.documents.find((d) => d.kind === "cv_original");
  const app = JSON.parse(c.applicationJson) as App;
  await db.candidate.update({ where: { id: candidateId }, data: { redactedAnswersJson: JSON.stringify(app.answers) } });
  if (!original) return false;
  const text = await extractCvText(await readDecrypted(original.storageKey), original.mimeType);
  if (!text) return false;
  await setRedactedCv(candidateId, redactText(text, await termsFor(candidateId)).text);
  return true;
}

export async function getRedactedCv(candidateId: string): Promise<string | null> {
  const doc = await db.document.findFirst({ where: { candidateId, kind: "cv_redacted" } });
  return doc ? (await readDecrypted(doc.storageKey)).toString("utf8") : null;
}

async function assertNotScored(candidateId: string) {
  const submitted = await db.score.count({ where: { candidateId, stage: "cv_screening", submittedAt: { not: null } } });
  if (submitted > 0) throw new Error("The screener has already scored this candidate");
}

/** Kat edits the redacted copy by hand. */
export async function saveRedaction(candidateId: string, cvText: string, answers: Record<string, string>, actor: string) {
  await assertNotScored(candidateId);
  await setRedactedCv(candidateId, cvText);
  await db.candidate.update({ where: { id: candidateId }, data: { redactedAnswersJson: JSON.stringify(answers) } });
  await audit("redaction_edit", { candidateId, actor, detail: "Edited the redacted CV and answers" });
}

/** Kat redacts a word or phrase everywhere in the redacted CV and the answers, or reruns the automatic redaction on the answers. */
export async function redactEverywhere(candidateId: string, extra: string[], actor: string) {
  await assertNotScored(candidateId);
  const terms = await termsFor(candidateId);
  const cv = await getRedactedCv(candidateId);
  if (cv !== null) await setRedactedCv(candidateId, redactText(cv, terms, extra).text);
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId } });
  const answers = JSON.parse(c.redactedAnswersJson ?? "{}") as Record<string, string>;
  const redacted = Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, redactText(v, terms, extra).text]));
  await db.candidate.update({ where: { id: candidateId }, data: { redactedAnswersJson: JSON.stringify(redacted) } });
  await audit("redaction_edit", {
    candidateId, actor,
    detail: extra.length ? `Redacted "${extra.join('", "')}" everywhere` : "Applied automatic redaction to the written answers",
  });
}

export async function assignScreener(candidateId: string, userId: string, actor: string) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId } });
  if (c.status !== "Pre-screen passed" && c.status !== SCREENING_STATUS) {
    throw new Error("Only candidates who passed the pre-screen can be screened");
  }
  await assertNotScored(candidateId);
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.active) throw new Error("That person's access has been removed");
  // One screener per candidate: replace any earlier assignment and discard their draft.
  await db.assignment.deleteMany({ where: { candidateId, stage: "cv_screening" } });
  await db.score.deleteMany({ where: { candidateId, stage: "cv_screening" } });
  await db.assignment.create({ data: { candidateId, userId, stage: "cv_screening" } });
  await audit("assign", { candidateId, actor, detail: `CV screener: ${user.name}` });
}

/** Kat has checked the redacted copy: release it to the assigned screener. */
export async function releaseToScreener(candidateId: string, actor: string, now = new Date()) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { assignments: true } });
  if (c.status !== "Pre-screen passed") throw new Error("Only candidates who passed the pre-screen can be released for screening");
  if (!c.assignments.some((a) => a.stage === "cv_screening")) throw new Error("Assign a screener first");
  const cv = await getRedactedCv(candidateId);
  if (!cv || !cv.trim()) throw new Error("There's no redacted CV yet. Paste the CV text into the redacted copy first");
  await db.candidate.update({
    where: { id: candidateId },
    data: { status: SCREENING_STATUS, redactionReleasedAt: now, redactionReleasedBy: actor },
  });
  await audit("release_redacted", { candidateId, actor, detail: "Redacted CV released to the screener" });
}

// ---- Scoring ----

export type ScoreItem = { criterionId: string; value: number | null; comment?: string };

async function loadForAccess(candidateId: string) {
  return db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { assignments: true, role: true, cycle: true } });
}

/** A scorer saves a draft, or submits (which locks the score). */
export async function saveScore(
  viewer: Viewer,
  candidateId: string,
  stage: Stage,
  input: { items: ScoreItem[]; overallComment?: string; decision?: string; submit: boolean },
  now = new Date(),
) {
  const c = await loadForAccess(candidateId);
  if (!canScore(viewer, c, stage)) throw new Error("You aren't assigned to score this candidate");
  if (stage === "cv_screening" && c.status !== SCREENING_STATUS) throw new Error("This candidate isn't in CV screening");
  const existing = await db.score.findUnique({ where: { candidateId_userId_stage: { candidateId, userId: viewer.id, stage } } });
  if (existing?.submittedAt) throw new Error("Your score is locked. Only Kat can reopen it");

  const criteria = parseCriteria(c.role.criteriaJson)[stage] ?? [];
  const items = criteria.map((cr) => {
    const given = input.items.find((i) => i.criterionId === cr.id);
    const value = given?.value ?? null;
    if (value !== null && (!Number.isInteger(value) || value < 1 || value > cr.max)) {
      throw new Error(`${cr.name} must be scored 1–${cr.max}`);
    }
    return { criterionId: cr.id, value, comment: given?.comment?.trim() || undefined };
  });
  const decision = stage === "cv_screening" ? input.decision || null : null;

  if (input.submit) {
    const missing = criteria.filter((cr) => items.find((i) => i.criterionId === cr.id)!.value === null);
    if (missing.length) throw new Error(`Score every criterion before submitting (missing: ${missing.map((m) => m.name).join(", ")})`);
    if (stage === "cv_screening" && decision !== "interview" && decision !== "reject") {
      throw new Error("Choose interview or reject before submitting");
    }
  }

  const total = items.reduce((a, i) => a + (i.value ?? 0), 0);
  const data = {
    itemsJson: JSON.stringify(items),
    overallComment: input.overallComment?.trim() || null,
    total,
    maxTotal: maxTotal(criteria),
    decision,
    submittedAt: input.submit ? now : null,
  };
  const score = await db.score.upsert({
    where: { candidateId_userId_stage: { candidateId, userId: viewer.id, stage } },
    create: { candidateId, userId: viewer.id, stage, ...data },
    update: data,
  });
  const actor = `${viewer.name} <${viewer.email}>`;
  if (input.submit) {
    await audit("score_submit", { candidateId, actor, detail: `${stage}: ${total}/${data.maxTotal}${decision ? `, ${decision}` : ""}` });
    if (stage === "cv_screening") await applyScreeningDecision(candidateId, decision as "interview" | "reject", actor, false, now);
  }
  return score;
}

async function applyScreeningDecision(candidateId: string, decision: "interview" | "reject", actor: string, overridden: boolean, now: Date) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { cycle: true } });
  await db.candidate.update({
    where: { id: candidateId },
    data: {
      screeningDecision: decision,
      screeningDecisionBy: actor,
      screeningDecisionAt: now,
      screeningOverridden: overridden,
      status: decision === "reject" ? "Rejected" : SCREENING_STATUS,
      rejectedStage: decision === "reject" ? "CV screening" : null,
    },
  });
  if (decision === "reject") {
    const delay = parseSettings(c.cycle.settingsJson).rejectionEmailDelayHours;
    await scheduleEmail({ candidateId, template: "cvRejection", sendAfter: new Date(now.getTime() + delay * 3600_000) });
  } else {
    await cancelPending(candidateId, "cvRejection", actor);
  }
}

/** Kat overrides the screener's interview/reject decision. */
export async function overrideScreeningDecision(viewer: Viewer, candidateId: string, decision: "interview" | "reject", reason: string, now = new Date()) {
  const role = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, select: { roleId: true } });
  if (!isRoleManager(viewer, role.roleId)) throw new Error("Only Kat or the role owner can override");
  if (!reason.trim()) throw new Error("Give a reason for the override");
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId } });
  if (!c.screeningDecision) throw new Error("There's no screening decision to override yet");
  if (c.screeningDecision === decision) return;
  const actor = `${viewer.name} <${viewer.email}>`;
  await applyScreeningDecision(candidateId, decision, actor, true, now);
  await audit("override", { candidateId, actor, detail: `CV screening ${c.screeningDecision} → ${decision}: ${reason}` });
}

/** Kat reopens a locked score. Every reopen is logged. */
export async function reopenScore(viewer: Viewer, scoreId: string, reason: string, now = new Date()) {
  if (!canReopenScore(viewer)) throw new Error("Only Kat can reopen scores");
  if (!reason.trim()) throw new Error("Give a reason for reopening");
  const s = await db.score.findUniqueOrThrow({ where: { id: scoreId }, include: { user: true } });
  if (!s.submittedAt) return;
  const actor = `${viewer.name} <${viewer.email}>`;
  await db.score.update({ where: { id: scoreId }, data: { submittedAt: null, reopenedAt: now, reopenedBy: actor } });
  if (s.stage === "cv_screening") {
    // The decision goes with the score: back to screening, and any pending rejection is cancelled.
    await cancelPending(s.candidateId, "cvRejection", actor);
    await db.candidate.update({
      where: { id: s.candidateId },
      data: { status: SCREENING_STATUS, rejectedStage: null, screeningDecision: null, screeningDecisionBy: null, screeningDecisionAt: null, screeningOverridden: false },
    });
  }
  await audit("score_reopen", { candidateId: s.candidateId, actor, detail: `Reopened ${s.user.name}'s ${s.stage} score: ${reason}` });
}

/** What a CV screener sees: no name, contact details, universities or equal opportunities answers. */
export async function screenerView(viewer: Viewer, candidateId: string) {
  const c = await loadForAccess(candidateId);
  if (candidateView(viewer, c) !== "screener") return null;
  const questions = JSON.parse(c.role.questionsJson) as { id: string; text: string }[];
  const answers = JSON.parse(c.redactedAnswersJson ?? "{}") as Record<string, string>;
  const score = await db.score.findUnique({ where: { candidateId_userId_stage: { candidateId, userId: viewer.id, stage: "cv_screening" } } });
  await audit("view", { candidateId, actor: `${viewer.name} <${viewer.email}>`, detail: "Screener view (redacted)" });
  return {
    ref: candidateRef(c.id),
    roleTitle: c.role.title,
    redactedCv: (await getRedactedCv(candidateId)) ?? "",
    questions: questions.map((q) => ({ ...q, answer: answers[q.id] ?? "" })),
    criteria: parseCriteria(c.role.criteriaJson).cv_screening,
    score,
  };
}

/** A short, non-identifying reference shown to screeners instead of the name. */
export function candidateRef(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `C-${(h % 1679616).toString(36).toUpperCase().padStart(4, "0")}`;
}

export { MARK };
