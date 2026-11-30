import { randomBytes } from "node:crypto";
import { db } from "./db";
import { audit } from "./audit";
import { runPrescreen, type Outcome, type PrescreenInput, type FirstDegreeGrade, type MastersGrade } from "./prescreen";
import { buildApplicationSchema, type ApplicationData } from "./validation";
import { getRoleWithCurrentCycle, isFormOpen } from "./roles";
import { sendNow } from "./mail/queue";
import { CV_MAX_BYTES } from "./formOptions";
import { prepareRedaction } from "./screening";
import { detectCvType, MIME, storeEncrypted } from "./storage";
import { parseStages } from "./stages";
import { emailKey, personForEmail } from "./people";

/** Where the automatic pre-screen puts a new application. Nobody is rejected without a person confirming it. */
export function prescreenStateFor(o: Outcome): string {
  return o === "pass" ? "awaiting_manual" : o === "review" ? "held" : "pending_auto_reject";
}

export function toPrescreenInput(d: ApplicationData, questionIds: string[]): PrescreenInput {
  return {
    rightToWork: d.rightToWork === "yes",
    startMonth: d.startMonth,
    graduationMonth: d.graduationMonth,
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

export async function submitApplication(slug: string, raw: unknown, cv: CvUpload | null, now = new Date()): Promise<SubmitResult> {
  const ctx = await getRoleWithCurrentCycle(slug);
  if (!ctx) return { ok: false, errors: { form: "This job isn't open for applications" } };
  if (!isFormOpen(ctx, now)) return { ok: false, errors: { form: "Applications for this job have closed" } };

  const parsed = buildApplicationSchema(ctx.questions).safeParse(raw);
  const errors: Record<string, string> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors[issue.path.join(".")] ??= issue.message;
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
    latestGraduationDate: ctx.cycle.latestGraduationDate,
    universities: ctx.universities,
  });

  // Equal opportunities answers are kept only with explicit consent, in their own table,
  // linked only by a random ref.
  const eoAnswers = d.eoConsent ? Object.fromEntries(Object.entries(d.eo ?? {}).filter(([, v]) => v)) : {};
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
    declarations: { accurate: true, privacy: true, eoConsent: !!d.eoConsent, at: now.toISOString() },
  };
  const prescreenStage = parseStages(ctx.role.stagesJson).find((s) => s.kind === "prescreen")!.key;

  const candidate = await db.$transaction(async (tx) => {
    const last = await tx.candidate.findFirst({ where: { roleId: ctx.role.id }, orderBy: { number: "desc" }, select: { number: true } });
    // Same email as an earlier application (any job) → same candidate profile.
    const personId = await personForEmail(tx, d.email);
    return tx.candidate.create({
      data: {
        roleId: ctx.role.id,
        cycleId: ctx.cycle.id,
        number: (last?.number ?? 0) + 1,
        personId,
        emailKey: emailKey(d.email),
        stage: prescreenStage,
        outcome: "active",
        stageEnteredAt: now,
        prescreenState: prescreenStateFor(pre.outcome),
        prescreenOutcome: pre.outcome,
        prescreenChecks: JSON.stringify(pre.checks),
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
        graduationMonth: d.graduationMonth,
        applicationJson: JSON.stringify(application),
        adjustments: d.adjustments || null,
        eoRef,
        submittedAt: now,
        history: { create: { stage: prescreenStage, enteredAt: now } },
        documents: {
          create: { kind: "cv_original", fileName: cv!.fileName, mimeType: MIME[cvType!], sizeBytes: cv!.data.length, storageKey },
        },
      },
    });
  });

  await audit("create", { candidateId: candidate.id, roleId: ctx.role.id, actor: "Candidate", detail: `Applied; automatic pre-screen: ${pre.outcome}` });
  await sendNow({ candidateId: candidate.id, template: "confirmation" });
  // Redact on upload. If the text can't be read, Kat or the hiring manager prepares the redacted copy by hand.
  try {
    await prepareRedaction(candidate.id);
  } catch (e) {
    console.error("Redaction failed", e);
  }
  return { ok: true, candidateId: candidate.id, outcome: pre.outcome };
}

export const MANUAL_CHECKS = [
  { key: "cvLength", label: "CV no more than 2 pages (1 preferred)" },
  { key: "companyName", label: "No wrong company name" },
  { key: "english", label: "Level of English" },
  { key: "matchesCv", label: "Form answers match the CV (e.g. degree grade, university)" },
] as const;
