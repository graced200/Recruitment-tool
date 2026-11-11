// Every rule and threshold lives here as a setting, never hard-coded in logic.
// Defaults come from the build spec; each cycle stores its own copy.

export type CycleSettings = {
  /** Latest accepted start month = close date month + this many months. */
  latestStartOffsetMonths: number;
  firstDegree: {
    /** UK classifications that pass. */
    passingClassifications: string[];
    /** GPA threshold, applied only when the GPA is out of `gpaScale`. */
    minGpa: number;
    gpaScale: number;
  };
  masters: {
    /** Masters grades that auto-reject (predicted versions count the same). */
    rejectingGrades: string[];
  };
  /** Hours between a rejection decision and the email going out. */
  rejectionEmailDelayHours: number;
  /** Local (Europe/London) time on the close date at which the form closes. */
  formCloseTimeLocal: string; // "HH:MM"
  round1: {
    lengthMinutes: number;
    /** Bookable windows per ISO weekday (1 = Monday). Times are Europe/London. */
    bookableWindows: Record<string, { start: string; end: string }[]>;
    minNoticeWorkingDays: number;
    bookingDeadlineDays: number;
    withdrawAfterReminderDays: number;
  };
};

export const DEFAULT_CYCLE_SETTINGS: CycleSettings = {
  latestStartOffsetMonths: 3,
  firstDegree: {
    passingClassifications: ["First", "2:1"],
    minGpa: 3.3,
    gpaScale: 4.0,
  },
  masters: { rejectingGrades: ["Pass"] },
  rejectionEmailDelayHours: 24,
  formCloseTimeLocal: "23:59",
  round1: {
    lengthMinutes: 60,
    bookableWindows: {
      "1": [{ start: "13:00", end: "17:30" }],
      "2": [{ start: "09:30", end: "12:00" }, { start: "13:00", end: "17:30" }],
      "3": [{ start: "09:30", end: "12:00" }, { start: "13:00", end: "17:30" }],
      "4": [{ start: "09:30", end: "12:00" }, { start: "13:00", end: "17:30" }],
      "5": [{ start: "09:30", end: "12:00" }],
    },
    minNoticeWorkingDays: 2,
    bookingDeadlineDays: 3,
    withdrawAfterReminderDays: 3,
  },
};

export type WrittenQuestion = {
  id: string;
  text: string;
  minWords: number;
  maxWords: number;
};

export const DEFAULT_QUESTIONS: WrittenQuestion[] = [
  {
    id: "q1",
    text: "Why are you interested in this role, and what experience from your studies, work or anything else has shaped that?",
    minWords: 200,
    maxWords: 300,
  },
  {
    id: "q2",
    text: "Pick a recent development in technology, business or society that interests you. Why is it particularly interesting to you, and what about your background makes it interesting to you?",
    minWords: 250,
    maxWords: 300,
  },
];

export function parseSettings(json: string): CycleSettings {
  // Merge over defaults so settings added in later phases have a value on older cycles.
  const stored = JSON.parse(json) as Partial<CycleSettings>;
  return {
    ...DEFAULT_CYCLE_SETTINGS,
    ...stored,
    firstDegree: { ...DEFAULT_CYCLE_SETTINGS.firstDegree, ...stored.firstDegree },
    masters: { ...DEFAULT_CYCLE_SETTINGS.masters, ...stored.masters },
    round1: { ...DEFAULT_CYCLE_SETTINGS.round1, ...stored.round1 },
  };
}
