// Phase 2 acceptance scenarios (test plan #8–#10) and supporting rules:
// sign-in sessions, access rules, CV redaction, CV screening and the 24-hour rejection.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { loadViewer } from "@/lib/auth/current";
import { signSession, verifySession } from "@/lib/auth/session";
import { candidateView, canSeeEqualOpportunities, canSeeOriginalCv, canSeeOtherScores, type Viewer } from "@/lib/access";
import { submitApplication } from "@/lib/applications";
import {
  assignScreener, getRedactedCv, overrideScreeningDecision, redactEverywhere, releaseToScreener,
  reopenScore, saveScore, screenerView,
} from "@/lib/screening";
import { redactText, MARK } from "@/lib/redaction";
import { processDueEmails } from "@/lib/mail/queue";
import { DEMO_CANDIDATES, GC_SLUG, demoCv, seedGraduateConsultantRole, seedStaff, textPdf } from "@/lib/seedData";
import { SEED_UNIVERSITIES } from "@/lib/universities";
import { resetCandidates, resetDb } from "./helpers";

const NOW = new Date("2027-01-20T10:00:00Z");
const HOUR = 3600_000;
let roleId = "";
let users: Record<string, { id: string }> = {};
const viewer = async (k: string) => (await loadViewer(users[k].id)) as Viewer;
const withAccess = (id: string) => db.candidate.findUniqueOrThrow({ where: { id }, include: { assignments: true } });

const FULL_MARKS = [
  { criterionId: "cv_analytical", value: 3 }, { criterionId: "cv_experience", value: 2 },
  { criterionId: "cv_interest", value: 2 }, { criterionId: "cv_initiative", value: 3 },
  { criterionId: "writing", value: 3 }, { criterionId: "fit", value: 4 },
];

async function passedCandidate() {
  const r = await submitApplication(GC_SLUG, DEMO_CANDIDATES.pass, { fileName: "cv.pdf", data: demoCv(DEMO_CANDIDATES.pass) }, NOW);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.candidateId;
}

async function inScreening() {
  const id = await passedCandidate();
  await assignScreener(id, users.screener.id, "Kat");
  await releaseToScreener(id, "Kat", NOW);
  return id;
}

beforeAll(async () => {
  await resetDb();
  roleId = (await seedGraduateConsultantRole()).id;
  users = await seedStaff(roleId);
});

beforeEach(resetCandidates);

describe("Phase 2 test plan", () => {
  it("#8 screener opens an assigned candidate: name, university and contact details hidden; employers visible; no equal opportunities answers", async () => {
    const id = await inScreening();
    const view = await screenerView(await viewer("screener"), id);
    expect(view).not.toBeNull();
    const everything = JSON.stringify(view);
    for (const hidden of ["Amira", "Shah", "amira.shah@example.com", "07700 900123", "Leicester", "London School of Economics", "linkedin.com", "N5 1AA"]) {
      expect(everything, `should hide ${hidden}`).not.toContain(hidden);
    }
    expect(view!.redactedCv).toContain("Vodafone");
    expect(view!.redactedCv).toContain(MARK);
    expect(everything).not.toContain("Woman"); // equal opportunities answer given by this candidate
    expect(view!.ref).toMatch(/^C-[0-9A-Z]{4}$/);
  });

  it("#9 screener opens a candidate not assigned to them, or another role: access denied", async () => {
    const assigned = await inScreening();
    const other = await passedCandidate();
    const sam = await viewer("screener");
    expect(await screenerView(sam, other)).toBeNull();
    expect(candidateView(sam, await withAccess(other))).toBe("none");

    // A different screener can't see Sam's candidate either.
    const alex = await viewer("consultant1");
    expect(await screenerView(alex, assigned)).toBeNull();

    // Another role: Sam isn't part of it, so sees nothing.
    const role2 = await db.role.create({ data: { slug: "other-role", title: "Other role", location: "x", salaryText: "x", questionsJson: "[]", templatesJson: "{}" } });
    const foreign = { ...(await withAccess(assigned)), roleId: role2.id, assignments: [] };
    expect(candidateView(sam, foreign)).toBe("none");
  });

  it("#10 screener submits a CV score: total out of 20; score locks; only Kat can reopen", async () => {
    const id = await inScreening();
    const sam = await viewer("screener");
    const s = await saveScore(sam, id, "cv_screening", { items: FULL_MARKS, decision: "interview", submit: true }, NOW);
    expect(s.total).toBe(17);
    expect(s.maxTotal).toBe(20);
    expect(s.submittedAt).not.toBeNull();

    await expect(saveScore(sam, id, "cv_screening", { items: FULL_MARKS, decision: "reject", submit: true }, NOW)).rejects.toThrow(/locked/);
    await expect(reopenScore(await viewer("owner"), s.id, "typo")).rejects.toThrow(/Only Kat/);
    await expect(reopenScore(sam, s.id, "typo")).rejects.toThrow(/Only Kat/);

    await reopenScore(await viewer("kat"), s.id, "Screener asked to correct a score", NOW);
    expect(await db.auditLog.count({ where: { candidateId: id, action: "score_reopen" } })).toBe(1);
    const again = await saveScore(sam, id, "cv_screening", { items: FULL_MARKS.map((i) => ({ ...i, value: 1 })), decision: "reject", submit: true }, NOW);
    expect(again.total).toBe(6);
  });
});

describe("Sign-in sessions", () => {
  it("accepts a valid session and rejects tampered or expired ones", () => {
    const t = signSession("user123", 1_000);
    expect(verifySession(t, 2_000)).toBe("user123");
    expect(verifySession(t.replace("user123", "user999"), 2_000)).toBeNull();
    expect(verifySession(t, 1_000 + 11 * HOUR)).toBeNull();
    expect(verifySession("garbage", 2_000)).toBeNull();
  });

  it("refuses people whose access has been removed", async () => {
    const u = await db.user.create({ data: { name: "Leaver", email: "leaver@stlpartners.test", active: false } });
    expect(await loadViewer(u.id)).toBeNull();
  });
});

describe("Access rules", () => {
  it("equal opportunities answers are for Kat only, not the role owner", async () => {
    expect(canSeeEqualOpportunities(await viewer("kat"))).toBe(true);
    expect(canSeeEqualOpportunities(await viewer("owner"))).toBe(false);
    expect(canSeeEqualOpportunities(await viewer("screener"))).toBe(false);
  });

  it("pre-screen rejects are visible to Kat and the role owner only", async () => {
    const r = await submitApplication(GC_SLUG, DEMO_CANDIDATES.reject, { fileName: "cv.pdf", data: demoCv(DEMO_CANDIDATES.reject) }, NOW);
    const c = await withAccess((r as { candidateId: string }).candidateId);
    expect(candidateView(await viewer("kat"), c)).toBe("full");
    expect(candidateView(await viewer("owner"), c)).toBe("full");
    expect(candidateView(await viewer("screener"), { ...c, assignments: [{ userId: users.screener.id, stage: "cv_screening" }], redactionReleasedAt: NOW })).toBe("none");
  });

  it("the screener sees nothing until Kat releases the redacted copy", async () => {
    const id = await passedCandidate();
    await assignScreener(id, users.screener.id, "Kat");
    expect(await screenerView(await viewer("screener"), id)).toBeNull();
    await releaseToScreener(id, "Kat", NOW);
    expect(await screenerView(await viewer("screener"), id)).not.toBeNull();
  });

  it("only Kat and the role owner see the original CV", async () => {
    const c = await withAccess(await inScreening());
    expect(canSeeOriginalCv(await viewer("kat"), c)).toBe(true);
    expect(canSeeOriginalCv(await viewer("owner"), c)).toBe(true);
    expect(canSeeOriginalCv(await viewer("screener"), c)).toBe(false);
  });

  it("blind scoring: other scores hidden until you've submitted your own", async () => {
    const c = { id: "c", roleId, status: "Round 1 booked", rejectedStage: null, redactionReleasedAt: null, assignments: [
      { userId: users.consultant1.id, stage: "round1" }, { userId: users.consultant2.id, stage: "round1" },
    ] };
    const assignees = [users.consultant1.id, users.consultant2.id];
    const oneIn = [{ userId: users.consultant1.id, submittedAt: NOW }];
    expect(canSeeOtherScores(await viewer("consultant2"), c, oneIn, assignees)).toBe(false); // #17
    expect(canSeeOtherScores(await viewer("consultant1"), c, oneIn, assignees)).toBe(true);
    expect(canSeeOtherScores(await viewer("owner"), c, oneIn, assignees)).toBe(false);
    const allIn = [...oneIn, { userId: users.consultant2.id, submittedAt: NOW }];
    expect(canSeeOtherScores(await viewer("owner"), c, allIn, assignees)).toBe(true);
    expect(canSeeOtherScores(await viewer("screener"), c, allIn, assignees)).toBe(false);
  });
});

describe("CV redaction", () => {
  const terms = {
    firstName: "Amira", lastName: "Shah", email: "amira.shah@example.com", phone: "07700 900123",
    universities: ["University of Leicester"], universityList: SEED_UNIVERSITIES,
  };

  it("hides name, universities, email, phone, address and LinkedIn but keeps employers", () => {
    const text = [
      "Amira Shah", "12 Example Road, London N5 1AA", "amira.shah@example.com | +44 7700 900123 | linkedin.com/in/amira",
      "University of Leicester - BSc Mathematics", "LSE - MSc Management", "Summer Analyst, Vodafone",
      "Exchange term at Universidad de Salamanca", "Ms SHAH led the project",
    ].join("\n");
    const r = redactText(text, terms);
    for (const s of ["Amira", "Shah", "SHAH", "N5 1AA", "example.com", "900123", "linkedin", "Leicester", "LSE", "Salamanca"]) {
      expect(r.text, s).not.toContain(s);
    }
    expect(r.text).toContain("Vodafone");
    expect(r.text).toContain("BSc Mathematics");
  });

  it("extracts and redacts a real PDF on upload", async () => {
    const id = await passedCandidate();
    const cv = await getRedactedCv(id);
    expect(cv).toContain("Vodafone");
    expect(cv).not.toContain("Amira");
    expect(cv).not.toContain("Leicester");
  });

  it("Kat can redact a phrase everywhere, including the written answers", async () => {
    const id = await passedCandidate();
    await redactEverywhere(id, ["Investment Society"], "Kat");
    expect(await getRedactedCv(id)).not.toContain("Investment Society");
    expect(await db.auditLog.count({ where: { candidateId: id, action: "redaction_edit" } })).toBe(1);
  });

  it("can't release without a redacted CV (e.g. a scanned PDF with no text)", async () => {
    const r = await submitApplication(GC_SLUG, DEMO_CANDIDATES.pass, { fileName: "scan.pdf", data: textPdf([]) }, NOW);
    const id = (r as { candidateId: string }).candidateId;
    await assignScreener(id, users.screener.id, "Kat");
    await expect(releaseToScreener(id, "Kat", NOW)).rejects.toThrow(/no redacted CV/);
  });
});

describe("CV screening decisions", () => {
  it("can't submit with a criterion unscored, out of range, or without a decision", async () => {
    const id = await inScreening();
    const sam = await viewer("screener");
    await expect(saveScore(sam, id, "cv_screening", { items: FULL_MARKS.slice(1), decision: "interview", submit: true })).rejects.toThrow(/missing/);
    await expect(saveScore(sam, id, "cv_screening", { items: [{ criterionId: "cv_analytical", value: 4 }], submit: false })).rejects.toThrow(/1–3/);
    await expect(saveScore(sam, id, "cv_screening", { items: FULL_MARKS, submit: true })).rejects.toThrow(/interview or reject/);
  });

  it("a draft saves without locking", async () => {
    const id = await inScreening();
    const s = await saveScore(await viewer("screener"), id, "cv_screening", { items: FULL_MARKS.slice(0, 2), submit: false });
    expect(s.submittedAt).toBeNull();
    expect(s.total).toBe(5);
  });

  it("reject schedules the CV screening rejection for 24 hours later, cancellable", async () => {
    const id = await inScreening();
    await saveScore(await viewer("screener"), id, "cv_screening", { items: FULL_MARKS, decision: "reject", submit: true }, NOW);
    const c = await db.candidate.findUniqueOrThrow({ where: { id }, include: { emails: true } });
    expect(c.status).toBe("Rejected");
    expect(c.rejectedStage).toBe("CV screening");
    const e = c.emails.find((x) => x.template === "cvRejection")!;
    expect(e.sendAfter.getTime() - NOW.getTime()).toBe(24 * HOUR);
    await processDueEmails(new Date(NOW.getTime() + 23 * HOUR));
    expect((await db.emailLog.findUniqueOrThrow({ where: { id: e.id } })).status).toBe("scheduled");
  });

  it("Kat overrides a reject to interview: the pending rejection is cancelled and the override logged", async () => {
    const id = await inScreening();
    await saveScore(await viewer("screener"), id, "cv_screening", { items: FULL_MARKS, decision: "reject", submit: true }, NOW);
    await overrideScreeningDecision(await viewer("kat"), id, "interview", "Strong written answers", NOW);
    const c = await db.candidate.findUniqueOrThrow({ where: { id }, include: { emails: true } });
    expect(c.status).toBe("CV screening");
    expect(c.screeningDecision).toBe("interview");
    expect(c.screeningOverridden).toBe(true);
    expect(c.emails.find((x) => x.template === "cvRejection")!.status).toBe("cancelled");
    expect(await db.auditLog.count({ where: { candidateId: id, action: "override" } })).toBe(1);
  });

  it("a screener can't override, and can't score a candidate they aren't assigned", async () => {
    const id = await inScreening();
    const other = await passedCandidate();
    await expect(overrideScreeningDecision(await viewer("screener"), id, "reject", "x")).rejects.toThrow(/Only Kat/);
    await expect(saveScore(await viewer("screener"), other, "cv_screening", { items: FULL_MARKS, decision: "reject", submit: true })).rejects.toThrow(/aren't assigned/);
  });
});
