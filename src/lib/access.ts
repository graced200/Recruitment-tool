// Access rules, in one place. Pure functions: pass in who is looking and what at.
//
// - Kat (admin) sees everything, including equal opportunities answers.
// - A role owner sees everything for their role, except equal opportunities answers.
// - A CV screener sees only the redacted CV and written answers of candidates
//   assigned to them, once Kat has released the redacted copy.
// - Interviewers see their round's view of assigned candidates (phases 3–4).
// - Candidates rejected at pre-screen are visible to Kat and the role owner only.
// - Nobody sees anything about roles they aren't part of.

export type Viewer = {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  ownedRoleIds: string[];
};

export type Stage = "cv_screening" | "round1" | "round2_presentation" | "round2_director";

export type CandidateForAccess = {
  id: string;
  roleId: string;
  status: string;
  rejectedStage: string | null;
  redactionReleasedAt: Date | null;
  assignments: { userId: string; stage: string }[];
};

/** What a viewer may see of a candidate. */
export type CandidateView = "full" | "screener" | "interviewer" | "none";

export const isRoleManager = (v: Viewer, roleId: string) => v.isAdmin || v.ownedRoleIds.includes(roleId);

export function candidateView(v: Viewer, c: CandidateForAccess): CandidateView {
  if (isRoleManager(v, c.roleId)) return "full";
  if (c.status === "Rejected" && c.rejectedStage === "Pre-screen") return "none";
  const mine = c.assignments.filter((a) => a.userId === v.id).map((a) => a.stage);
  if (mine.some((s) => s !== "cv_screening")) return "interviewer";
  if (mine.includes("cv_screening") && c.redactionReleasedAt) return "screener";
  return "none";
}

/** Equal opportunities answers: Kat only. */
export const canSeeEqualOpportunities = (v: Viewer) => v.isAdmin;

/** The original (unredacted) CV: Kat and the role owner. */
export const canSeeOriginalCv = (v: Viewer, c: CandidateForAccess) => isRoleManager(v, c.roleId);

export const canScore = (v: Viewer, c: CandidateForAccess, stage: Stage) =>
  c.assignments.some((a) => a.userId === v.id && a.stage === stage) &&
  (stage !== "cv_screening" || c.redactionReleasedAt !== null);

/**
 * Blind scoring: a scorer sees other scores for a stage only after submitting their
 * own, and everyone on the role sees them once every score for the stage is in.
 */
export function canSeeOtherScores(
  v: Viewer,
  c: CandidateForAccess,
  stageScores: { userId: string; submittedAt: Date | null }[],
  stageAssigneeIds: string[],
): boolean {
  const allIn = stageAssigneeIds.length > 0 && stageAssigneeIds.every((id) => stageScores.some((s) => s.userId === id && s.submittedAt));
  if (allIn) return isRoleManager(v, c.roleId) || c.assignments.some((a) => a.userId === v.id);
  if (v.isAdmin) return true;
  return stageScores.some((s) => s.userId === v.id && s.submittedAt);
}

/** Reopening a locked score: Kat only. */
export const canReopenScore = (v: Viewer) => v.isAdmin;

/** The admin area (queue, records, setup) is for Kat and role owners. */
export const canUseAdminArea = (v: Viewer) => v.isAdmin || v.ownedRoleIds.length > 0;
