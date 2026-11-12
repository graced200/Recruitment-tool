// Application form and pre-screening, as revised by the cohesion brief:
// automatic checks, held for review, Kat's daily confirmation of auto-rejections, manual check.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { submitApplication } from "@/lib/applications";
import { confirmAutoRejections, decideHeld, manualCheck } from "@/lib/pipeline";
import { loadViewer } from "@/lib/auth/current";
import type { Viewer } from "@/lib/access";
import { DEMO_CANDIDATES, GC_SLUG, demoApplication, demoPdf, filler, seedGraduateConsultantRole, seedStaff } from "@/lib/seedData";
import { readDecrypted } from "@/lib/storage";
import { resetCandidates, resetDb } from "./helpers";

const NOW = new Date("2027-01-20T10:00:00Z");
const cv = () => ({ fileName: "cv.pdf", data: demoPdf("test") });
let jobId = "";
let kat: Viewer;
let hm: Viewer;
let other: Viewer;

async function apply(app: Record<string, unknown>, at = NOW) {
  const r = await submitApplication(GC_SLUG, app, cv(), at);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return { ...r, candidate: await db.candidate.findUniqueOrThrow({ where: { id: r.candidateId }, include: { emails: true } }) };
}
const ALL_OK = { cvLength: "ok", companyName: "ok", english: "ok", matchesCv: "ok" } as const;

beforeAll(async () => {
  await resetDb();
  const users = await seedStaff();
  jobId = (await seedGraduateConsultantRole({ hiringManagerId: users.hm.id })).id;
  kat = (await loadViewer(users.kat.id))!;
  hm = (await loadViewer(users.hm.id))!;
  other = (await loadViewer(users.none.id))!;
});
beforeEach(resetCandidates);

describe("Automatic pre-screening", () => {
  it("demo pass candidate (2:1 Leicester, top-tier masters at LSE): awaits the manual check; confirmation sent from careers@", async () => {
    const { outcome, candidate } = await apply(DEMO_CANDIDATES.pass);
    expect(outcome).toBe("pass");
    expect(candidate.prescreenState).toBe("awaiting_manual");
    expect(candidate.stage).toBe("prescreen");
    const conf = candidate.emails.find((e) => e.template === "confirmation")!;
    expect(conf.status).toBe("sent");
    expect(conf.fromAddress).toBe("careers@stlpartners.com");
  });

  it("demo auto-reject candidate (2:2, start Sep 2027): pending auto-rejection, not rejected, no rejection email", async () => {
    const { outcome, candidate } = await apply(DEMO_CANDIDATES.reject);
    expect(outcome).toBe("reject");
    expect(candidate.prescreenState).toBe("pending_auto_reject");
    expect(candidate.outcome).toBe("active");
    expect(candidate.emails.map((e) => e.template)).toEqual(["confirmation"]);
    const failed = (JSON.parse(candidate.prescreenChecks) as { key: string; result: string }[]).filter((c) => c.result === "reject").map((c) => c.key).sort();
    expect(failed).toEqual(["firstDegreeGrade", "startMonth"]);
  });

  it("demo review candidate (French grade 15.2/20): held for review with the reason", async () => {
    const { candidate } = await apply(DEMO_CANDIDATES.review);
    expect(candidate.prescreenState).toBe("held");
    expect(candidate.prescreenChecks).toContain("15.2/20");
  });

  it("no right to work: pending auto-rejection", async () => {
    const { candidate } = await apply(demoApplication({ rightToWork: "no", needsSponsorship: undefined }));
    expect(candidate.prescreenState).toBe("pending_auto_reject");
  });

  it("GPA 3.5 out of 5.0: held for review", async () => {
    const { candidate } = await apply(demoApplication({ fdGrade: "GPA", fdGpaScore: "3.5", fdGpaScale: "5.0" }));
    expect(candidate.prescreenState).toBe("held");
  });

  it("grade not stated: pending auto-rejection", async () => {
    const { candidate } = await apply(demoApplication({ fdGrade: "NotStated" }));
    expect(candidate.prescreenState).toBe("pending_auto_reject");
  });

  it("graduating later than the job's latest graduation date: pending auto-rejection", async () => {
    const { candidate } = await apply(demoApplication({ graduationMonth: "2027-12" }));
    expect(candidate.prescreenState).toBe("pending_auto_reject");
    expect(candidate.prescreenChecks).toContain("Graduation date");
  });

  it("no graduation check when the job has no latest graduation date", async () => {
    await db.cycle.updateMany({ where: { roleId: jobId }, data: { latestGraduationDate: null } });
    const { candidate } = await apply(demoApplication({ graduationMonth: "2029-07" }));
    expect(candidate.prescreenState).toBe("awaiting_manual");
    await db.cycle.updateMany({ where: { roleId: jobId }, data: { latestGraduationDate: "2027-09-30" } });
  });

  it("written answer outside its word limit, or blank: the form blocks submission and shows the limit", async () => {
    const short = await submitApplication(GC_SLUG, demoApplication({ answers: { q1: filler(150), q2: filler(260) } }), cv(), NOW);
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.errors["answers.q1"]).toBe("Question 1 must be 200–300 words");
    const blank = await submitApplication(GC_SLUG, demoApplication({ answers: { q1: "", q2: filler(260) } }), cv(), NOW);
    expect(blank.ok).toBe(false);
    expect(await db.candidate.count()).toBe(0);
  });

  it("numbers candidates per job for anonymised IDs", async () => {
    const a = await apply(DEMO_CANDIDATES.pass);
    const b = await apply(DEMO_CANDIDATES.review);
    expect([a.candidate.number, b.candidate.number]).toEqual([1, 2]);
  });
});

describe("Kat's daily confirmation of auto-rejections", () => {
  it("confirming rejects and emails straight away; overturning moves to the manual check with no email", async () => {
    const a = await apply(DEMO_CANDIDATES.reject);
    const b = await apply(demoApplication({ rightToWork: "no", needsSponsorship: undefined, email: "b@example.com" }));
    const out = await confirmAutoRejections(kat, jobId, [a.candidateId], [b.candidateId], NOW);
    expect(out).toEqual({ confirmed: 1, overturned: 1 });

    const ca = await db.candidate.findUniqueOrThrow({ where: { id: a.candidateId }, include: { emails: true } });
    expect(ca.outcome).toBe("rejected");
    expect(ca.prescreenState).toBe("rejected");
    expect(ca.emails.find((e) => e.template === "prescreenRejection")?.status).toBe("sent");
    expect(ca.deleteAfter?.toISOString().slice(0, 7)).toBe("2027-07");

    const cb = await db.candidate.findUniqueOrThrow({ where: { id: b.candidateId }, include: { emails: true } });
    expect(cb.prescreenState).toBe("awaiting_manual");
    expect(cb.emails.some((e) => e.template === "prescreenRejection")).toBe(false);
    expect(await db.auditLog.count({ where: { candidateId: b.candidateId, action: "override" } })).toBe(1);
  });

  it("only Kat or the job's hiring manager can confirm", async () => {
    const a = await apply(DEMO_CANDIDATES.reject);
    await expect(confirmAutoRejections(other, jobId, [a.candidateId], [])).rejects.toThrow(/Only Kat/);
    await confirmAutoRejections(hm, jobId, [a.candidateId], []);
    expect((await db.candidate.findUniqueOrThrow({ where: { id: a.candidateId } })).outcome).toBe("rejected");
  });
});

describe("Held for review and the manual check", () => {
  it("a held application can be passed to the manual check, with a reason", async () => {
    const { candidateId } = await apply(DEMO_CANDIDATES.review);
    await expect(decideHeld(kat, candidateId, "pass", "")).rejects.toThrow(/reason/);
    await decideHeld(kat, candidateId, "pass", "15.2/20 is roughly a First");
    expect((await db.candidate.findUniqueOrThrow({ where: { id: candidateId } })).prescreenState).toBe("awaiting_manual");
  });

  it("the manual check is required: every check, a decision and a reason; pass moves to CV screening", async () => {
    const { candidateId } = await apply(DEMO_CANDIDATES.pass);
    await expect(manualCheck(kat, candidateId, { checks: { cvLength: "ok" }, decision: "pass", reason: "fine" })).rejects.toThrow(/Complete every check/);
    await manualCheck(kat, candidateId, { checks: ALL_OK, decision: "pass", reason: "All fine" });
    const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { history: true } });
    expect(c.prescreenState).toBe("passed");
    expect(c.stage).toBe("cv_screening");
    expect(c.history.map((h) => h.stage)).toEqual(["prescreen", "cv_screening"]);
  });

  it("a manual-check reject sends the pre-screen rejection immediately", async () => {
    const { candidateId } = await apply(DEMO_CANDIDATES.pass);
    await manualCheck(kat, candidateId, { checks: { ...ALL_OK, companyName: "issue" }, decision: "reject", reason: "Named another consultancy" });
    const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { emails: true } });
    expect(c.outcome).toBe("rejected");
    expect(c.emails.find((e) => e.template === "prescreenRejection")?.status).toBe("sent");
  });
});

describe("Data protection on the form", () => {
  it("keeps equal opportunities answers only with explicit consent, stored apart with no identity", async () => {
    const withConsent = await apply(DEMO_CANDIDATES.pass);
    const eo = await db.equalOpportunities.findUniqueOrThrow({ where: { ref: withConsent.candidate.eoRef! } });
    expect(eo.answersJson).toContain("Woman");
    expect(eo.answersJson).not.toContain("Amira");
    const noConsent = await apply({ ...DEMO_CANDIDATES.pass, eoConsent: false, email: "x@example.com" });
    expect(noConsent.candidate.eoRef).toBeNull();
  });

  it("stores the CV encrypted", async () => {
    const { candidateId } = await apply(DEMO_CANDIDATES.pass);
    const doc = await db.document.findFirstOrThrow({ where: { candidateId, kind: "cv_original" } });
    expect((await readDecrypted(doc.storageKey)).subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("closes the form after the closing date, or when the job isn't Open", async () => {
    const late = await submitApplication(GC_SLUG, demoApplication(), cv(), new Date("2027-02-02T00:00:00Z"));
    expect(late.ok).toBe(false);
    await db.role.update({ where: { id: jobId }, data: { status: "Interviewing" } });
    const closed = await submitApplication(GC_SLUG, demoApplication(), cv(), NOW);
    expect(closed.ok).toBe(false);
    await db.role.update({ where: { id: jobId }, data: { status: "Open" } });
  });
});
