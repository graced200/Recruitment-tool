// Staff calendars, for scheduling interviews.
// The organiser (Kat or the hiring manager) sees what's in each interviewer's calendar, so they can
// judge whether something like "Focus time" or "Reading a report" could move. Entries marked Private
// in Outlook show only as "Private appointment". Nobody else sees calendar details.
// - Mock adapter (this mockup): made-up calendar entries for each person (the same every time for a
//   given person and day), plus the interviews already scheduled in the tool.
// - Microsoft 365 (phase 5): Outlook calendars through Microsoft Graph (getSchedule, or calendarView
//   with read access to staff calendars), and the calendar invite created in Outlook. Same interface.
// All times are Europe/London. Working hours are 09:00 to 17:30, Monday to Friday.
import { db } from "./db";
import { ukLocalToInstant } from "./dates";

/** Outlook "show as" status. */
export type ShowAs = "busy" | "tentative" | "oof" | "workingElsewhere";

export type CalendarEntry = {
  start: Date;
  end: Date;
  subject: string;
  showAs: ShowAs;
  isPrivate: boolean;
  /** An interview already scheduled in this tool. */
  isInterview?: boolean;
  interview?: { candidateId: string; candidateName: string; roleId: string; roleTitle: string; stageKey: string };
};
export type Person = { id: string; name: string; email: string };

export interface CalendarAdapter {
  readonly name: string;
  /** Calendar entries for each email address between two instants. */
  getEntries(emails: string[], from: Date, to: Date): Promise<Record<string, CalendarEntry[]>>;
}

export const DAY_START = "09:00";
export const DAY_END = "17:30";
export const STEP_MIN = 30;

const UK_TZ = "Europe/London";

/** The UK calendar date ("YYYY-MM-DD") of an instant. */
export function ukDate(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: UK_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** Add days to a "YYYY-MM-DD" date. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 Sunday … 6 Saturday
export const isWorkingDay = (date: string) => weekday(date) !== 0 && weekday(date) !== 6;

/** Monday of the week containing a date. */
export function mondayOf(date: string): string {
  const wd = weekday(date);
  return addDays(date, wd === 0 ? -6 : 1 - wd);
}

/** The date n working days after a date (weekends skipped; UK bank holidays not yet). */
export function addWorkingDays(date: string, n: number): string {
  let d = date;
  let left = n;
  while (left > 0) {
    d = addDays(d, 1);
    if (isWorkingDay(d)) left--;
  }
  return d;
}

const timeToMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const minToTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// ---- Mock calendars ----

function seededRandom(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const MOCK_ENTRIES: { subject: string; showAs: ShowAs; isPrivate?: boolean }[] = [
  { subject: "Focus time", showAs: "busy" },
  { subject: "Focus time", showAs: "busy" },
  { subject: "Reading: industry report", showAs: "busy" },
  { subject: "Client call", showAs: "busy" },
  { subject: "Team meeting", showAs: "busy" },
  { subject: "1:1", showAs: "busy" },
  { subject: "Project workshop", showAs: "busy" },
  { subject: "Internal review", showAs: "busy" },
  { subject: "Webinar", showAs: "tentative" },
  { subject: "Private appointment", showAs: "busy", isPrivate: true },
  { subject: "Out of office", showAs: "oof" },
];

/** Made-up calendar entries for one person on one working day: 0 to 3 entries of 30 to 120 minutes. */
export function mockMeetings(email: string, date: string): CalendarEntry[] {
  if (!isWorkingDay(date)) return [];
  const rnd = seededRandom(`${email.toLowerCase()}|${date}`);
  // Now and then a whole day out of office (leave, travel).
  if (rnd() < 0.06) {
    return [{ start: ukLocalToInstant(date, DAY_START), end: ukLocalToInstant(date, DAY_END), subject: rnd() < 0.5 ? "Annual leave" : "Out of office", showAs: "oof", isPrivate: false }];
  }
  const out: CalendarEntry[] = [];
  const count = Math.floor(rnd() * 4);
  for (let i = 0; i < count; i++) {
    const startMin = timeToMin(DAY_START) + Math.floor(rnd() * 16) * 30; // 09:00 to 16:30
    const len = (1 + Math.floor(rnd() * 4)) * 30;
    const kind = MOCK_ENTRIES[Math.floor(rnd() * MOCK_ENTRIES.length)];
    out.push({
      start: ukLocalToInstant(date, minToTime(startMin)),
      end: ukLocalToInstant(date, minToTime(Math.min(startMin + len, timeToMin("18:00")))),
      subject: kind.subject,
      showAs: kind.showAs,
      isPrivate: !!kind.isPrivate,
    });
  }
  return out;
}

/** Interviews already scheduled in the tool, as calendar entries for everyone invited to them. */
async function scheduledInterviews(from: Date, to: Date): Promise<{ emails: string[]; entry: CalendarEntry }[]> {
  const invites = await db.emailLog.findMany({
    where: { kind: "interview_invite", interviewAt: { lt: to, gte: new Date(from.getTime() - 8 * 3600_000) }, status: { not: "cancelled" } },
    select: {
      interviewAt: true, durationMin: true, invitedJson: true, stage: true,
      candidate: { select: { id: true, firstName: true, lastName: true, roleId: true, stage: true, role: { select: { title: true } } } },
    },
  });
  return invites.map((i) => ({
    emails: (JSON.parse(i.invitedJson ?? "[]") as Person[]).map((p) => p.email.toLowerCase()),
    entry: {
      start: i.interviewAt!,
      end: new Date(i.interviewAt!.getTime() + (i.durationMin ?? 60) * 60_000),
      subject: `Interview${i.candidate ? ` (${i.candidate.role.title})` : ""}`,
      showAs: "busy",
      isPrivate: false,
      isInterview: true,
      interview: i.candidate
        ? { candidateId: i.candidate.id, candidateName: `${i.candidate.firstName} ${i.candidate.lastName}`, roleId: i.candidate.roleId, roleTitle: i.candidate.role.title, stageKey: i.stage ?? i.candidate.stage }
        : undefined,
    },
  }));
}

export const mockCalendarAdapter: CalendarAdapter = {
  name: "mock",
  async getEntries(emails, from, to) {
    const interviews = await scheduledInterviews(from, to);
    const out: Record<string, CalendarEntry[]> = {};
    for (const email of emails) {
      const entries: CalendarEntry[] = [];
      for (let d = ukDate(from); d <= ukDate(to); d = addDays(d, 1)) entries.push(...mockMeetings(email, d));
      for (const i of interviews) if (i.emails.includes(email.toLowerCase())) entries.push(i.entry);
      out[email] = entries.filter((b) => b.end > from && b.start < to);
    }
    return out;
  },
};

export function getCalendarAdapter(): CalendarAdapter {
  const which = process.env.CALENDAR_ADAPTER ?? "mock";
  if (which === "mock") return mockCalendarAdapter;
  throw new Error(`Calendar adapter "${which}" is not available yet (Microsoft 365 arrives in phase 5)`);
}

// ---- Availability ----

/**
 * Something in an interviewer's calendar at a proposed time. A "hard" clash (out of office, or
 * another interview in the tool) can't be booked over; anything else the organiser may book over
 * once they've checked with the person.
 */
export type Clash = { name: string; subject: string; showAs: ShowAs; hard: boolean };

export type Slot = { start: Date; end: Date; date: string; time: string; clashes: Clash[] };
export type DayGrid = { date: string; slots: Slot[] };

const isHard = (e: CalendarEntry) => !!e.isInterview || e.showAs === "oof";
/** What the organiser sees: private entries never show their details. */
export const shownSubject = (e: CalendarEntry) => (e.isPrivate ? "Private appointment" : e.subject);

function clashesFor(people: Person[], entries: Record<string, CalendarEntry[]>, start: Date, end: Date): Clash[] {
  return people.flatMap((p) =>
    (entries[p.email] ?? [])
      .filter((e) => e.start < end && e.end > start)
      .map((e) => ({ name: p.name, subject: shownSubject(e), showAs: e.showAs, hard: isHard(e) })),
  );
}

/**
 * Every start time on the given working days (every 30 minutes, ending by 17:30), with what's in each
 * person's calendar then. A slot is free when there are no clashes. Slots before `notBefore` are left out.
 */
export async function availability(people: Person[], dates: string[], durationMin: number, notBefore: Date): Promise<DayGrid[]> {
  const days = dates.filter(isWorkingDay);
  if (days.length === 0) return [];
  const from = ukLocalToInstant(days[0], DAY_START);
  const to = ukLocalToInstant(days[days.length - 1], DAY_END);
  const entries = await getCalendarAdapter().getEntries(people.map((p) => p.email), from, to);
  return days.map((date) => {
    const slots: Slot[] = [];
    for (let m = timeToMin(DAY_START); m + durationMin <= timeToMin(DAY_END); m += STEP_MIN) {
      const start = ukLocalToInstant(date, minToTime(m));
      const end = new Date(start.getTime() + durationMin * 60_000);
      if (start < notBefore) continue;
      slots.push({ start, end, date, time: minToTime(m), clashes: clashesFor(people, entries, start, end) });
    }
    return { date, slots };
  });
}

/** What's in these people's calendars for an interview at this time. */
export async function clashesAt(people: Person[], start: Date, durationMin: number): Promise<Clash[]> {
  const end = new Date(start.getTime() + durationMin * 60_000);
  const entries = await getCalendarAdapter().getEntries(people.map((p) => p.email), start, end);
  return clashesFor(people, entries, start, end);
}

/** "Alex Interviewer: Focus time" */
export const describeClash = (c: Clash) => `${c.name}: ${c.subject}${c.showAs === "tentative" ? " (tentative)" : ""}`;
