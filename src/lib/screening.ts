// Redaction check, assigning screeners and interviewers, scoring, conflicts of interest,
// releasing scores, and the rankings view.
import { db } from "./db";
import { audit } from "./audit";
import { extractCvText, redactText, MARK, type RedactionTerms } from "./redaction";
import { readDecrypted, storeEncrypted } from "./storage";
import type { University } from "./universities";
import {
  canReopenScore, canReleaseScores, isJobManager, scoreVisibility, scoringSlot, showName, type Viewer,
} from "./access";
import { BANDS, bandFor, maxTotal, parseCriteria, type Criterion } from "./criteria";
import { candidateLabel, parseStages, SCORER_SLOTS, stageByKey, type StageKind } from "./stages";
import { alertAdmins, sendStaffEmail } from "./mail/staff";

const actorOf = (v: Viewer) => `${v.name} <${v.email}>`;

type App = { firstDegree: { university: string }; masters: { university: string } | null; answers: Record<string, string> };

// ---- Redaction ----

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

/** Runs on upload. Returns false if the CV's text couldn't be extracted (scanned PDF, old .doc). */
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

async function requireManager(v: Viewer, candidateId: string) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { role: true, assignments: true } });
  if (!isJobManager(v, c.roleId)) throw new Error("Only Kat or this job's hiring manager can do that");
  return c;
}

export async function saveRedaction(v: Viewer, candidateId: string, cvText: string, answers: Record<string, string>) {
  const c = await requireManager(v, candidateId);
  await assertNotScored(candidateId);
  await setRedactedCv(candidateId, cvText);
  await db.candidate.update({ where: { id: candidateId }, data: { redactedAnswersJson: JSON.stringify(answers) } });
  await audit("redaction_edit", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: "Edited the redacted CV and answers" });
}

/** Redact a word or phrase everywhere, or (with no phrase) rerun automatic redaction on the answers. */
export async function redactEverywhere(v: Viewer, candidateId: string, extra: string[]) {
  const c = await requireManager(v, candidateId);
  await assertNotScored(candidateId);
  const terms = await termsFor(candidateId);
  const cv = await getRedactedCv(candidateId);
  if (cv !== null) await setRedactedCv(candidateId, redactText(cv, terms, extra).text);
  const answers = JSON.parse(c.redactedAnswersJson ?? "{}") as Record<string, string>;
  const redacted = Object.fromEntries(Object.entries(answers).map(([k, val]) => [k, redactText(val, terms, extra).text]));
  await db.candidate.update({ where: { id: candidateId }, data: { redactedAnswersJson: JSON.stringify(redacted) } });
  await audit("redaction_edit", {
    candidateId, roleId: c.roleId, actor: actorOf(v),
    detail: extra.length ? `Redacted "${extra.join('", "')}" everywhere` : "Applied automatic redaction to the written answers",
  });
}

/** Kat or the hiring manager has checked the redacted copy: the assigned screener can now open it. */
export async function releaseToScreener(v: Viewer, candidateId: string, now = new Date()) {
  const c = await requireManager(v, candidateId);
  const kind = stageByKey(parseStages(c.role.stagesJson), c.stage)?.kind;
  if (kind !== "cv_screening") throw new Error("This candidate isn't in CV screening");
  if (!c.assignments.some((a) => a.stage === "cv_screening" && !a.conflictFlaggedAt)) throw new Error("Assign a screener first");
  const cv = await getRedactedCv(candidateId);
  if (!cv || !cv.trim()) throw new Error("There's no redacted CV yet. Paste the CV text into the redacted copy first");
  await db.candidate.update({ where: { id: candidateId }, data: { redactionReleasedAt: now, redactionReleasedBy: actorOf(v) } });
  await audit("release_redacted", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: "Redacted application released to the screener" });
}

// ---- Assigning screeners and interviewers ----

const SLOT_STAGE_KIND: Record<string, StageKind> = {
  cv_screening: "cv_screening",
  round1: "round1",
  round2_presentation: "round2",
  round2_director: "round2",
};

export const SLOT_LABEL: Record<string, string> = {
  cv_screening: "Screener",
  round1: "Round 1 interviewers",
  round2_presentation: "Presentation scorers",
  round2_director: "Director",
};

export const slotSize = (slot: string) =>
  Object.values(SCORER_SLOTS).flat().find((s) => s!.stage === slot)?.count ?? 0;

/**
 * Set who scores a candidate in one slot. People who've already submitted stay; anyone removed
 * loses their draft. Reassigning after a conflict works the same way.
 */
export async function assignSlot(v: Viewer, candidateId: string, slot: string, userIds: string[]) {
  const c = await requireManager(v, candidateId);
  const kind = stageByKey(parseStages(c.role.stagesJson), c.stage)?.kind;
  if (!SLOT_STAGE_KIND[slot] || SLOT_STAGE_KIND[slot] !== kind) throw new Error("The candidate isn't in that stage");
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length > slotSize(slot)) throw new Error(`${SLOT_LABEL[slot]}: at most ${slotSize(slot)}`);
  const users = await db.user.findMany({ where: { id: { in: ids } } });
  if (users.some((u) => !u.active)) throw new Error("One of those people no longer has access");
  if (slot === "cv_screening" && users.some((u) => !u.canScreen)) throw new Error("That person doesn't have permission to screen CVs");

  const current = c.assignments.filter((a) => a.stage === slot);
  const submitted = await db.score.findMany({ where: { candidateId, stage: slot, submittedAt: { not: null } } });
  for (const a of current) {
    if (ids.includes(a.userId) && !a.conflictFlaggedAt) continue;
    if (submitted.some((s) => s.userId === a.userId)) throw new Error("Someone who has already submitted a score can't be removed. Reopen their score first");
    await db.score.deleteMany({ where: { candidateId, stage: slot, userId: a.userId } });
    await db.assignment.delete({ where: { id: a.id } });
  }
  const remaining = current.filter((a) => ids.includes(a.userId) && !a.conflictFlaggedAt).map((a) => a.userId);
  for (const id of ids) {
    if (remaining.includes(id)) continue;
    await db.assignment.create({ data: { candidateId, userId: id, stage: slot } });
    const u = users.find((x) => x.id === id)!;
    const prefs = JSON.parse(u.settingsJson || "{}") as { notifyOnAssignment?: boolean };
    if (prefs.notifyOnAssignment !== false) {
      await sendStaffEmail(u.email, `New ${SLOT_LABEL[slot].toLowerCase()} assignment: ${c.role.title}`,
        `Hello ${u.name},\n\nYou've been assigned to score a candidate (${candidateLabel(c.number)}) for ${c.role.title}. Open the recruitment tool to see it.`);
    }
  }
  await audit("assign", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: `${SLOT_LABEL[slot]}: ${users.map((u) => u.name).join(", ") || "none"}` });
}

/** A scorer flags a conflict of interest before submitting. They stop scoring and Kat is alerted. */
export async function flagConflict(v: Viewer, candidateId: string, note: string, now = new Date()) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { role: true, assignments: true } });
  const mine = c.assignments.filter((a) => a.userId === v.id && !a.conflictFlaggedAt);
  if (!mine.length) throw new Error("You aren't assigned to this candidate");
  for (const a of mine) {
    const s = await db.score.findUnique({ where: { candidateId_userId_stage: { candidateId, userId: v.id, stage: a.stage } } });
    if (s?.submittedAt) throw new Error("You've already submitted your score, so you can't flag a conflict now");
    await db.score.deleteMany({ where: { candidateId, userId: v.id, stage: a.stage } });
    await db.assignment.update({ where: { id: a.id }, data: { conflictFlaggedAt: now, conflictNote: note.trim() || null } });
  }
  await audit("conflict_flag", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: note.trim() || "No note" });
  await alertAdmins(`Conflict of interest flagged: ${c.role.title}`,
    `${v.name} has flagged a conflict of interest for ${candidateLabel(c.number)} (${c.role.title}) and has stopped scoring them. Please reassign them in the recruitment tool.${note.trim() ? `\n\nNote: ${note.trim()}` : ""}`);
}

// ---- Scoring ----

export type ScoreItem = { criterionId: string; value: number | null; comment?: string };

export async function saveScore(
  v: Viewer,
  candidateId: string,
  input: { items: ScoreItem[]; overallComment?: string; decision?: string; submit: boolean },
  now = new Date(),
) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { assignments: true, role: true } });
  const kind = stageByKey(parseStages(c.role.stagesJson), c.stage)?.kind;
  if (!kind) throw new Error("Unknown stage");
  const slot = scoringSlot(v, c, kind);
  if (!slot) throw new Error("You aren't assigned to score this candidate at this stage");
  const existing = await db.score.findUnique({ where: { candidateId_userId_stage: { candidateId, userId: v.id, stage: slot } } });
  if (existing?.submittedAt) throw new Error("Your score is locked. Only Kat can reopen it");

  const criteria = parseCriteria(c.role.criteriaJson)[slot] ?? [];
  const items = criteria.map((cr) => {
    const given = input.items.find((i) => i.criterionId === cr.id);
    const value = given?.value ?? null;
    if (value !== null && (!Number.isInteger(value) || value < 1 || value > cr.max)) throw new Error(`${cr.name} must be scored 1–${cr.max}`);
    return { criterionId: cr.id, value, comment: given?.comment?.trim() || undefined };
  });
  const decision = input.decision || null;
  if (decision && !["reject", "recommend", "strong_recommend"].includes(decision)) throw new Error("Unknown decision");
  if (input.submit) {
    const missing = criteria.filter((cr) => items.find((i) => i.criterionId === cr.id)!.value === null);
    if (missing.length) throw new Error(`Score every criterion before submitting (missing: ${missing.map((m) => m.name).join(", ")})`);
    if (!decision) throw new Error("Choose Reject, Recommend or Strong recommend before submitting");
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
    where: { candidateId_userId_stage: { candidateId, userId: v.id, stage: slot } },
    create: { candidateId, userId: v.id, stage: slot, ...data },
    update: data,
  });
  if (input.submit) await audit("score_submit", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: `${slot}: ${total}/${data.maxTotal}, ${decision}` });
  return score;
}

export async function reopenScore(v: Viewer, scoreId: string, reason: string, now = new Date()) {
  if (!canReopenScore(v)) throw new Error("Only Kat can reopen scores");
  if (!reason.trim()) throw new Error("Give a reason for reopening");
  const s = await db.score.findUniqueOrThrow({ where: { id: scoreId }, include: { user: true, candidate: true } });
  if (!s.submittedAt) return;
  await db.score.update({ where: { id: scoreId }, data: { submittedAt: null, reopenedAt: now, reopenedBy: actorOf(v) } });
  await audit("score_reopen", { candidateId: s.candidateId, roleId: s.candidate.roleId, actor: actorOf(v), detail: `Reopened ${s.user.name}'s ${s.stage} score: ${reason}` });
}

// ---- Round status and early release ----

export async function releaseScores(v: Viewer, jobId: string, stageKey: string) {
  if (!canReleaseScores(v, jobId)) throw new Error("Only Kat or this job's hiring manager can release scores");
  const job = await db.role.findUniqueOrThrow({ where: { id: jobId } });
  const stage = stageByKey(parseStages(job.stagesJson), stageKey);
  if (stage?.kind !== "round1" && stage?.kind !== "round2") throw new Error("Scores can only be released for Round 1 or Round 2");
  await db.scoreRelease.upsert({ where: { roleId_stage: { roleId: jobId, stage: stageKey } }, create: { roleId: jobId, stage: stageKey, releasedBy: actorOf(v) }, update: {} });
  await audit("release_scores", { roleId: jobId, actor: actorOf(v), detail: `${job.title}: ${stage.name} scores released early` });
}

type CandidateForRanking = {
  id: string; number: number; firstName: string; lastName: string; stage: string; outcome: string; roleId: string;
  redactionReleasedAt: Date | null;
  assignments: { userId: string; stage: string; conflictFlaggedAt: Date | null; user: { name: string } }[];
  scores: { id: string; userId: string; stage: string; total: number; maxTotal: number; decision: string | null; overallComment: string | null; itemsJson: string; submittedAt: Date | null; user: { name: string } }[];
};

/** Fully scored: every scorer slot filled and submitted. */
export function isFullyScored(kind: StageKind, c: Pick<CandidateForRanking, "scores">): boolean {
  const slots = SCORER_SLOTS[kind] ?? [];
  return slots.every((sl) => c.scores.filter((s) => s.stage === sl.stage && s.submittedAt).length >= sl.count);
}

export type RankingRow = {
  candidateId: string;
  label: string;
  visibility: "all" | "own" | "progress_only";
  scores: { id: string; slot: string; scorer: string; total: number; maxTotal: number; decision: string | null; comment: string | null; items: { criterionId: string; value: number | null; comment?: string }[]; submitted: boolean; mine: boolean }[];
  summary: { label: string; value: string; band?: string | null }[];
  sortValue: number | null;
  fullyScored: boolean;
};

/** The rankings view for one scored stage, filtered to what this viewer may see. */
export async function rankings(v: Viewer, jobId: string, stageKey: string) {
  const job = await db.role.findUniqueOrThrow({ where: { id: jobId }, include: { releases: true } });
  const stages = parseStages(job.stagesJson);
  const stage = stageByKey(stages, stageKey)!;
  const kind = stage.kind;
  const candidates = (await db.candidate.findMany({
    where: { roleId: jobId, stage: stageKey, outcome: { in: ["active", "on_hold"] }, anonymisedAt: null },
    include: {
      assignments: { include: { user: { select: { name: true } } } },
      scores: { where: { stage: { startsWith: kind === "round2" ? "round2" : kind } }, include: { user: { select: { name: true } } } },
    },
    orderBy: { number: "asc" },
  })) as CandidateForRanking[];

  const fully = candidates.filter((c) => isFullyScored(kind, c)).length;
  const release = job.releases.find((r) => r.stage === stageKey) ?? null;
  const allIn = candidates.length > 0 && fully === candidates.length;
  const roundOpen = kind === "cv_screening" || allIn || !!release;
  const criteria = parseCriteria(job.criteriaJson);

  const rows: RankingRow[] = candidates.map((c) => {
    const visibility = scoreVisibility(v, jobId, kind, c, roundOpen);
    const visible = c.scores.filter((s) => (visibility === "all" ? !!s.submittedAt || s.userId === v.id : visibility === "own" && s.userId === v.id));
    const submitted = (slot: string) => c.scores.filter((s) => s.stage === slot && s.submittedAt);
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    let summary: RankingRow["summary"] = [];
    let sortValue: number | null = null;
    if (visibility === "all") {
      if (kind === "cv_screening") {
        const s = submitted("cv_screening")[0];
        if (s) {
          const items = JSON.parse(s.itemsJson) as { criterionId: string; value: number }[];
          const skills = items.filter((i) => criteria.cv_screening.find((cr) => cr.id === i.criterionId)?.max === 3).reduce((a, i) => a + (i.value ?? 0), 0);
          const get = (id: string) => items.find((i) => i.criterionId === id)?.value ?? 0;
          summary = [
            { label: "Total", value: `${s.total} / ${s.maxTotal}` },
            { label: "Work experience & skills", value: `${skills} / 12` },
            { label: "Writing style", value: `${get("writing")} / 4` },
            { label: "Customisation / fit", value: `${get("customisation")} / 4` },
          ];
          sortValue = s.total;
        }
      } else if (kind === "round1") {
        const a = avg(submitted("round1").map((s) => s.total));
        if (a !== null) {
          summary = [{ label: "Average", value: `${a.toFixed(1)} / 32`, band: bandFor("round1", a) }];
          sortValue = a;
        }
      } else if (kind === "round2") {
        const p = avg(submitted("round2_presentation").map((s) => s.total));
        const d = avg(submitted("round2_director").map((s) => s.total));
        if (p !== null) summary.push({ label: "Presentation (avg)", value: `${p.toFixed(1)} / 20`, band: bandFor("round2_presentation", p) });
        if (d !== null) summary.push({ label: "Director chat", value: `${d} / 20`, band: bandFor("round2_director", d) });
        if (p !== null && d !== null) {
          summary.unshift({ label: "Combined", value: `${(p + d).toFixed(1)} / 40`, band: bandFor("round2_combined", p + d) });
          sortValue = p + d;
        }
      }
    }
    return {
      candidateId: c.id,
      label: showName(v, jobId, stages, c.stage) ? `${c.firstName} ${c.lastName}` : candidateLabel(c.number),
      visibility,
      scores: visible.map((s) => ({
        id: s.id, slot: s.stage, scorer: s.user.name, total: s.total, maxTotal: s.maxTotal, decision: s.decision, comment: s.overallComment,
        items: JSON.parse(s.itemsJson), submitted: !!s.submittedAt, mine: s.userId === v.id,
      })),
      summary,
      sortValue,
      fullyScored: isFullyScored(kind, c),
    };
  });
  rows.sort((a, b) => (b.sortValue ?? -1) - (a.sortValue ?? -1));
  return { kind, stage, rows, fully, total: candidates.length, allIn, release, roundOpen, criteria: criteria as Record<string, Criterion[]>, bands: BANDS };
}

export { MARK };
