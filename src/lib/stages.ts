// Recruitment stages are configurable per job. Each stage has a kind that decides
// how its tab behaves; "custom" stages are a simple list with Progress / Reject.

export type StageKind = "all" | "prescreen" | "cv_screening" | "round1" | "round2" | "offer" | "custom";
export type Stage = { key: string; name: string; kind: StageKind };

export const STAGE_KINDS: { kind: StageKind; label: string; unique: boolean }[] = [
  { kind: "all", label: "All applicants", unique: true },
  { kind: "prescreen", label: "Pre-screening", unique: true },
  { kind: "cv_screening", label: "CV screening (scored)", unique: true },
  { kind: "round1", label: "Round 1 interview (scored)", unique: true },
  { kind: "round2", label: "Round 2 final (scored)", unique: true },
  { kind: "offer", label: "Offer", unique: true },
  { kind: "custom", label: "Other step (list only)", unique: false },
];

export const GRADUATE_CONSULTANT_STAGES: Stage[] = [
  { key: "all", name: "All", kind: "all" },
  { key: "prescreen", name: "Pre-screening", kind: "prescreen" },
  { key: "cv_screening", name: "CV screening", kind: "cv_screening" },
  { key: "round1", name: "Round 1 (case study)", kind: "round1" },
  { key: "round2", name: "Round 2 (final)", kind: "round2" },
  { key: "offer", name: "Offer", kind: "offer" },
];

export const JOB_STATUSES = ["Open", "Interviewing", "Closed", "Archived"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export function parseStages(json: string): Stage[] {
  const s = JSON.parse(json || "[]") as Stage[];
  return s.length ? s : GRADUATE_CONSULTANT_STAGES;
}

/** Stages candidates actually sit in (everything except the "All" view). */
export const pipelineStages = (stages: Stage[]) => stages.filter((s) => s.kind !== "all");

export function nextStage(stages: Stage[], key: string): Stage | null {
  const p = pipelineStages(stages);
  const i = p.findIndex((s) => s.key === key);
  return i >= 0 && i < p.length - 1 ? p[i + 1] : null;
}

export const stageByKey = (stages: Stage[], key: string) => stages.find((s) => s.key === key);

export function validateStages(stages: Stage[]): string | null {
  if (!stages.length) return "Add at least one stage";
  if (stages.some((s) => !s.name.trim())) return "Every stage needs a name";
  for (const k of STAGE_KINDS.filter((k) => k.unique)) {
    if (stages.filter((s) => s.kind === k.kind).length > 1) return `Only one "${k.label}" stage per job`;
  }
  if (!stages.some((s) => s.kind === "prescreen")) return "Every job needs a Pre-screening stage (applications start there)";
  const keys = stages.map((s) => s.key);
  if (new Set(keys).size !== keys.length) return "Stage keys must be unique";
  return null;
}

/** Scored stages and the scorer slots each candidate needs to be "fully scored". */
export const SCORER_SLOTS: Partial<Record<StageKind, { stage: string; count: number; label: string }[]>> = {
  cv_screening: [{ stage: "cv_screening", count: 1, label: "Screener" }],
  round1: [{ stage: "round1", count: 2, label: "Interviewer" }],
  round2: [
    { stage: "round2_presentation", count: 2, label: "Presentation scorer" },
    { stage: "round2_director", count: 1, label: "Director" },
  ],
};

export const isScoredKind = (k: StageKind) => k === "cv_screening" || k === "round1" || k === "round2";

export const OUTCOME_LABEL: Record<string, string> = {
  active: "Active",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  withdrawn_no_response: "Withdrawn – no response",
  on_hold: "On hold",
  offer_declined: "Offer declined",
  hired: "Moved to SafeHR",
};

export const PRESCREEN_STATE_LABEL: Record<string, string> = {
  pending_auto_reject: "Pending auto-rejection",
  held: "Held for review",
  awaiting_manual: "Awaiting manual check",
  passed: "Passed",
  rejected: "Rejected",
};

/** "Candidate 014" */
export const candidateLabel = (n: number) => `Candidate ${String(n).padStart(3, "0")}`;
