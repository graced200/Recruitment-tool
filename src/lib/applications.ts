import { randomBytes } from "node:crypto";
import { db } from "./db";
import { audit } from "./audit";
import { runPrescreen, type Outcome, type PrescreenInput, type FirstDegreeGrade, type MastersGrade } from "./prescreen";
import { buildApplicationSchema, type ApplicationData } from "./validation";
import { getRoleWithCurrentCycle, isFormOpen } from "./roles";
import { cancelPending, scheduleEmail, sendNow } from "./mail/queue";
import { CV_MAX_BYTES } from "./formOptions";
import { parseSettings } from "./settings";
import { prepareRedaction } from "./screening";
import { detectCvType, MIME, storeEncrypted } from "./storage";

export const STATUS = {
  applied: "Applied",
  held: "Held for review",
  passed: "Pre-screen passed",
  rejected: "Rejected",
} as const;

export function statusForOutcome(o: Outcome): { status: string; rejectedStage: string | null } {
  if (o === "pass") return { status: STATUS.passed, rejectedStage: null };
  if (o === "review") return { status: STATUS.held, rejectedStage: null };
  return { status: STATUS.rejected, rejectedStage: "Pre-screen" };
}

export function toPrescreenInput(d: ApplicationData, questionIds: string[]): PrescreenInput {
  return {
    rightToWork: d.rightToWork === "yes",
    startMonth: d.startMonth,
    firstDegree: {
      university: d.fdUniversity,
      grade: d.fdGrade as FirstDegreeGrade,
      gpaScore: d.fdGpaScore,
      gpaScale: d.fdGpaScale,
      internationalGrade: d.fdInternationalGrade,
    },
    masters:
      d.hasMasters === "yes"
        ? { university: d.mUniversity!, grade: d.mGrade as MastersGrade, internationalGrade: d.mInternationalGrade }
        : undefined,
    answers: questionIds.map((id) => (d.answers as Record<string, string>)[id] ?? ""),
  };
}

export type CvUpload = { fileName: string; data: Buffer };

export type SubmitResult =
  | { ok: true; candidateId: string; outcome: Outcome }
  | { ok: false; errors: Record<string, string> };

export async function submitApplication(
  slug: string,
  raw: unknown,
  cv: CvUpload | null,
  now = new Date(),
): Promise<SubmitResult> {
  const ctx = await getRoleWithCurrentCycle(slug);
  if (!ctx) return { ok: false, errors: { form: "This role isn't open for applications" } };
  if (!isFormOpen(ctx, now)) return { ok: false, errors: { form: "Applications for this role have closed" } };

  const parsed = buildApplicationSchema(ctx.questions).safeParse(raw);
  const errors: Record<string, string> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const k = issue.path.join(".");
      errors[k] ??= issue.message;
    }
  }

  let cvType: ReturnType<typeof detectCvType> = null;
  if (!cv || cv.data.length === 0) errors.cv = "Please upload your CV";
  else if (cv.data.length > CV_MAX_BYTES) errors.cv = "Your CV must be 5MB or smaller";
  else if (!(cvType = detectCvType(cv.data, cv.fileName))) errors.cv = "Your CV must be a PDF or Word document";

  if (!parsed.success || Object.keys(errors).length > 0) return { ok: false, errors };
  const d = parsed.data;

  const pre = runPrescreen(toPrescreenInput(d, ctx.questions.map((q) => q.id)), {
    settings: ctx.settings,
    closeDate: ctx.cycle.closeDate,
    universities: ctx.universities,
  });
  const { status, rejectedStage } = statusForOutcome(pre.outcome);

  // Equal opportunities answers go to their own table, linked only by a random ref.
  const eoAnswers = Object.fromEntries(Object.entries(d.eo ?? {}).filter(([, v]) => v));
  let eoRef: string | null = null;
  if (Object.keys(eoAnswers).length > 0) {
    eoRef = randomBytes(16).toString("hex");
    await db.equalOpportunities.create({ data: { ref: eoRef, answersJson: JSON.stringify(eoAnswers) } });
  }

  const storageKey = await storeEncrypted(cv!.data);

  const application = {
    firstDegree: {
      university: d.fdUniversity, country: d.fdCountry, subject: d.fdSubject, grade: d.fdGrade,
      gpaScore: d.fdGpaScore, gpaScale: d.fdGpaScale, internationalGrade: d.fdInternationalGrade, status: d.fdStatus,
    },
    masters: d.hasMasters === "yes"
      ? { university: d.mUniversity, subject: d.mSubject, grade: d.mGrade, status: d.mPredicted, internationalGrade: d.mInternationalGrade }
      : null,
    answers: d.answers,
    declarations: { accurate: true, privacy: true, at: now.toISOString() },
  };

  const candidate = await db.candidate.create({
    data: {
      roleId: ctx.role.id,
      cycleId: ctx.cycle.id,
      status,
      rejectedStage,
      firstName: d.firstName,
      lastName: d.lastName,
      email: d.email,
      phone: d.phone,
      linkedIn: d.linkedIn || null,
      source: d.source,
      sourceOther: d.sourceOther || null,
      rightToWork: d.rightToWork === "yes",
      needsSponsorship: d.rightToWork === "yes" ? d.needsSponsorship === "yes" : null,
      startMonth: d.startMonth,
      applicationJson: JSON.stringify(application),
      adjustments: d.adjustments || null,
      eoRef,
      prescreenOutcome: pre.outcome,
      prescreenChecks: JSON.stringify(pre.checks),
      submittedAt: now,
      documents: {
        create: {
          kind: "cv_original",
          fileName: cv!.fileName,
          mimeType: MIME[cvType!],
          sizeBytes: cv!.data.length,
          storageKey,
        },
      },
    },
  });

  await audit("create", { candidateId: candidate.id, actor: "Candidate", detail: `Applied; pre-screen ${pre.outcome}` });
  await sendNow({ candidateId: candidate.id, template: "confirmation" });
  if (pre.outcome === "reject") {
    await schedulePrescreenRejection(candidate.id, ctx.settings.rejectionEmailDelayHours, now);
  }
  // Redact on upload. If the text can't be read, Kat prepares the redacted copy by hand.
  try {
    await prepareRedaction(candidate.id);
  } catch (e) {
    console.error("Redaction failed", e);
  }
  return { ok: true, candidateId: candidate.id, outcome: pre.outcome };
}

async function schedulePrescreenRejection(candidateId: string, delayHours: number, from: Date) {
  return scheduleEmail({
    candidateId,
    template: "prescreenRejection",
    sendAfter: new Date(from.getTime() + delayHours * 3600_000),
  });
}

/** Kat overrides the pre-screen outcome. Logged; rejection emails follow the outcome. */
export async function overridePrescreen(candidateId: string, outcome: Outcome, reason: string, actor: string, now = new Date()) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { cycle: true } });
  const before = c.overrideOutcome ?? c.prescreenOutcome;
  if (!reason.trim()) throw new Error("Give a reason for the override");

  const { status, rejectedStage } = statusForOutcome(outcome);
  await db.candidate.update({
    where: { id: candidateId },
    data: { overrideOutcome: outcome, overrideReason: reason, overrideBy: actor, overrideAt: now, status, rejectedStage },
  });
  await audit("override", { candidateId, actor, detail: `Pre-screen ${before} → ${outcome}: ${reason}` });

  if (outcome === "reject" && before !== "reject") {
    await schedulePrescreenRejection(candidateId, parseSettings(c.cycle.settingsJson).rejectionEmailDelayHours, now);
  } else if (outcome !== "reject" && before === "reject") {
    await cancelPending(candidateId, "prescreenRejection", actor);
  }
}

export const MANUAL_CHECKS = [
  { key: "cvLength", label: "CV length: 2 pages max" },
  { key: "companyName", label: "No wrong company name in the application" },
  { key: "english", label: "Level of English" },
] as const;

export async function setManualCheck(candidateId: string, key: string, value: "ok" | "issue" | null, actor: string) {
  if (!MANUAL_CHECKS.some((m) => m.key === key)) throw new Error("Unknown check");
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId } });
  const checks = { ...JSON.parse(c.manualChecksJson), [key]: value };
  await db.candidate.update({ where: { id: candidateId }, data: { manualChecksJson: JSON.stringify(checks) } });
  await audit("manual_check", { candidateId, actor, detail: `${key}: ${value ?? "cleared"}` });
}
