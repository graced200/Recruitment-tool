// The brief's acceptance checks: the same tool for everyone, with permissions deciding what
// appears. Uses the full development dataset (made-up people and candidates).
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { loadViewer } from "@/lib/auth/current";
import {
  canOpenApplication, canSeeAuditLog, canSeeCandidateRows, canSeeCandidates, canSeeEqualOpportunities, canSeeHrInformation, canSeeReports, showName, type Viewer,
} from "@/lib/access";
import { listProfiles, mergePeople, splitApplication } from "@/lib/people";
import { submitApplication } from "@/lib/applications";
import { DEMO_CANDIDATES, demoCv } from "@/lib/seedData";
import { seedDemoPipeline, DEFAULT_ROUND1_ITEMS } from "./fixtures";
import { flagConflict, rankings, releaseScores, reopenScore, saveScore } from "@/lib/screening";
import { progressCandidate, rejectCandidate, setCandidateOutcome } from "@/lib/pipeline";
import { anonymiseCandidate, deleteOldUnfiledEmails, runRetention, setLegalHold } from "@/lib/retention";
import { discardEmail, fileEmail, logEmail, receiveEmail } from "@/lib/mail/inbox";
import { exportCandidate } from "@/lib/exportCandidate";
import { runReminders } from "@/lib/reminders";
import { parseStages } from "@/lib/stages";
import { resetDb } from "./helpers";

let jobId = "";
let V: Record<"kat" | "hm" | "screener" | "interviewer" | "interviewer2" | "director" | "none", Viewer>;
let cvIds: string[] = [];
let r1Ids: string[] = [];
let stages: ReturnType<typeof parseStages>;

beforeAll(async () => {
  await resetDb();
  const { users, gc } = await seedDemoPipeline();
  jobId = gc.id;
  stages = parseStages(gc.stagesJson);
  V = Object.fromEntries(await Promise.all(Object.entries(users).map(async ([k, u]) => [k, (await loadViewer(u.id))!]))) as typeof V;
  cvIds = (await db.candidate.findMany({ where: { roleId: jobId, stage: "cv_screening" }, orderBy: { number: "asc" } })).map((c) => c.id);
  r1Ids = (await db.candidate.findMany({ where: { roleId: jobId, stage: "round1" }, orderBy: { number: "asc" } })).map((c) => c.id);
}, 60_000);

const cand = (id: string) => db.candidate.findUniqueOrThrow({ where: { id }, include: { assignments: true, scores: true } });

describe("1–5. Top tabs, by person", () => {
  it.each([
    ["kat", true, true, true],
    ["hm", true, true, false],
    ["screener", false, false, false],
    ["interviewer", false, false, false],
    ["none", false, false, false],
  ] as const)("%s: Reports %s, HR information %s, audit log/EO %s; Jobs and Settings for all", (who, reports, hr, katOnly) => {
    expect(canSeeReports(V[who])).toBe(reports);
    expect(canSeeHrInformation(V[who])).toBe(hr);
    expect(canSeeAuditLog(V[who])).toBe(katOnly);
    expect(canSeeEqualOpportunities(V[who])).toBe(katOnly);
  });

  it("a person can hold several roles: Jo interviews on Graduate Consultant and manages Research Analyst", async () => {
    const research = await db.role.findUniqueOrThrow({ where: { slug: "research-analyst-2027" } });
    expect(V.interviewer2.managedJobIds).toEqual([research.id]);
    expect(canSeeCandidateRows(V.interviewer2, research.id, "prescreen")).toBe(true);
    expect(canSeeCandidateRows(V.interviewer2, jobId, "prescreen")).toBe(false);
  });
});

describe("All and Pre-screening", () => {
  it("Kat and the hiring manager see candidate rows; everyone else sees counts only", () => {
    for (const k of ["kat", "hm"] as const) expect(canSeeCandidateRows(V[k], jobId, "all")).toBe(true);
    for (const k of ["screener", "interviewer", "none"] as const) {
      expect(canSeeCandidateRows(V[k], jobId, "all")).toBe(false);
      expect(canSeeCandidateRows(V[k], jobId, "prescreen")).toBe(false);
    }
  });
});

describe("Names or IDs at each stage", () => {
  it("up to CV screening only Kat and the hiring manager see names", () => {
    for (const k of ["kat", "hm"] as const) expect(showName(V[k], jobId, stages, "cv_screening")).toBe(true);
    for (const k of ["screener", "interviewer", "none"] as const) expect(showName(V[k], jobId, stages, "cv_screening")).toBe(false);
  });
  it("from Round 1 everyone sees names", () => {
    for (const k of ["screener", "interviewer", "none"] as const) expect(showName(V[k], jobId, stages, "round1")).toBe(true);
  });
  it("the CV screening ranking shows IDs to non-managers", async () => {
    const r = await rankings(V.none, jobId, "cv_screening");
    expect(r.rows.every((x) => /^Candidate \d{3}$/.test(x.label))).toBe(true);
  });
});

describe("Who can open and score which candidates", () => {
  it("the screener opens only their assigned, released candidates; others can't open CV-stage applications", async () => {
    const opened = [];
    for (const id of cvIds) opened.push(canOpenApplication(V.screener, await cand(id), "cv_screening"));
    expect(opened.filter(Boolean).length).toBe(4); // Sam was assigned four
    for (const id of cvIds) {
      expect(canOpenApplication(V.interviewer, await cand(id), "cv_screening")).toBe(false);
      expect(canOpenApplication(V.none, await cand(id), "cv_screening")).toBe(false);
    }
  });

  it("an unassigned candidate can only be opened by Kat and the hiring manager", async () => {
    const unassigned = (await Promise.all(cvIds.map(cand))).find((c) => c.assignments.length === 0)!;
    expect(canOpenApplication(V.kat, unassigned, "cv_screening")).toBe(true);
    expect(canOpenApplication(V.hm, unassigned, "cv_screening")).toBe(true);
    expect(canOpenApplication(V.screener, unassigned, "cv_screening")).toBe(false);
  });

  it("only assigned interviewers can score in Round 1", async () => {
    await expect(saveScore(V.none, r1Ids[0], { items: DEFAULT_ROUND1_ITEMS(3), decision: "recommend", submit: true })).rejects.toThrow(/aren't assigned/);
    await expect(saveScore(V.screener, r1Ids[0], { items: DEFAULT_ROUND1_ITEMS(3), decision: "recommend", submit: true })).rejects.toThrow(/aren't assigned/);
    expect(canOpenApplication(V.interviewer, await cand(r1Ids[0]), "round1")).toBe(true);
    expect(canOpenApplication(V.none, await cand(r1Ids[0]), "round1")).toBe(false);
  });
});

describe("When scores, comments and rankings appear", () => {
  it("CV screening: scores, decisions and comments are visible live to everyone", async () => {
    const r = await rankings(V.none, jobId, "cv_screening");
    const scored = r.rows.filter((x) => x.scores.length);
    expect(scored.length).toBe(2);
    expect(scored[0].scores[0].comment).toBeTruthy();
    expect(scored[0].summary.find((s) => s.label === "Total")).toBeTruthy();
  });

  it("Round 1 before all scores are in: progress count for others; the interviewer who submitted sees that candidate's scores", async () => {
    const forNone = await rankings(V.none, jobId, "round1");
    expect(forNone.rows.every((x) => x.visibility === "progress_only")).toBe(true);
    expect(forNone.fully).toBe(0);

    const forAlex = await rankings(V.interviewer, jobId, "round1");
    expect(forAlex.rows.find((x) => x.candidateId === r1Ids[0])!.visibility).toBe("all");
    expect(forAlex.rows.find((x) => x.candidateId === r1Ids[1])!.visibility).toBe("own");

    const forJo = await rankings(V.interviewer2, jobId, "round1");
    const row = forJo.rows.find((x) => x.candidateId === r1Ids[0])!;
    expect(row.visibility).toBe("own");
    expect(row.scores.filter((s) => !s.mine)).toHaveLength(0); // can't see Alex's yet

    const forKat = await rankings(V.kat, jobId, "round1");
    expect(forKat.rows.every((x) => x.visibility === "all")).toBe(true);
  });

  it("once Jo submits, Jo sees Alex's score for that candidate", async () => {
    await saveScore(V.interviewer2, r1Ids[0], { items: DEFAULT_ROUND1_ITEMS(4), decision: "strong_recommend", overallComment: "Excellent synthesis.", submit: true });
    const forJo = await rankings(V.interviewer2, jobId, "round1");
    const row = forJo.rows.find((x) => x.candidateId === r1Ids[0])!;
    expect(row.visibility).toBe("all");
    expect(row.scores.map((s) => s.scorer).sort()).toEqual(["Alex Interviewer", "Jo Interviewer"]);
    expect(row.summary[0].value).toBe("28.0 / 32");
    expect(row.summary[0].band).toBe("Strong recommend");
  });

  it("'Release scores now' shows everything to everyone, with a logged early-release note", async () => {
    await expect(releaseScores(V.none, jobId, "round1")).rejects.toThrow(/Only Kat/);
    await releaseScores(V.hm, jobId, "round1");
    const forNone = await rankings(V.none, jobId, "round1");
    expect(forNone.release?.releasedBy).toContain("Hana");
    expect(forNone.rows.every((x) => x.visibility === "all")).toBe(true);
    expect(await db.auditLog.count({ where: { action: "release_scores" } })).toBe(1);
    await db.scoreRelease.deleteMany();
  });

  it("all scores in: everyone sees the round", async () => {
    await saveScore(V.interviewer, r1Ids[1], { items: DEFAULT_ROUND1_ITEMS(2), decision: "reject", submit: true });
    await saveScore(V.interviewer2, r1Ids[1], { items: DEFAULT_ROUND1_ITEMS(2), decision: "reject", submit: true });
    const forNone = await rankings(V.none, jobId, "round1");
    expect(forNone.allIn).toBe(true);
    expect(forNone.rows.every((x) => x.visibility === "all")).toBe(true);
    expect(forNone.rows[0].candidateId).toBe(r1Ids[0]); // ranked by average
  });
});

describe("Scoring rules", () => {
  it("scores lock on submit; only Kat can reopen", async () => {
    await expect(saveScore(V.interviewer, r1Ids[0], { items: DEFAULT_ROUND1_ITEMS(1), decision: "reject", submit: true })).rejects.toThrow(/locked/);
    const s = await db.score.findFirstOrThrow({ where: { candidateId: r1Ids[0], userId: V.interviewer.id } });
    await expect(reopenScore(V.hm, s.id, "x")).rejects.toThrow(/Only Kat/);
    await reopenScore(V.kat, s.id, "Typo in criterion 3");
    expect((await db.score.findUniqueOrThrow({ where: { id: s.id } })).submittedAt).toBeNull();
    await saveScore(V.interviewer, r1Ids[0], { items: DEFAULT_ROUND1_ITEMS(3), decision: "recommend", submit: true });
  });

  it("conflict of interest: only before submitting; stops scoring and alerts Kat", async () => {
    await expect(flagConflict(V.interviewer, r1Ids[0], "x")).rejects.toThrow(/already submitted/);
    const r2 = await db.candidate.findFirstOrThrow({ where: { roleId: jobId, stage: "round2" } });
    await flagConflict(V.director, r2.id, "Former colleague");
    const a = await db.assignment.findFirstOrThrow({ where: { candidateId: r2.id, userId: V.director.id } });
    expect(a.conflictFlaggedAt).not.toBeNull();
    await expect(saveScore(V.director, r2.id, { items: [], submit: false })).rejects.toThrow(/aren't assigned/);
    expect(await db.mockMailbox.count({ where: { toAddress: "kat@stlpartners.test", subject: { contains: "Conflict of interest" } } })).toBe(1);
  });

  it("scorers only recommend: their decision doesn't move the candidate", async () => {
    const c = await db.candidate.findUniqueOrThrow({ where: { id: r1Ids[1] } });
    expect(c.stage).toBe("round1");
    expect(c.outcome).toBe("active");
  });
});

describe("Stage decisions by Kat or the hiring manager", () => {
  it("only managers can progress or reject", async () => {
    await expect(progressCandidate(V.interviewer, r1Ids[0])).rejects.toThrow(/Only Kat/);
    await progressCandidate(V.hm, r1Ids[0]);
    expect((await db.candidate.findUniqueOrThrow({ where: { id: r1Ids[0] } })).stage).toBe("round2");
  });

  it("reject sends the stage's rejection email straight away", async () => {
    await rejectCandidate(V.kat, r1Ids[1], "Below the bar on the case");
    const c = await db.candidate.findUniqueOrThrow({ where: { id: r1Ids[1] }, include: { emails: true } });
    expect(c.outcome).toBe("rejected");
    expect(c.emails.find((e) => e.template === "round1Rejection")?.status).toBe("sent");
  });

  it("a Round 2 rejection needs Kat's feedback, which goes into the email", async () => {
    await expect(rejectCandidate(V.kat, r1Ids[0], "Close call")).rejects.toThrow(/feedback/);
    await rejectCandidate(V.kat, r1Ids[0], "Close call", { feedback: "Your presentation was well structured; the recommendation needed more evidence." });
    const e = await db.emailLog.findFirstOrThrow({ where: { candidateId: r1Ids[0], template: "round2Rejection" } });
    expect(e.body).toContain("more evidence");
  });

  it("Withdrawn and On hold are separate from rejections", async () => {
    await setCandidateOutcome(V.kat, cvIds[5], "on_hold", "Candidate travelling");
    expect((await db.candidate.findUniqueOrThrow({ where: { id: cvIds[5] } })).outcome).toBe("on_hold");
    await setCandidateOutcome(V.kat, cvIds[5], "active", "");
    await setCandidateOutcome(V.kat, cvIds[5], "withdrawn", "Accepted another offer");
    const c = await db.candidate.findUniqueOrThrow({ where: { id: cvIds[5] } });
    expect(c.outcome).toBe("withdrawn");
    expect(c.deleteAfter).not.toBeNull();
  });
});

describe("Data protection", () => {
  it("export contains everything, with scorers' names on comments; EO only in Kat's export", async () => {
    const id = cvIds[0];
    const forKat = await exportCandidate(V.kat, id);
    expect(forKat.scores[0].scorer).toBe("Sam Screener");
    expect(forKat.scores[0].comment).toBeTruthy();
    expect(forKat.emails.length).toBeGreaterThan(0);
    const forHm = await exportCandidate(V.hm, id);
    expect(forHm.equalOpportunities).toBeUndefined();
    await expect(exportCandidate(V.none, id)).rejects.toThrow();
  });

  it("retention deletes 6 months on, except under a legal hold, keeping anonymised totals", async () => {
    const rejected = r1Ids[1];
    const held = cvIds[5];
    await setLegalHold(V.kat, held, true, "Employment tribunal claim");
    await expect(setLegalHold(V.hm, held, false, "")).rejects.toThrow(/Only Kat/);
    const n = await runRetention(new Date(Date.now() + 200 * 24 * 3600_000));
    expect(n).toBeGreaterThanOrEqual(1);
    const gone = await db.candidate.findUniqueOrThrow({ where: { id: rejected }, include: { documents: true, emails: true } });
    expect(gone.anonymisedAt).not.toBeNull();
    expect(gone.email).toBe("");
    expect(gone.documents).toHaveLength(0);
    expect(gone.emails).toHaveLength(0);
    expect(gone.stage).toBe("round1"); // totals survive
    expect((await db.candidate.findUniqueOrThrow({ where: { id: held } })).anonymisedAt).toBeNull();
  });

  it("anonymising removes audit entries that identify the candidate", async () => {
    const id = cvIds[4];
    await anonymiseCandidate(id, "test", "Kat");
    expect(await db.auditLog.count({ where: { candidateId: id } })).toBe(0);
  });
});

describe("Correspondence both ways", () => {
  const amiraApps = () => db.candidate.findMany({ where: { emailKey: "amira.shah@example.com" }, include: { role: true } });

  it("an email to careers@ from an applicant's address is filed with their application", async () => {
    const apps = await amiraApps();
    const ra = apps.find((a) => a.role.title === "Research Analyst")!;
    const e = await receiveEmail({ from: "Amira Shah <AMIRA.SHAH@example.com>", subject: "Re: Research Analyst interview", body: "Tuesday works for me." });
    expect(e.candidateId).toBe(ra.id); // job title in the subject picks the application
    expect(e.direction).toBe("in");
    const other = await receiveEmail({ from: "amira.shah@example.com", subject: "A question", body: "Hi" });
    expect(apps.map((a) => a.id)).toContain(other.candidateId); // otherwise her newest application
    const exported = await exportCandidate(V.kat, ra.id);
    expect(JSON.stringify(exported)).toContain("Tuesday works for me.");
  });

  it("an email from an unknown address waits for Kat to file or discard it", async () => {
    const e = await receiveEmail({ from: "someone.new@example.net", subject: "Hello", body: "From my other address" });
    expect(e.candidateId).toBeNull();
    await expect(fileEmail(V.hm, e.id, cvIds[0])).rejects.toThrow(/Only Kat/);
    await fileEmail(V.kat, e.id, cvIds[0]);
    expect((await db.emailLog.findUniqueOrThrow({ where: { id: e.id } })).candidateId).toBe(cvIds[0]);
    await expect(discardEmail(V.kat, e.id)).rejects.toThrow(/already been filed/);
    const junk = await receiveEmail({ from: "news@example.net", subject: "Newsletter", body: "..." });
    await expect(discardEmail(V.none, junk.id)).rejects.toThrow(/Only Kat/);
    await discardEmail(V.kat, junk.id);
    expect(await db.emailLog.findUnique({ where: { id: junk.id } })).toBeNull();
  });

  it("Kat or the hiring manager can log an email that went outside the tool, such as a Round 2 invite", async () => {
    const at = new Date(Date.now() - 3600_000);
    const e = await logEmail(V.hm, cvIds[0], { direction: "out", at, subject: "Round 2 invite", body: "See you on Monday" });
    expect(e).toMatchObject({ source: "logged", status: "sent", fromAddress: "careers@stlpartners.com" });
    expect(e.loggedBy).toContain("Hana");
    await expect(logEmail(V.screener, cvIds[0], { direction: "in", at, subject: "x", body: "" })).rejects.toThrow(/Only Kat or the hiring manager/);
    await expect(logEmail(V.kat, cvIds[0], { direction: "in", at: new Date(Date.now() + 86_400_000), subject: "x", body: "" })).rejects.toThrow(/future/);
  });

  it("unfiled received emails are deleted 6 months after they arrive", async () => {
    const e = await receiveEmail({ from: "old@example.net", subject: "Old", body: "", receivedAt: new Date(Date.now() - 1000) });
    await deleteOldUnfiledEmails(new Date(Date.now() + 100 * 24 * 3600_000));
    expect(await db.emailLog.findUnique({ where: { id: e.id } })).not.toBeNull();
    await deleteOldUnfiledEmails(new Date(Date.now() + 190 * 24 * 3600_000));
    expect(await db.emailLog.findUnique({ where: { id: e.id } })).toBeNull();
  });
});

describe("Candidates tab: one profile per person across jobs", () => {
  const appsFor = (email: string) => db.candidate.findMany({ where: { emailKey: email.toLowerCase() }, orderBy: { submittedAt: "asc" } });

  it("only admins see the Candidates tab (a name search would get round blind scoring)", () => {
    expect(canSeeCandidates(V.kat)).toBe(true);
    for (const k of ["hm", "screener", "interviewer", "interviewer2", "director", "none"] as const) expect(canSeeCandidates(V[k])).toBe(false);
  });

  it("applications with the same email, ignoring capitals, join one profile", async () => {
    const amira = await appsFor("amira.shah@example.com");
    expect(amira).toHaveLength(2); // Research Analyst, then Graduate Consultant
    expect(amira[0].personId).toBeTruthy();
    expect(amira[1].personId).toBe(amira[0].personId);
  });

  it("search finds people by any part of their name or email, ignoring case", async () => {
    const r = await listProfiles("amira SHAH");
    expect(r).toHaveLength(1);
    expect(r[0].applications.map((a) => a.roleTitle).sort()).toEqual(["Graduate Consultant", "Research Analyst"]);
    expect(await listProfiles("example.org")).toHaveLength(1); // Ella's other email
    expect(await listProfiles("nobody-by-this-name")).toHaveLength(0);
  });

  it("Kat can merge two profiles for the same person, and split them again", async () => {
    const ella = await listProfiles("ella novak");
    expect(ella).toHaveLength(2); // different emails
    const [a, b] = ella;
    await expect(mergePeople(V.hm, a.personId, b.personId)).rejects.toThrow(/Only an admin/);
    await mergePeople(V.kat, a.personId, b.personId);
    const merged = await listProfiles("ella novak");
    expect(merged).toHaveLength(1);
    expect(merged[0].applications).toHaveLength(2);
    expect(await db.person.findUnique({ where: { id: b.personId } })).toBeNull();

    await expect(splitApplication(V.none, merged[0].applications[0].id)).rejects.toThrow(/Only an admin/);
    await splitApplication(V.kat, merged[0].applications[0].id);
    expect(await listProfiles("ella novak")).toHaveLength(2);
    await expect(splitApplication(V.kat, merged[0].applications[0].id)).rejects.toThrow(/only application/);
  });

  it("a new application from a known email joins the existing profile", async () => {
    await db.role.update({ where: { slug: "research-analyst-2027" }, data: { status: "Open" } });
    const app = { ...DEMO_CANDIDATES.reject, email: " TOM.REED@example.com " };
    const r = await submitApplication("research-analyst-2027", app, { fileName: "cv.pdf", data: demoCv(app) }, new Date("2026-10-25T09:00:00Z"));
    await db.role.update({ where: { slug: "research-analyst-2027" }, data: { status: "Interviewing" } });
    expect(r.ok).toBe(true);
    const tom = await appsFor("tom.reed@example.com");
    expect(tom).toHaveLength(2);
    expect(new Set(tom.map((t) => t.personId)).size).toBe(1);
  });

  it("deleting an application unlinks it from the profile; an empty profile is removed", async () => {
    const amira = await appsFor("amira.shah@example.com");
    const personId = amira[0].personId!;
    await anonymiseCandidate(amira[0].id, "test", "Kat");
    const gone = await db.candidate.findUniqueOrThrow({ where: { id: amira[0].id } });
    expect(gone.personId).toBeNull();
    expect(gone.emailKey).toBe("");
    expect(await db.person.findUnique({ where: { id: personId } })).not.toBeNull(); // still holds the other application
    await anonymiseCandidate(amira[1].id, "test", "Kat");
    expect(await db.person.findUnique({ where: { id: personId } })).toBeNull();
    expect(await listProfiles("amira")).toHaveLength(0);
  });
});

describe("Reminders", () => {
  it("one email per person listing every unscored candidate, at most once per 24 hours", async () => {
    await db.mockMailbox.deleteMany();
    const later = new Date(Date.now() + 25 * 3600_000);
    await runReminders(later);
    const toSam = await db.mockMailbox.findMany({ where: { toAddress: "sam@stlpartners.test", subject: { startsWith: "Reminder" } } });
    expect(toSam).toHaveLength(1);
    expect(toSam[0].subject).toContain("2 candidates");
    expect(toSam[0].body).toMatch(/Candidate \d{3}/);
    await runReminders(new Date(later.getTime() + 3600_000));
    expect(await db.mockMailbox.count({ where: { toAddress: "sam@stlpartners.test", subject: { startsWith: "Reminder" } } })).toBe(1);
  });
});
