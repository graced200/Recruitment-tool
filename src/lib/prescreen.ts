// The pre-screen is a pure function of the form answers and the cycle settings.
// No database, no clock, no side effects: everything it needs is passed in.

import type { CycleSettings } from "./settings";
import { findUniversity, type University } from "./universities";
import { formatMonth, latestStartMonth, monthIsAfter } from "./dates";

export type FirstDegreeGrade = "First" | "2:1" | "2:2" | "Third" | "GPA" | "International" | "NotStated";
export type MastersGrade = "Distinction" | "Merit" | "Pass" | "International";

export type PrescreenInput = {
  rightToWork: boolean;
  startMonth: string; // YYYY-MM
  graduationMonth?: string; // YYYY-MM, graduation or expected graduation
  firstDegree: {
    university: string;
    grade: FirstDegreeGrade;
    gpaScore?: number;
    gpaScale?: number;
    internationalGrade?: string;
  };
  masters?: {
    university: string;
    grade: MastersGrade;
    internationalGrade?: string;
  };
  answers: string[];
};

export type PrescreenContext = {
  settings: CycleSettings;
  closeDate: string; // YYYY-MM-DD
  /** Latest acceptable graduation date for the job (YYYY-MM-DD). Blank: no graduation check. */
  latestGraduationDate?: string | null;
  universities: University[];
};

export type CheckResult = "pass" | "reject" | "review" | "n/a";
export type Outcome = "pass" | "reject" | "review";

export type PrescreenCheck = {
  key: "rightToWork" | "startMonth" | "graduation" | "firstDegreeGrade" | "mastersGrade" | "university" | "writtenAnswers";
  label: string;
  result: CheckResult;
  reason: string;
};

export type PrescreenResult = { outcome: Outcome; checks: PrescreenCheck[] };

function checkRightToWork(input: PrescreenInput): PrescreenCheck {
  return input.rightToWork
    ? { key: "rightToWork", label: "Right to work", result: "pass", reason: "Has the right to work in the UK" }
    : { key: "rightToWork", label: "Right to work", result: "reject", reason: "No right to work in the UK" };
}

function checkStartMonth(input: PrescreenInput, ctx: PrescreenContext): PrescreenCheck {
  const latest = latestStartMonth(ctx.closeDate, ctx.settings.latestStartOffsetMonths);
  const label = "Start month";
  if (monthIsAfter(input.startMonth, latest)) {
    return {
      key: "startMonth",
      label,
      result: "reject",
      reason: `Available from ${formatMonth(input.startMonth)}, later than the latest accepted start of ${formatMonth(latest)}`,
    };
  }
  return {
    key: "startMonth",
    label,
    result: "pass",
    reason: `Available from ${formatMonth(input.startMonth)} (latest accepted: ${formatMonth(latest)})`,
  };
}

function checkGraduation(input: PrescreenInput, ctx: PrescreenContext): PrescreenCheck {
  const base = { key: "graduation" as const, label: "Graduation date" };
  if (!ctx.latestGraduationDate) return { ...base, result: "n/a", reason: "No graduation date limit for this job" };
  const latest = ctx.latestGraduationDate.slice(0, 7);
  if (!input.graduationMonth) return { ...base, result: "reject", reason: "Graduation date not given" };
  if (monthIsAfter(input.graduationMonth, latest)) {
    return { ...base, result: "reject", reason: `Graduates ${formatMonth(input.graduationMonth)}, later than the latest accepted ${formatMonth(latest)}` };
  }
  return { ...base, result: "pass", reason: `Graduates ${formatMonth(input.graduationMonth)} (latest accepted: ${formatMonth(latest)})` };
}

function checkFirstDegreeGrade(input: PrescreenInput, ctx: PrescreenContext): PrescreenCheck {
  const { grade, gpaScore, gpaScale, internationalGrade } = input.firstDegree;
  const s = ctx.settings.firstDegree;
  const base = { key: "firstDegreeGrade" as const, label: "First degree grade" };

  if (grade === "GPA") {
    if (gpaScore === undefined || gpaScale === undefined) {
      return { ...base, result: "review", reason: "GPA given without a score and scale" };
    }
    if (gpaScale !== s.gpaScale) {
      return { ...base, result: "review", reason: `GPA ${gpaScore} out of ${gpaScale}, not out of ${s.gpaScale.toFixed(1)}` };
    }
    if (gpaScore < s.minGpa) {
      return { ...base, result: "reject", reason: `GPA ${gpaScore} out of ${gpaScale}, below ${s.minGpa}` };
    }
    return { ...base, result: "pass", reason: `GPA ${gpaScore} out of ${gpaScale}` };
  }
  if (grade === "International") {
    return { ...base, result: "review", reason: `International grade: ${internationalGrade || "not given"}` };
  }
  if (grade === "NotStated") {
    return { ...base, result: "reject", reason: "Grade not stated" };
  }
  if (s.passingClassifications.includes(grade)) {
    return { ...base, result: "pass", reason: grade };
  }
  return { ...base, result: "reject", reason: `${grade}, below 2:1` };
}

function checkMastersGrade(input: PrescreenInput, ctx: PrescreenContext): PrescreenCheck {
  const base = { key: "mastersGrade" as const, label: "Masters grade" };
  const m = input.masters;
  if (!m) return { ...base, result: "n/a", reason: "No masters" };
  if (m.grade === "International") {
    return { ...base, result: "review", reason: `International grade: ${m.internationalGrade || "not given"}` };
  }
  if (ctx.settings.masters.rejectingGrades.includes(m.grade)) {
    return { ...base, result: "reject", reason: `Masters grade: ${m.grade}, below Merit` };
  }
  return { ...base, result: "pass", reason: m.grade };
}

function checkUniversity(input: PrescreenInput, ctx: PrescreenContext): PrescreenCheck {
  const base = { key: "university" as const, label: "University" };
  const first = findUniversity(ctx.universities, input.firstDegree.university);
  const masters = input.masters ? findUniversity(ctx.universities, input.masters.university) : undefined;
  const describe = (u: University) => `${u.name} (${u.basis.join(", ")})`;

  if (first?.topTier) {
    return { ...base, result: "pass", reason: `First degree at a top-tier university: ${describe(first)}` };
  }
  if (masters?.topTier) {
    // A top-tier masters offsets a first degree from a university that isn't top-tier.
    const firstName = first?.name ?? input.firstDegree.university;
    return {
      ...base,
      result: "pass",
      reason: `Masters at a top-tier university, ${describe(masters)}, offsets first degree at ${firstName}`,
    };
  }

  // A university not on the cycle's list can't be judged, so it is held for review, never auto-rejected.
  const unlisted: string[] = [];
  if (!first) unlisted.push(input.firstDegree.university);
  if (input.masters && !masters) unlisted.push(input.masters.university);
  if (unlisted.length > 0) {
    return { ...base, result: "review", reason: `Not on the cycle's university list: ${unlisted.join(", ")}` };
  }

  const names = [first!.name, masters?.name].filter(Boolean).join(" and ");
  return { ...base, result: "reject", reason: `Not a top-tier university: ${names}` };
}

function checkWrittenAnswers(input: PrescreenInput): PrescreenCheck {
  const base = { key: "writtenAnswers" as const, label: "Written questions" };
  const blank = input.answers.map((a, i) => (a.trim() === "" ? i + 1 : 0)).filter(Boolean);
  if (blank.length > 0) {
    return { ...base, result: "reject", reason: `Answer ${blank.join(" and ")} left blank` };
  }
  return { ...base, result: "pass", reason: "Both answered" };
}

export function runPrescreen(input: PrescreenInput, ctx: PrescreenContext): PrescreenResult {
  const checks = [
    checkRightToWork(input),
    checkStartMonth(input, ctx),
    checkGraduation(input, ctx),
    checkFirstDegreeGrade(input, ctx),
    checkMastersGrade(input, ctx),
    checkUniversity(input, ctx),
    checkWrittenAnswers(input),
  ];
  // Any auto-reject wins over a review flag; otherwise any review flag holds the application.
  const outcome: Outcome = checks.some((c) => c.result === "reject")
    ? "reject"
    : checks.some((c) => c.result === "review")
      ? "review"
      : "pass";
  return { outcome, checks };
}
