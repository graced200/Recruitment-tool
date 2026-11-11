// Scoring criteria per stage. Defaults load into each role and can be edited per role.
//
// PLACEHOLDER: names and descriptors should come from "Graduate Consultant scoring
// framework.xlsx", which hasn't been supplied. The structure (4 CV skills scored 1–3,
// writing and fit scored 1–4, total 20) is from the spec; the wording is not.

export type Criterion = {
  id: string;
  name: string;
  max: number; // scores run 1..max
  descriptors: Record<string, string>; // "1".."max" -> what that score means
  group?: string;
};

export type StageCriteria = Record<string, Criterion[]>;

const cvSkill = (id: string, name: string, d: [string, string, string]): Criterion => ({
  id, name, max: 3, group: "CV skills", descriptors: { "1": d[0], "2": d[1], "3": d[2] },
});

export const DEFAULT_CRITERIA: StageCriteria = {
  cv_screening: [
    cvSkill("cv_analytical", "Analytical and quantitative ability", [
      "Little evidence of analytical or numerical work",
      "Some evidence, e.g. analytical modules or projects",
      "Strong, specific evidence of analytical achievement",
    ]),
    cvSkill("cv_experience", "Relevant experience", [
      "No work or project experience described",
      "Some work experience, with limited detail on contribution",
      "Clear experience with specific, relevant contributions",
    ]),
    cvSkill("cv_interest", "Interest in technology and telecoms", [
      "No sign of interest in the sector",
      "General interest in technology or business",
      "Clear, sustained interest shown through activities or study",
    ]),
    cvSkill("cv_initiative", "Initiative and responsibility", [
      "No examples of taking initiative",
      "Some examples, e.g. society roles or self-started projects",
      "Strong examples of leading, organising or creating something",
    ]),
    {
      id: "writing", name: "Writing", max: 4, group: "Written answers",
      descriptors: {
        "1": "Unclear or poorly structured; frequent errors",
        "2": "Understandable but loosely structured",
        "3": "Clear, well structured and concise",
        "4": "Exceptionally clear, engaging and precise",
      },
    },
    {
      id: "fit", name: "Fit", max: 4, group: "Written answers",
      descriptors: {
        "1": "Little connection between motivation and the role",
        "2": "Some motivation, mostly generic",
        "3": "Specific motivation, linked to their own experience",
        "4": "Compelling, well-evidenced motivation and curiosity",
      },
    },
  ],
};

export function parseCriteria(json: string): StageCriteria {
  return { ...DEFAULT_CRITERIA, ...(JSON.parse(json || "{}") as StageCriteria) };
}

export const maxTotal = (cs: Criterion[]) => cs.reduce((a, c) => a + c.max, 0);
