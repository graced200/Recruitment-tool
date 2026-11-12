export const SOURCE_OPTIONS = [
  "University careers website",
  "STL website",
  "LinkedIn",
  "University inclusion mailing list",
  "Referral from someone at STL",
  "Other",
] as const;

export const FIRST_DEGREE_GRADES = [
  { value: "First", label: "First" },
  { value: "2:1", label: "2:1" },
  { value: "2:2", label: "2:2" },
  { value: "Third", label: "Third" },
  { value: "GPA", label: "GPA (score and scale)" },
  { value: "International", label: "Other international grade" },
  { value: "NotStated", label: "Not stated" },
] as const;

export const MASTERS_GRADES = [
  { value: "Distinction", label: "Distinction" },
  { value: "Merit", label: "Merit" },
  { value: "Pass", label: "Pass" },
  { value: "International", label: "Other international grade" },
] as const;

export const PREFER_NOT = "Prefer not to say";

// PLACEHOLDER: the spec says to keep "Kat's current set, kept as is". Those exact
// options weren't supplied, so these follow common UK practice. Replace with Kat's set.
export const EO_QUESTIONS: { id: string; label: string; options: string[] }[] = [
  { id: "gender", label: "Gender", options: ["Woman", "Man", "Non-binary", "I use another term", PREFER_NOT] },
  {
    id: "ethnicity",
    label: "Ethnicity",
    options: [
      "Asian or Asian British",
      "Black, Black British, Caribbean or African",
      "Mixed or multiple ethnic groups",
      "White",
      "Other ethnic group",
      PREFER_NOT,
    ],
  },
  { id: "disability", label: "Do you consider yourself to have a disability?", options: ["Yes", "No", PREFER_NOT] },
  {
    id: "religion",
    label: "Religion or belief",
    options: ["No religion", "Buddhist", "Christian", "Hindu", "Jewish", "Muslim", "Sikh", "Any other religion or belief", PREFER_NOT],
  },
  {
    id: "sexualOrientation",
    label: "Sexual orientation",
    options: ["Bisexual", "Gay or lesbian", "Heterosexual or straight", "Other sexual orientation", PREFER_NOT],
  },
  { id: "caring", label: "Do you have caring responsibilities?", options: ["Yes", "No", PREFER_NOT] },
  {
    id: "schoolType",
    label: "What type of school did you mainly attend between the ages of 11 and 16?",
    options: [
      "State-run or state-funded school, non-selective",
      "State-run or state-funded school, selective on academic, faith or other grounds",
      "Independent or fee-paying school",
      "Independent or fee-paying school, with a bursary covering 90% or more of fees",
      "Attended school outside the UK",
      "I don't know",
      PREFER_NOT,
    ],
  },
];

export const CV_MAX_BYTES = 5 * 1024 * 1024;
export const CV_ACCEPT = ".pdf,.doc,.docx";
