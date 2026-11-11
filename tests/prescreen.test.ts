import { describe, expect, it } from "vitest";
import { runPrescreen, type PrescreenInput, type PrescreenContext } from "@/lib/prescreen";
import { DEFAULT_CYCLE_SETTINGS } from "@/lib/settings";
import { SEED_UNIVERSITIES } from "@/lib/universities";
import { latestStartMonth, addMonths, ukLocalToInstant } from "@/lib/dates";

const ctx: PrescreenContext = {
  settings: DEFAULT_CYCLE_SETTINGS,
  closeDate: "2027-02-01",
  universities: SEED_UNIVERSITIES,
};

const base = (): PrescreenInput => ({
  rightToWork: true,
  startMonth: "2027-04",
  firstDegree: { university: "University of Bristol", grade: "2:1" },
  answers: ["An answer", "Another answer"],
});

const check = (input: PrescreenInput, key: string) =>
  runPrescreen(input, ctx).checks.find((c) => c.key === key)!;

describe("pre-screen: baseline", () => {
  it("passes a clean application", () => {
    expect(runPrescreen(base(), ctx).outcome).toBe("pass");
  });
});

describe("pre-screen: right to work", () => {
  it("auto-rejects with no right to work", () => {
    const r = runPrescreen({ ...base(), rightToWork: false }, ctx);
    expect(r.outcome).toBe("reject");
    expect(check({ ...base(), rightToWork: false }, "rightToWork").result).toBe("reject");
  });
});

describe("pre-screen: start month", () => {
  it("derives the latest start month as close date + 3 months", () => {
    expect(latestStartMonth("2027-02-01", 3)).toBe("2027-05");
    expect(addMonths("2027-11", 3)).toBe("2028-02");
  });
  it("accepts the latest start month itself", () => {
    expect(check({ ...base(), startMonth: "2027-05" }, "startMonth").result).toBe("pass");
  });
  it("auto-rejects a start month after the latest", () => {
    expect(check({ ...base(), startMonth: "2027-06" }, "startMonth").result).toBe("reject");
  });
  it("uses the offset setting, not a hard-coded 3", () => {
    const c = { ...ctx, settings: { ...ctx.settings, latestStartOffsetMonths: 6 } };
    expect(runPrescreen({ ...base(), startMonth: "2027-08" }, c).outcome).toBe("pass");
  });
});

describe("pre-screen: first degree grade", () => {
  it.each(["First", "2:1"] as const)("passes %s", (grade) => {
    expect(check({ ...base(), firstDegree: { ...base().firstDegree, grade } }, "firstDegreeGrade").result).toBe("pass");
  });
  it.each(["2:2", "Third"] as const)("auto-rejects %s", (grade) => {
    expect(check({ ...base(), firstDegree: { ...base().firstDegree, grade } }, "firstDegreeGrade").result).toBe("reject");
  });
  it("passes GPA 3.3 out of 4.0 (boundary)", () => {
    const fd = { ...base().firstDegree, grade: "GPA" as const, gpaScore: 3.3, gpaScale: 4.0 };
    expect(check({ ...base(), firstDegree: fd }, "firstDegreeGrade").result).toBe("pass");
  });
  it("auto-rejects GPA below 3.3 out of 4.0", () => {
    const fd = { ...base().firstDegree, grade: "GPA" as const, gpaScore: 3.29, gpaScale: 4.0 };
    expect(check({ ...base(), firstDegree: fd }, "firstDegreeGrade").result).toBe("reject");
  });
  it("holds for review a GPA not out of 4.0 (test plan #5: 3.5 out of 5.0)", () => {
    const fd = { ...base().firstDegree, grade: "GPA" as const, gpaScore: 3.5, gpaScale: 5.0 };
    const r = runPrescreen({ ...base(), firstDegree: fd }, ctx);
    expect(r.outcome).toBe("review");
  });
  it("holds for review an international grade", () => {
    const fd = { ...base().firstDegree, grade: "International" as const, internationalGrade: "15.2/20" };
    expect(check({ ...base(), firstDegree: fd }, "firstDegreeGrade").result).toBe("review");
  });
});

describe("pre-screen: masters grade", () => {
  it("is not applicable without a masters", () => {
    expect(check(base(), "mastersGrade").result).toBe("n/a");
  });
  it.each(["Distinction", "Merit"] as const)("passes %s", (grade) => {
    const i = { ...base(), masters: { university: "UCL", grade } };
    expect(check(i, "mastersGrade").result).toBe("pass");
  });
  it("auto-rejects a Pass, even with a strong first degree", () => {
    const i = { ...base(), firstDegree: { university: "Oxford", grade: "First" as const }, masters: { university: "UCL", grade: "Pass" as const } };
    expect(runPrescreen(i, ctx).outcome).toBe("reject");
  });
  it("holds for review an international masters grade", () => {
    const i = { ...base(), masters: { university: "UCL", grade: "International" as const, internationalGrade: "110/110" } };
    expect(check(i, "mastersGrade").result).toBe("review");
  });
});

describe("pre-screen: university", () => {
  it("passes any Russell Group university, whatever its ranking", () => {
    expect(check({ ...base(), firstDegree: { university: "Queen's University Belfast", grade: "2:1" } }, "university").result).toBe("pass");
  });
  it("passes a non-Russell-Group UK top 20 university", () => {
    expect(check({ ...base(), firstDegree: { university: "University of Bath", grade: "2:1" } }, "university").result).toBe("pass");
  });
  it("passes a QS global top 50 university", () => {
    expect(check({ ...base(), firstDegree: { university: "ETH Zurich", grade: "2:1" } }, "university").result).toBe("pass");
  });
  it("matches aliases and ignores case", () => {
    expect(check({ ...base(), firstDegree: { university: "lse", grade: "2:1" } }, "university").result).toBe("pass");
  });
  it("auto-rejects when neither university is top-tier", () => {
    const i = { ...base(), firstDegree: { university: "University of Leicester", grade: "2:1" as const } };
    expect(check(i, "university").result).toBe("reject");
  });
  it("lets a top-tier masters offset a first degree that isn't top-tier", () => {
    const i = {
      ...base(),
      firstDegree: { university: "University of Leicester", grade: "2:1" as const },
      masters: { university: "LSE", grade: "Merit" as const },
    };
    expect(check(i, "university").result).toBe("pass");
  });
  it("holds for review a university not on the list (never auto-rejects it)", () => {
    const i = { ...base(), firstDegree: { university: "Université de Lyon", grade: "2:1" as const } };
    expect(check(i, "university").result).toBe("review");
  });
  it("holds for review when the masters university is unlisted and the first degree isn't top-tier", () => {
    const i = {
      ...base(),
      firstDegree: { university: "University of Leicester", grade: "2:1" as const },
      masters: { university: "Some Unlisted University", grade: "Merit" as const },
    };
    expect(check(i, "university").result).toBe("review");
  });
});

describe("pre-screen: written answers", () => {
  it("auto-rejects a blank answer", () => {
    expect(check({ ...base(), answers: ["An answer", "   "] }, "writtenAnswers").result).toBe("reject");
  });
});

describe("pre-screen: combining outcomes", () => {
  it("auto-reject wins over review", () => {
    const i = {
      ...base(),
      rightToWork: false,
      firstDegree: { university: "Unlisted", grade: "International" as const, internationalGrade: "15/20" },
    };
    expect(runPrescreen(i, ctx).outcome).toBe("reject");
  });
  it("holds for review when nothing rejects and one or more checks flag review", () => {
    const i = { ...base(), firstDegree: { university: "Unlisted", grade: "International" as const, internationalGrade: "15/20" } };
    expect(runPrescreen(i, ctx).outcome).toBe("review");
  });
  it("gives a reason for every check", () => {
    for (const c of runPrescreen(base(), ctx).checks) expect(c.reason.length).toBeGreaterThan(0);
  });
});

describe("UK time", () => {
  it("handles GMT (winter)", () => {
    expect(ukLocalToInstant("2027-02-01", "23:59").toISOString()).toBe("2027-02-01T23:59:00.000Z");
  });
  it("handles BST (summer)", () => {
    expect(ukLocalToInstant("2027-07-01", "09:30").toISOString()).toBe("2027-07-01T08:30:00.000Z");
  });
});
