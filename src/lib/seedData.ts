// Seed data for development and tests: the Graduate Consultant 2027 role, its cycle
// settings, and three made-up demo candidates. No real candidate data, ever.
import { db } from "./db";
import { DEFAULT_CYCLE_SETTINGS, DEFAULT_QUESTIONS } from "./settings";
import { DEFAULT_TEMPLATES } from "./mail/templates";
import { SEED_UNIVERSITIES } from "./universities";
import { submitApplication } from "./applications";

export const GC_SLUG = "graduate-consultant-2027";

export async function seedGraduateConsultantRole() {
  const role = await db.role.create({
    data: {
      slug: GC_SLUG,
      title: "Graduate Consultant",
      location: "London (Highbury & Islington)",
      salaryText: "£40,000 + performance bonus",
      roleOwner: "Hiring manager",
      questionsJson: JSON.stringify(DEFAULT_QUESTIONS),
      templatesJson: JSON.stringify(DEFAULT_TEMPLATES),
    },
  });
  await db.cycle.create({
    data: {
      roleId: role.id,
      kickOffDate: "2027-01-11",
      closeDate: "2027-02-01",
      settingsJson: JSON.stringify(DEFAULT_CYCLE_SETTINGS),
      universitiesJson: JSON.stringify(SEED_UNIVERSITIES),
      rankingEditions: "Complete University Guide 2027; QS World University Rankings 2027 (partial, unverified)",
    },
  });
  return role;
}

/** Made-up text of a given length, for demo written answers. */
export function filler(words: number): string {
  const src =
    "I have always enjoyed working out how new technology changes the way businesses compete and serve their customers, and my studies gave me the tools to analyse those changes with care.".split(" ");
  return Array.from({ length: words }, (_, i) => src[i % src.length]).join(" ");
}

/** A tiny but genuine PDF, used as a demo CV. */
export function demoPdf(name: string): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\n% Demo CV for ${name} (made-up candidate)\ntrailer<</Root 1 0 R>>\n%%EOF\n`,
    "latin1",
  );
}

export function demoApplication(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    firstName: "Demo",
    lastName: "Candidate",
    email: "demo.candidate@example.com",
    phone: "07700 900123",
    linkedIn: "",
    source: "STL website",
    rightToWork: "yes",
    needsSponsorship: "no",
    startMonth: "2027-04",
    fdUniversity: "University of Bristol",
    fdCountry: "United Kingdom",
    fdSubject: "Economics",
    fdGrade: "2:1",
    fdStatus: "predicted",
    hasMasters: "no",
    answers: { q1: filler(220), q2: filler(260) },
    eo: {},
    declAccurate: true,
    declPrivacy: true,
    ...overrides,
  };
}

export const DEMO_CANDIDATES = {
  pass: demoApplication({
    firstName: "Amira",
    lastName: "Shah",
    email: "amira.shah@example.com",
    fdUniversity: "University of Leicester",
    fdSubject: "Mathematics",
    fdGrade: "2:1",
    fdStatus: "achieved",
    hasMasters: "yes",
    mUniversity: "London School of Economics and Political Science",
    mSubject: "Management",
    mGrade: "Merit",
    mPredicted: "predicted",
    startMonth: "2027-03",
    eo: { gender: "Woman", disability: "No" },
  }),
  reject: demoApplication({
    firstName: "Tom",
    lastName: "Reed",
    email: "tom.reed@example.com",
    fdUniversity: "University of Manchester",
    fdSubject: "History",
    fdGrade: "2:2",
    fdStatus: "achieved",
    startMonth: "2027-09",
  }),
  review: demoApplication({
    firstName: "Camille",
    lastName: "Durand",
    email: "camille.durand@example.com",
    fdUniversity: "Sciences Po",
    fdCountry: "France",
    fdSubject: "Political Science",
    fdGrade: "International",
    fdInternationalGrade: "15.2/20",
    fdStatus: "achieved",
    needsSponsorship: "yes",
    startMonth: "2027-04",
  }),
};

export async function seedDemoCandidates(now = new Date()) {
  const out: Record<string, Awaited<ReturnType<typeof submitApplication>>> = {};
  for (const [k, app] of Object.entries(DEMO_CANDIDATES)) {
    out[k] = await submitApplication(
      GC_SLUG,
      app,
      { fileName: `${app.firstName}-${app.lastName}-CV.pdf`, data: demoPdf(`${app.firstName} ${app.lastName}`) },
      now,
    );
  }
  return out;
}
