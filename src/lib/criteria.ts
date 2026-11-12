// Scoring criteria per scorer slot. Defaults load into each job and are configurable per job.
// CV screening is from STL's "Pre-screen and screening criteria" document (adapted to the
// written questions). Round 1 and Round 2 criteria names and descriptors are PLACEHOLDERS
// until the scoring framework workbook is supplied; their structure (8 / 5 / 5 criteria,
// scored 1–4) follows the spec.

export type Criterion = {
  id: string;
  name: string;
  max: number;
  descriptors: Record<string, string>;
  group?: string;
  help?: string;
};

export type StageCriteria = Record<string, Criterion[]>;

const SKILL_SCALE = {
  "1": "Little to no evidence",
  "2": "Some evidence (1–2 evidenced instances)",
  "3": "Significant evidence (3+ evidenced instances)",
};
const SKILL_HELP = "A skill counts only if it is actively highlighted and evidenced, not inferred (e.g. don't assume research skills because they studied history).";
const skill = (id: string, name: string, examples: string): Criterion => ({
  id, name, max: 3, group: "Work experience & skills (from the CV)", descriptors: SKILL_SCALE, help: `Evidence: ${examples}. ${SKILL_HELP}`,
});

const placeholder = (prefix: string, n: number, group: string): Criterion[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${prefix}_${i + 1}`,
    name: `Criterion ${i + 1} (placeholder)`,
    max: 4,
    group,
    descriptors: { "1": "Weak", "2": "Developing", "3": "Good", "4": "Excellent" },
  }));

export const DEFAULT_CRITERIA: StageCriteria = {
  cv_screening: [
    skill("analysis", "Analysis", "spreadsheet modelling, conducting research and analysing findings, synthesising large quantities of information, quantitative analysis, problem solving"),
    skill("communication", "Communication", "public speaking, presenting, teaching, debating, writing skills, negotiation"),
    skill("teamwork", "Teamwork", "group project, sports team"),
    skill("initiative", "Initiative/leadership", "leadership position, project management, active role in uni society/sports team, started own business/society, organising an event"),
    {
      id: "writing", name: "Writing style", max: 4, group: "Written answers",
      descriptors: {
        "1": "Poorly written; major mistakes, or 3+ minor mistakes",
        "2": "Minor mistakes; generic answers; lacks fluency or poor flow",
        "3": "No mistakes and well written, but could be more concise or better structured",
        "4": "High level of concise written English, as needed for writing reports",
      },
    },
    {
      id: "customisation", name: "Customisation / consulting fit", max: 4, group: "Written answers",
      descriptors: {
        "1": "Refers to the wrong company or industry, or no attempt at customisation",
        "2": "Credible interest in one of: STL, the telecoms industry, strategy consulting",
        "3": "Credible interest in at least two of these",
        "4": "Credible interest in at least two, shown in depth (e.g. references a report, industry trends, good understanding of the company)",
      },
    },
  ],
  round1: placeholder("r1", 8, "Case study"),
  round2_presentation: placeholder("r2p", 5, "Presentation"),
  round2_director: placeholder("r2d", 5, "Director chat"),
};

export function parseCriteria(json: string): StageCriteria {
  return { ...DEFAULT_CRITERIA, ...(JSON.parse(json || "{}") as StageCriteria) };
}

export const maxTotal = (cs: Criterion[]) => cs.reduce((a, c) => a + c.max, 0);

/** Guidance bands, shown as reference only. */
export type Band = { label: string; min: number };
export const BANDS: Record<string, { max: number; bands: Band[] }> = {
  round1: { max: 32, bands: [{ label: "Strong recommend", min: 27 }, { label: "Recommend", min: 20 }, { label: "No hire", min: 0 }] },
  round2_presentation: { max: 20, bands: [{ label: "Strong recommend", min: 17 }, { label: "Recommend", min: 13 }, { label: "No hire", min: 0 }] },
  round2_director: { max: 20, bands: [{ label: "Strong recommend", min: 17 }, { label: "Recommend", min: 14 }, { label: "No hire", min: 0 }] },
  round2_combined: { max: 40, bands: [{ label: "Strong recommend", min: 34 }, { label: "Recommend", min: 27 }, { label: "No hire", min: 0 }] },
};

export function bandFor(key: string, total: number): string | null {
  const b = BANDS[key];
  return b ? b.bands.find((x) => total >= x.min)!.label : null;
}

export const DECISIONS = [
  { value: "reject", label: "Reject" },
  { value: "recommend", label: "Recommend" },
  { value: "strong_recommend", label: "Strong recommend" },
] as const;
export const decisionLabel = (d: string | null | undefined) => DECISIONS.find((x) => x.value === d)?.label ?? "—";
