// Permissions, in one place. Every user sees the same layout and navigation; these
// rules decide which records, fields and actions appear inside it.
//
// - Kat (admin): everything.
// - Hiring manager: Kat's rights for their own jobs, except equal opportunities data,
//   the audit log, legal holds and choosing hiring managers.
// - Screener: opens and scores only CV-screening candidates assigned to them.
// - Interviewer: opens and scores only Round 1 / Round 2 candidates assigned to them.
// - Everyone: sees every job, headline counts, and rankings under the visibility rules.

import type { Stage, StageKind } from "./stages";

export type Viewer = {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  canScreen: boolean;
  managedJobIds: string[];
};

export type AssignmentLite = { userId: string; stage: string; conflictFlaggedAt?: Date | null };

export const isJobManager = (v: Viewer, jobId: string) => v.isAdmin || v.managedJobIds.includes(jobId);

// ---- Top-level tabs ----
export const canSeeReports = (v: Viewer) => v.isAdmin || v.managedJobIds.length > 0;
export const canSeeHrInformation = (v: Viewer) => v.isAdmin || v.managedJobIds.length > 0;
/**
 * Candidates: search everyone by name and see their profile across jobs. Admins only, because a
 * name search would get round blind scoring (names hidden up to and including CV screening).
 */
export const canSeeCandidates = (v: Viewer) => v.isAdmin;

// ---- Kat-only ----
export const canSeeEqualOpportunities = (v: Viewer) => v.isAdmin;
export const canSeeAuditLog = (v: Viewer) => v.isAdmin;
export const canSetLegalHold = (v: Viewer) => v.isAdmin;
export const canChooseHiringManager = (v: Viewer) => v.isAdmin;
export const canCreateJobs = (v: Viewer) => v.isAdmin;
export const canReopenScore = (v: Viewer) => v.isAdmin;
export const canCorrectOrDeleteCandidate = (v: Viewer) => v.isAdmin;

/** All and Pre-screening: candidate rows for Kat and the hiring manager; counts for everyone else. */
export const canSeeCandidateRows = (v: Viewer, jobId: string, kind: StageKind) =>
  isJobManager(v, jobId) || (kind !== "all" && kind !== "prescreen");

/** Names are hidden up to and including CV screening, except from Kat and the hiring manager. */
export function identityRevealed(stages: Stage[], candidateStageKey: string): boolean {
  const idx = (k: string) => stages.findIndex((s) => s.key === k);
  const cv = stages.findIndex((s) => s.kind === "cv_screening");
  const pre = stages.findIndex((s) => s.kind === "prescreen");
  const boundary = cv >= 0 ? cv : pre;
  return idx(candidateStageKey) > boundary;
}

export const showName = (v: Viewer, jobId: string, stages: Stage[], candidateStageKey: string) =>
  isJobManager(v, jobId) || identityRevealed(stages, candidateStageKey);

const mine = (v: Viewer, assignments: AssignmentLite[], stagePrefix: string) =>
  assignments.filter((a) => a.userId === v.id && a.stage.startsWith(stagePrefix));

/**
 * Who can open a candidate's application in a scored stage. CV screening: the assigned screener,
 * once the redacted copy is released. Rounds: the assigned interviewers.
 */
export function canOpenApplication(
  v: Viewer,
  c: { roleId: string; redactionReleasedAt: Date | null; assignments: AssignmentLite[]; anonymisedAt?: Date | null },
  kind: StageKind,
): boolean {
  if (c.anonymisedAt) return false;
  if (isJobManager(v, c.roleId)) return true;
  if (kind === "cv_screening") return mine(v, c.assignments, "cv_screening").length > 0 && !!c.redactionReleasedAt;
  if (kind === "round1") return mine(v, c.assignments, "round1").length > 0;
  if (kind === "round2") return mine(v, c.assignments, "round2").length > 0;
  return false;
}

/** The scorer slot (assignment stage) this viewer can score, if any. Flagging a conflict removes it. */
export function scoringSlot(
  v: Viewer,
  c: { outcome: string; redactionReleasedAt: Date | null; assignments: AssignmentLite[] },
  kind: StageKind,
): string | null {
  if (c.outcome !== "active") return null;
  const prefix = kind === "round2" ? "round2" : kind;
  const a = mine(v, c.assignments, prefix).find((x) => !x.conflictFlaggedAt);
  if (!a) return null;
  if (kind === "cv_screening" && !c.redactionReleasedAt) return null;
  return a.stage;
}

export type ScoreVisibility = "all" | "own" | "progress_only";

/**
 * Score visibility for one candidate in a scored stage.
 * CV screening: everyone sees submitted scores live (with IDs).
 * Rounds: Kat and the hiring manager always; a scorer once they've submitted their own;
 * everyone once all scores for the round are in or scores are released early.
 */
export function scoreVisibility(
  v: Viewer,
  jobId: string,
  kind: StageKind,
  candidate: { assignments: AssignmentLite[]; scores: { userId: string; submittedAt: Date | null }[] },
  roundOpen: boolean,
): ScoreVisibility {
  if (kind === "cv_screening") return "all";
  if (isJobManager(v, jobId) || roundOpen) return "all";
  const assigned = candidate.assignments.some((a) => a.userId === v.id);
  if (assigned) return candidate.scores.some((s) => s.userId === v.id && s.submittedAt) ? "all" : "own";
  return "progress_only";
}

/**
 * A candidate's emails for this job (both directions, including interview invites): Kat, the hiring
 * manager, and the interviewers on the candidate's panel (Round 1 or Round 2). Never other jobs' emails.
 */
export const canSeeCorrespondence = (v: Viewer, c: { roleId: string; assignments: AssignmentLite[]; anonymisedAt?: Date | null }) =>
  !c.anonymisedAt && (isJobManager(v, c.roleId) || c.assignments.some((a) => a.userId === v.id && a.stage.startsWith("round") && !a.conflictFlaggedAt));

/**
 * Calendar tab: Kat and hiring managers (who organise interviews) see every colleague's calendar,
 * with Private entries hidden; everyone else sees only their own.
 */
export const canSeeStaffCalendar = (v: Viewer) => v.isAdmin || v.managedJobIds.length > 0;

export const canReleaseScores = (v: Viewer, jobId: string) => isJobManager(v, jobId);
