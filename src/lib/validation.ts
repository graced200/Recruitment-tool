import { z } from "zod";
import type { WrittenQuestion } from "./settings";
import { countWords } from "./wordcount";
import { EO_QUESTIONS, FIRST_DEGREE_GRADES, MASTERS_GRADES, SOURCE_OPTIONS } from "./formOptions";

const req = (label: string) => z.string().trim().min(1, `${label} is required`);
const yesNo = z.enum(["yes", "no"], { message: "Please choose yes or no" });
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a start month");

/** Build the application schema for a role, using that role's word limits. */
export function buildApplicationSchema(questions: WrittenQuestion[]) {
  const answers = z.object(
    Object.fromEntries(
      questions.map((q, i) => [
        q.id,
        z
          .string()
          .trim()
          .min(1, `Answer to question ${i + 1} is required`)
          .refine((s) => countWords(s) >= q.minWords && countWords(s) <= q.maxWords, {
            message: `Question ${i + 1} must be ${q.minWords}–${q.maxWords} words`,
          }),
      ]),
    ),
  );

  const eo = z.object(
    Object.fromEntries(
      EO_QUESTIONS.map((q) => [q.id, z.union([z.enum(q.options as [string, ...string[]]), z.literal("")]).optional()]),
    ),
  );

  return z
    .object({
      firstName: req("First name"),
      lastName: req("Last name"),
      email: z.string().trim().email("Enter a valid email address"),
      phone: req("Phone").regex(/^[+\d][\d\s()-]{6,}$/, "Enter a valid phone number"),
      linkedIn: z.string().trim().optional().or(z.literal("")),
      source: z.enum(SOURCE_OPTIONS, { message: "Tell us how you heard about the role" }),
      sourceOther: z.string().trim().optional(),

      rightToWork: yesNo,
      needsSponsorship: yesNo.optional(),
      startMonth: month,
      graduationMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/,"Enter your graduation date (or expected date)"),

      fdUniversity: req("University"),
      fdCountry: req("Country"),
      fdSubject: req("Subject"),
      fdGrade: z.enum(FIRST_DEGREE_GRADES.map((g) => g.value) as [string, ...string[]], { message: "Choose a grade" }),
      fdGpaScore: z.coerce.number().positive().optional(),
      fdGpaScale: z.coerce.number().positive().optional(),
      fdInternationalGrade: z.string().trim().optional(),
      fdStatus: z.enum(["achieved", "predicted"], { message: "Is the grade achieved or predicted?" }),

      hasMasters: yesNo,
      mUniversity: z.string().trim().optional(),
      mSubject: z.string().trim().optional(),
      mGrade: z.enum(MASTERS_GRADES.map((g) => g.value) as [string, ...string[]]).optional(),
      mPredicted: z.enum(["achieved", "predicted"]).optional(),
      mInternationalGrade: z.string().trim().optional(),

      answers,
      adjustments: z.string().trim().max(2000).optional(),
      eo: eo.optional(),
      eoConsent: z.boolean().optional(),

      declAccurate: z.literal(true, { message: "Please confirm the information is accurate" }),
      declPrivacy: z.literal(true, { message: "Please agree to the data processing terms" }),
    })
    .superRefine((v, ctx) => {
      const need = (cond: boolean, path: string, message: string) => {
        if (cond) ctx.addIssue({ code: "custom", path: [path], message });
      };
      need(v.source === "Other" && !v.sourceOther, "sourceOther", "Tell us where you heard about the role");
      need(v.rightToWork === "yes" && !v.needsSponsorship, "needsSponsorship", "Please choose yes or no");
      if (v.fdGrade === "GPA") {
        need(v.fdGpaScore === undefined, "fdGpaScore", "Enter your GPA");
        need(v.fdGpaScale === undefined, "fdGpaScale", "Enter the GPA scale, for example 4.0");
        need(
          v.fdGpaScore !== undefined && v.fdGpaScale !== undefined && v.fdGpaScore > v.fdGpaScale,
          "fdGpaScore",
          "GPA can't be higher than the scale",
        );
      }
      need(v.fdGrade === "International" && !v.fdInternationalGrade, "fdInternationalGrade", "Enter your grade");
      if (v.hasMasters === "yes") {
        need(!v.mUniversity, "mUniversity", "University is required");
        need(!v.mSubject, "mSubject", "Subject is required");
        need(!v.mGrade, "mGrade", "Choose a grade");
        need(!v.mPredicted, "mPredicted", "Is the grade achieved or predicted?");
        need(v.mGrade === "International" && !v.mInternationalGrade, "mInternationalGrade", "Enter your grade");
      }
    });
}

export type ApplicationData = z.infer<ReturnType<typeof buildApplicationSchema>>;

/** Turn the posted form into the shape the schema expects. */
export function formDataToObject(fd: FormData, questions: WrittenQuestion[]): Record<string, unknown> {
  const s = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" && v.trim() !== "" ? v : undefined;
  };
  const obj: Record<string, unknown> = {};
  for (const k of [
    "firstName", "lastName", "email", "phone", "linkedIn", "source", "sourceOther",
    "rightToWork", "needsSponsorship", "startMonth", "graduationMonth",
    "fdUniversity", "fdCountry", "fdSubject", "fdGrade", "fdGpaScore", "fdGpaScale", "fdInternationalGrade", "fdStatus",
    "hasMasters", "mUniversity", "mSubject", "mGrade", "mPredicted", "mInternationalGrade", "adjustments",
  ]) obj[k] = s(k);
  obj.answers = Object.fromEntries(questions.map((q) => [q.id, (fd.get(`answer_${q.id}`) as string) ?? ""]));
  obj.eo = Object.fromEntries(EO_QUESTIONS.map((q) => [q.id, s(`eo_${q.id}`) ?? ""]));
  obj.declAccurate = fd.get("declAccurate") === "on";
  obj.declPrivacy = fd.get("declPrivacy") === "on";
  obj.eoConsent = fd.get("eoConsent") === "on";
  return obj;
}
