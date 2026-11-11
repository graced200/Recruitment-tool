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

/** A genuine one-page PDF containing the given lines of text. */
export function textPdf(lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/[\\()]/g, (m) => `\\${m}`).replace(/[^\x20-\x7e]/g, "?");
  const stream = `BT /F1 10 Tf 14 TL 50 800 Td ${lines.map((l) => `(${esc(l)}) Tj T*`).join(" ")} ET`;
  const objs = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>",
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    `<</Length ${stream.length}>>stream\n${stream}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** A made-up CV for a demo candidate, with the details redaction should catch. */
export function demoCv(app: Record<string, unknown>): Buffer {
  const a = app as Record<string, string>;
  return textPdf([
    `${a.firstName} ${a.lastName}`,
    `12 Example Road, London N5 1AA`,
    `${a.email} | ${a.phone} | linkedin.com/in/${a.firstName.toLowerCase()}-${a.lastName.toLowerCase()}-demo`,
    "",
    "EDUCATION",
    `${a.fdUniversity} - ${a.fdSubject}, ${a.fdGrade === "International" ? a.fdInternationalGrade : a.fdGrade} (2023-2026)`,
    ...(a.hasMasters === "yes" ? [`${a.mUniversity} - MSc ${a.mSubject} (2026-2027)`] : []),
    "",
    "EXPERIENCE",
    "Summer Analyst, Vodafone (Jun-Aug 2025)",
    "- Built a pricing model for SME broadband bundles used in a regional review",
    "Research Assistant, Department of Economics (2024-2025)",
    "- Cleaned and analysed survey data on rural connectivity",
    "",
    "ACTIVITIES",
    "Treasurer, Investment Society; organised a 200-person careers fair",
    "Skills: Excel, Python, SQL, PowerPoint",
  ]);
}

/** Kept for tests that only need some valid PDF. */
export const demoPdf = (name: string) => textPdf([`Demo CV for ${name}`]);

// Made-up staff for development. Real staff are invited by Kat and sign in with Microsoft 365.
export const DEMO_STAFF = [
  { key: "kat", name: "Kat (Head of HR)", email: "kat@stlpartners.test", isAdmin: true },
  { key: "owner", name: "Hiring Manager", email: "hiring.manager@stlpartners.test", isAdmin: false },
  { key: "screener", name: "Sam Screener", email: "sam.screener@stlpartners.test", isAdmin: false },
  { key: "consultant1", name: "Alex Consultant", email: "alex.consultant@stlpartners.test", isAdmin: false },
  { key: "consultant2", name: "Jo Consultant", email: "jo.consultant@stlpartners.test", isAdmin: false },
  { key: "director", name: "Dana Director", email: "dana.director@stlpartners.test", isAdmin: false },
] as const;

export async function seedStaff(roleId: string) {
  const users: Record<string, { id: string }> = {};
  for (const s of DEMO_STAFF) {
    users[s.key] = await db.user.create({ data: { name: s.name, email: s.email, isAdmin: s.isAdmin } });
  }
  await db.roleOwner.create({ data: { roleId, userId: users.owner.id } });
  return users;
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
      { fileName: `${app.firstName}-${app.lastName}-CV.pdf`, data: demoCv(app) },
      now,
    );
  }
  return out;
}
