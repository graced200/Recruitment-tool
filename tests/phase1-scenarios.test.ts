// Phase 1 acceptance scenarios (test plan #1–#7), run against a real test database
// with made-up candidates and the mock mail adapter.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cancelEmail, processDueEmails } from "@/lib/mail/queue";
import { overridePrescreen, submitApplication } from "@/lib/applications";
import { DEMO_CANDIDATES, GC_SLUG, demoApplication, demoPdf, filler, seedGraduateConsultantRole } from "@/lib/seedData";
import { readDecrypted } from "@/lib/storage";

const NOW = new Date("2027-01-20T10:00:00Z"); // during the cycle
const HOUR = 3600_000;
const cv = (name = "cv.pdf") => ({ fileName: name, data: demoPdf("test") });

async function apply(app: Record<string, unknown>, at = NOW) {
  const r = await submitApplication(GC_SLUG, app, cv(), at);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return { ...r, candidate: await db.candidate.findUniqueOrThrow({ where: { id: r.candidateId }, include: { emails: true } }) };
}

beforeAll(async () => {
  await seedGraduateConsultantRole();
});

beforeEach(async () => {
  await db.auditLog.deleteMany();
  await db.emailLog.deleteMany();
  await db.mockMailbox.deleteMany();
  await db.document.deleteMany();
  await db.candidate.deleteMany();
  await db.equalOpportunities.deleteMany();
});

describe("Phase 1 test plan", () => {
  it("#1 demo pass candidate (2:1 Leicester, top-tier masters at LSE): pass; confirmation sent from the careers address", async () => {
    const { outcome, candidate } = await apply(DEMO_CANDIDATES.pass);
    expect(outcome).toBe("pass");
    expect(candidate.status).toBe("Pre-screen passed");
    const conf = candidate.emails.find((e) => e.template === "confirmation")!;
    expect(conf.status).toBe("sent");
    expect(conf.fromAddress).toBe("careers@stlpartners.com");
    const inbox = await db.mockMailbox.findMany();
    expect(inbox).toHaveLength(1);
    expect(inbox[0].toAddress).toBe("amira.shah@example.com");
    expect(inbox[0].fromAddress).toBe("careers@stlpartners.com");
  });

  it("#2 demo auto-reject candidate (2:2, start Sep 2027): rejected on grade and start month; email scheduled for 24h later", async () => {
    const { outcome, candidate } = await apply(DEMO_CANDIDATES.reject);
    expect(outcome).toBe("reject");
    expect(candidate.status).toBe("Rejected");
    expect(candidate.rejectedStage).toBe("Pre-screen");
    const checks = JSON.parse(candidate.prescreenChecks) as { key: string; result: string }[];
    expect(checks.filter((c) => c.result === "reject").map((c) => c.key).sort()).toEqual(["firstDegreeGrade", "startMonth"]);

    const rej = candidate.emails.find((e) => e.template === "prescreenRejection")!;
    expect(rej.status).toBe("scheduled");
    expect(rej.sendAfter.getTime() - NOW.getTime()).toBe(24 * HOUR);

    // Not sent before 24 hours, sent after.
    await processDueEmails(new Date(NOW.getTime() + 23 * HOUR));
    expect((await db.emailLog.findUniqueOrThrow({ where: { id: rej.id } })).status).toBe("scheduled");
    await processDueEmails(new Date(NOW.getTime() + 24 * HOUR));
    expect((await db.emailLog.findUniqueOrThrow({ where: { id: rej.id } })).status).toBe("sent");
  });

  it("#3 demo review candidate (French grade 15.2/20): held for review with the reason shown", async () => {
    const { outcome, candidate } = await apply(DEMO_CANDIDATES.review);
    expect(outcome).toBe("review");
    expect(candidate.status).toBe("Held for review");
    const checks = JSON.parse(candidate.prescreenChecks) as { key: string; result: string; reason: string }[];
    const grade = checks.find((c) => c.key === "firstDegreeGrade")!;
    expect(grade.result).toBe("review");
    expect(grade.reason).toContain("15.2/20");
    expect(candidate.emails.some((e) => e.template === "prescreenRejection")).toBe(false);
  });

  it("#4 no right to work in the UK: auto-reject", async () => {
    const { outcome } = await apply(demoApplication({ rightToWork: "no", needsSponsorship: undefined }));
    expect(outcome).toBe("reject");
  });

  it("#5 GPA 3.5 out of 5.0: held for review", async () => {
    const { outcome } = await apply(
      demoApplication({ fdGrade: "GPA", fdGpaScore: "3.5", fdGpaScale: "5.0", fdCountry: "United States" }),
    );
    expect(outcome).toBe("review");
  });

  it("#6 written answer outside its word limit, or blank: form blocks submission and shows the limit", async () => {
    const short = await submitApplication(GC_SLUG, demoApplication({ answers: { q1: filler(150), q2: filler(260) } }), cv(), NOW);
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.errors["answers.q1"]).toBe("Question 1 must be 200–300 words");

    const long = await submitApplication(GC_SLUG, demoApplication({ answers: { q1: filler(220), q2: filler(301) } }), cv(), NOW);
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.errors["answers.q2"]).toBe("Question 2 must be 250–300 words");

    const blank = await submitApplication(GC_SLUG, demoApplication({ answers: { q1: "", q2: filler(260) } }), cv(), NOW);
    expect(blank.ok).toBe(false);

    expect(await db.candidate.count()).toBe(0);
  });

  it("#7 Kat cancels a scheduled rejection within 24 hours: no email sent; cancellation logged", async () => {
    const { candidate } = await apply(DEMO_CANDIDATES.reject);
    const rej = candidate.emails.find((e) => e.template === "prescreenRejection")!;
    await cancelEmail(rej.id, "Kat");
    await processDueEmails(new Date(NOW.getTime() + 48 * HOUR));

    const after = await db.emailLog.findUniqueOrThrow({ where: { id: rej.id } });
    expect(after.status).toBe("cancelled");
    expect(after.sentAt).toBeNull();
    expect(after.cancelledBy).toBe("Kat");
    expect(await db.mockMailbox.count({ where: { subject: { contains: "Graduate Consultant" }, body: { contains: "not be taking it further" } } })).toBe(0);
    const log = await db.auditLog.findFirst({ where: { candidateId: candidate.id, action: "cancel_email" } });
    expect(log?.actor).toBe("Kat");
  });
});

describe("Phase 1 supporting rules", () => {
  it("keeps equal opportunities answers apart, with no name, email or university", async () => {
    const { candidate } = await apply(DEMO_CANDIDATES.pass);
    const eo = await db.equalOpportunities.findUniqueOrThrow({ where: { ref: candidate.eoRef! } });
    expect(eo.answersJson).not.toContain("Amira");
    expect(eo.answersJson).not.toContain("example.com");
    expect(eo.answersJson).not.toContain("Leicester");
    expect(candidate.applicationJson).not.toContain("Woman");
  });

  it("stores the CV encrypted and can read it back", async () => {
    const { candidate } = await apply(DEMO_CANDIDATES.pass);
    const doc = await db.document.findFirstOrThrow({ where: { candidateId: candidate.id } });
    const plain = await readDecrypted(doc.storageKey);
    expect(plain.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("rejects a CV that isn't a PDF or Word document", async () => {
    const r = await submitApplication(GC_SLUG, demoApplication(), { fileName: "cv.pdf", data: Buffer.from("not a pdf") }, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.cv).toMatch(/PDF or Word/);
  });

  it("closes the form after the close date (UK time)", async () => {
    const r = await submitApplication(GC_SLUG, demoApplication(), cv(), new Date("2027-02-02T00:00:00Z"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.form).toMatch(/closed/);
  });

  it("override from reject to pass cancels the pending rejection email, and is logged", async () => {
    const { candidate } = await apply(DEMO_CANDIDATES.reject);
    await overridePrescreen(candidate.id, "pass", "Start date agreed with hiring manager", new Date(NOW.getTime() + HOUR));
    const c = await db.candidate.findUniqueOrThrow({ where: { id: candidate.id }, include: { emails: true } });
    expect(c.status).toBe("Pre-screen passed");
    expect(c.emails.find((e) => e.template === "prescreenRejection")!.status).toBe("cancelled");
    expect(await db.auditLog.count({ where: { candidateId: c.id, action: "override" } })).toBe(1);
  });

  it("override to reject schedules the rejection 24 hours after Kat's decision", async () => {
    const { candidate } = await apply(DEMO_CANDIDATES.review);
    const at = new Date(NOW.getTime() + 5 * HOUR);
    await overridePrescreen(candidate.id, "reject", "Grade equivalent below 2:1", at);
    const e = await db.emailLog.findFirstOrThrow({ where: { candidateId: candidate.id, template: "prescreenRejection" } });
    expect(e.sendAfter.getTime()).toBe(at.getTime() + 24 * HOUR);
  });
});
