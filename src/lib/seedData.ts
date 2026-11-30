// Seed data for development and tests. Everyone and everything here is made up:
// no real candidate data, ever.
import { db } from "./db";
import { DEFAULT_CYCLE_SETTINGS, DEFAULT_QUESTIONS } from "./settings";
import { DEFAULT_TEMPLATES } from "./mail/templates";
import { SEED_UNIVERSITIES } from "./universities";
import { submitApplication } from "./applications";
import { GRADUATE_CONSULTANT_STAGES, type Stage } from "./stages";
import { loadViewer } from "./auth/current";
import { manualCheck, progressCandidate, confirmAutoRejections, recordRound2 } from "./pipeline";
import { assignSlot, releaseToScreener, saveScore } from "./screening";
import { DEFAULT_CRITERIA } from "./criteria";
import { logEmail, receiveEmail } from "./mail/inbox";
import { addDays, availability, mondayOf, ukDate } from "./calendar";
import { DEFAULT_LOCATION, scheduleInterview } from "./interviews";

export const GC_SLUG = "graduate-consultant-2027";

export async function seedGraduateConsultantRole(opts: { hiringManagerId?: string } = {}) {
  return seedJob({
    slug: GC_SLUG, title: "Graduate Consultant", location: "London (Highbury & Islington)",
    salaryText: "£40,000 + performance bonus", stages: GRADUATE_CONSULTANT_STAGES,
    kickOffDate: "2027-01-11", closeDate: "2027-02-01", latestGraduationDate: "2027-09-30", hiringManagerId: opts.hiringManagerId,
  });
}

export async function seedJob(j: {
  slug: string; title: string; location: string; salaryText: string; stages: Stage[]; status?: string;
  kickOffDate: string; closeDate: string; latestGraduationDate?: string; hiringManagerId?: string;
}) {
  return db.role.create({
    data: {
      slug: j.slug, title: j.title, location: j.location, salaryText: j.salaryText, status: j.status ?? "Open",
      stagesJson: JSON.stringify(j.stages),
      questionsJson: JSON.stringify(DEFAULT_QUESTIONS),
      templatesJson: JSON.stringify(DEFAULT_TEMPLATES),
      hiringManagerId: j.hiringManagerId ?? null,
      cycles: {
        create: {
          kickOffDate: j.kickOffDate, closeDate: j.closeDate, latestGraduationDate: j.latestGraduationDate ?? null,
          settingsJson: JSON.stringify(DEFAULT_CYCLE_SETTINGS),
          universitiesJson: JSON.stringify(SEED_UNIVERSITIES),
          rankingEditions: "Complete University Guide 2027; QS World University Rankings 2027 (partial, unverified)",
        },
      },
    },
  });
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

// Made-up staff covering the brief's five acceptance checks.
export const DEMO_STAFF = [
  { key: "kat", name: "Kat (Head of HR)", email: "kat@stlpartners.test", isAdmin: true, canScreen: true },
  { key: "hm", name: "Hana Hiring-Manager", email: "hana@stlpartners.test", isAdmin: false, canScreen: true },
  { key: "screener", name: "Sam Screener", email: "sam@stlpartners.test", isAdmin: false, canScreen: true },
  { key: "interviewer", name: "Alex Interviewer", email: "alex@stlpartners.test", isAdmin: false, canScreen: false },
  { key: "interviewer2", name: "Jo Interviewer", email: "jo@stlpartners.test", isAdmin: false, canScreen: false },
  { key: "director", name: "Dana Director", email: "dana@stlpartners.test", isAdmin: false, canScreen: false },
  { key: "none", name: "Nico No-Assignments", email: "nico@stlpartners.test", isAdmin: false, canScreen: false },
] as const;

export async function seedStaff() {
  const users: Record<string, { id: string; name: string; email: string }> = {};
  for (const s of DEMO_STAFF) {
    users[s.key] = await db.user.create({ data: { name: s.name, email: s.email, isAdmin: s.isAdmin, canScreen: s.canScreen } });
  }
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
    graduationMonth: "2026-07",
    fdUniversity: "University of Bristol",
    fdCountry: "United Kingdom",
    fdSubject: "Economics",
    fdGrade: "2:1",
    fdStatus: "predicted",
    hasMasters: "no",
    answers: { q1: filler(220), q2: filler(260) },
    eo: {},
    eoConsent: false,
    declAccurate: true,
    declPrivacy: true,
    ...overrides,
  };
}

export const DEMO_CANDIDATES = {
  pass: demoApplication({
    firstName: "Amira", lastName: "Shah", email: "amira.shah@example.com",
    fdUniversity: "University of Leicester", fdSubject: "Mathematics", fdGrade: "2:1", fdStatus: "achieved",
    hasMasters: "yes", mUniversity: "London School of Economics and Political Science", mSubject: "Management", mGrade: "Merit", mPredicted: "predicted",
    startMonth: "2027-03", eo: { gender: "Woman", disability: "No" }, eoConsent: true,
  }),
  reject: demoApplication({
    firstName: "Tom", lastName: "Reed", email: "tom.reed@example.com", phone: "07700 900124",
    fdUniversity: "University of Manchester", fdSubject: "History", fdGrade: "2:2", fdStatus: "achieved", startMonth: "2027-09",
  }),
  review: demoApplication({
    firstName: "Camille", lastName: "Durand", email: "camille.durand@example.com", phone: "07700 900125",
    fdUniversity: "Sciences Po", fdCountry: "France", fdSubject: "Political Science",
    fdGrade: "International", fdInternationalGrade: "15.2/20", fdStatus: "achieved", needsSponsorship: "yes",
  }),
};

export async function seedDemoCandidates(now = new Date()) {
  const out: Record<string, Awaited<ReturnType<typeof submitApplication>>> = {};
  for (const [k, app] of Object.entries(DEMO_CANDIDATES)) {
    out[k] = await submitApplication(GC_SLUG, app, { fileName: `${app.firstName}-${app.lastName}-CV.pdf`, data: demoCv(app) }, now);
  }
  return out;
}

const MORE = [
  ["Ben", "Okafor", "University of Warwick"], ["Chloe", "Martin", "University of Bath"], ["Dev", "Patel", "Durham University"],
  ["Ella", "Novak", "University of Edinburgh"], ["Femi", "Adeyemi", "King's College London"], ["Grace", "Liu", "University of York"],
  ["Harry", "Walsh", "University of Exeter"], ["Isla", "Khan", "University of Glasgow"], ["Jack", "Brennan", "University of Southampton"],
] as const;

const allItems = (slot: string, value: number) => DEFAULT_CRITERIA[slot].map((c) => ({ criterionId: c.id, value: Math.min(value, c.max) }));

/** The full development dataset: two jobs, staff in every role, candidates at every stage. */
export async function seedDemoPipeline() {
  const users = await seedStaff();
  const gc = await seedGraduateConsultantRole({ hiringManagerId: users.hm.id });
  // A second job with its own pipeline, where Jo (an interviewer on Graduate Consultant) is the hiring manager.
  const research = await seedJob({
    slug: "research-analyst-2027", title: "Research Analyst", location: "London", salaryText: "£38,000",
    status: "Open", kickOffDate: "2026-10-01", closeDate: "2026-11-01", hiringManagerId: users.interviewer2.id,
    stages: [
      { key: "all", name: "All", kind: "all" },
      { key: "prescreen", name: "Pre-screening", kind: "prescreen" },
      { key: "cv_screening", name: "CV screening", kind: "cv_screening" },
      { key: "writing_test", name: "Writing test", kind: "custom" },
      { key: "round1", name: "Interview", kind: "round1" },
      { key: "offer", name: "Offer", kind: "offer" },
    ],
  });

  // Candidate profiles: two people applied to Research Analyst before applying to Graduate Consultant.
  // Amira used the same email (different capitals), so her applications join one profile automatically;
  // Ella used another email, so she has two profiles until Kat merges them.
  const raAt = new Date("2026-10-20T10:00:00Z");
  const amiraRa = { ...DEMO_CANDIDATES.pass, email: "Amira.Shah@example.com" };
  await submitApplication("research-analyst-2027", amiraRa, { fileName: "Amira-Shah-CV.pdf", data: demoCv(amiraRa) }, raAt);
  const ellaRa = demoApplication({ firstName: "Ella", lastName: "Novak", email: "ella.n@example.org", fdUniversity: "University of Edinburgh", phone: "07700 900230" });
  await submitApplication("research-analyst-2027", ellaRa, { fileName: "Ella-Novak-CV.pdf", data: demoCv(ellaRa) }, new Date(raAt.getTime() + 3600_000));
  await db.role.update({ where: { id: research.id }, data: { status: "Interviewing" } });

  const t0 = new Date(Date.now() - 12 * 24 * 3600_000); // applications arrived about two weeks ago
  await seedDemoCandidates(t0);
  const kat = (await loadViewer(users.kat.id))!;
  const ids: string[] = [];
  for (const [i, [first, last, uni]] of MORE.entries()) {
    const r = await submitApplication(GC_SLUG, demoApplication({ firstName: first, lastName: last, email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`, fdUniversity: uni, phone: `07700 9002${i}0` }), { fileName: `${first}-CV.pdf`, data: demoCv(demoApplication({ firstName: first, lastName: last, email: `${first.toLowerCase()}@example.com`, fdUniversity: uni })) }, new Date(t0.getTime() + i * 3600_000));
    if (r.ok) ids.push(r.candidateId);
  }
  const ok = { cvLength: "ok", companyName: "ok", english: "ok", matchesCv: "ok" } as const;
  for (const id of ids) await manualCheck(kat, id, { checks: ok, decision: "pass", reason: "All checks fine" });

  // CV screening: Sam screens four (two scored), Hana one, one unassigned.
  const sam = (await loadViewer(users.screener.id))!;
  for (const [i, id] of ids.entries()) {
    if (i > 5) break;
    if (i === 5) continue;
    const screener = i === 4 ? users.hm.id : users.screener.id;
    await assignSlot(kat, id, "cv_screening", [screener]);
    await releaseToScreener(kat, id);
  }
  await saveScore(sam, ids[0], { items: allItems("cv_screening", 3), decision: "strong_recommend", overallComment: "Clear analytical evidence and a well-targeted answer.", submit: true });
  await saveScore(sam, ids[1], { items: allItems("cv_screening", 2), decision: "recommend", overallComment: "Solid, but generic second answer.", submit: true });

  // Round 1: two candidates progressed, Alex and Jo interviewing; Alex has scored one.
  const alex = (await loadViewer(users.interviewer.id))!;
  for (const id of [ids[6], ids[7], ids[8]]) {
    await progressCandidate(kat, id);
    await assignSlot(kat, id, "round1", [users.interviewer.id, users.interviewer2.id]);
  }
  await saveScore(alex, ids[6], { items: allItems("round1", 3), decision: "recommend", overallComment: "Structured approach; slow on the numbers.", submit: true });

  // Round 2: one candidate, scheduled with the scheduler at the first time next week when the whole
  // panel is free (the invite goes to the candidate, calendar invites to Alex, Hana and Dana).
  await progressCandidate(kat, ids[7]);
  await assignSlot(kat, ids[7], "round2_presentation", [users.interviewer.id, users.hm.id]);
  await assignSlot(kat, ids[7], "round2_director", [users.director.id]);
  const panel = [users.interviewer, users.hm, users.director].map((u) => ({ id: u.id, name: u.name, email: u.email }));
  const nextWeek = addDays(mondayOf(ukDate(new Date())), 7);
  const grid = await availability(panel, Array.from({ length: 5 }, (_, i) => addDays(nextWeek, i)), 90, new Date());
  const slot = grid.flatMap((d) => d.slots).find((x) => x.clashes.length === 0);
  if (slot) {
    await scheduleInterview(kat, ids[7], { templateKey: "round2Invite", start: slot.start, durationMin: 90, location: DEFAULT_LOCATION.round2, inviteeIds: panel.map((p) => p.id) });
  } else {
    await recordRound2(kat, ids[7], new Date(Date.now() + 7 * 24 * 3600_000));
  }

  // Correspondence both ways: a reply from Amira to careers@ (filed automatically), an email Kat sent
  // from her own mailbox and logged by hand, and an email from an unknown address waiting in the Inbox.
  await receiveEmail({
    from: "Amira Shah <amira.shah@example.com>",
    subject: "Re: Your application for Graduate Consultant",
    body: "Hello,\n\nThank you for confirming my application. Could you let me know roughly when I'll hear about the next stage?\n\nKind regards,\nAmira",
    receivedAt: new Date(Date.now() + 60_000), // after the confirmation, which is sent when the demo data loads
  });
  await logEmail(kat, ids[7], {
    direction: "out",
    at: new Date(Date.now() - 2 * 24 * 3600_000),
    stlAddress: "kat@stlpartners.test",
    subject: "Well done on Round 1",
    body: "Hello,\n\nJust a quick note to say well done on your first-round interview. You'll receive the final-round invite from our careers address shortly.\n\nBest wishes,\nKat",
  });
  await receiveEmail({
    from: "j.doe.applicant@example.net",
    subject: "Question about the graduate scheme",
    body: "Hi, I applied last week from my university address. Is my application still being considered?",
    receivedAt: new Date(Date.now() - 24 * 3600_000),
  });

  void confirmAutoRejections; // Tom Reed is left pending, for the daily confirmation demo.
  return { users, gc };
}
