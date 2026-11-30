// The Calendar tab: STL staff calendars alongside the interviews scheduled in the tool.
// - Kat and hiring managers see everyone's calendar (they organise interviews). Entries marked
//   Private in Outlook show only as "Private appointment".
// - Everyone else sees only their own calendar and the interviews they're on.
// - An interview shows the candidate's name only to the people invited and to Kat or that job's
//   hiring manager; anyone else sees "Interview (job title)".
import { db } from "./db";
import { canSeeStaffCalendar, isJobManager, type Viewer } from "./access";
import { addDays, DAY_END, DAY_START, getCalendarAdapter, shownSubject, ukDate, type CalendarEntry, type Person } from "./calendar";
import { ukLocalToInstant } from "./dates";

export type Show = "all" | "interviews" | "oof";

export type DisplayEntry = {
  start: Date;
  end: Date;
  time: string; // "09:30–10:30", or "All day"
  label: string;
  kind: "interview" | "oof" | "tentative" | "busy";
  href?: string;
};

export type CalendarRow = { person: Person; isMe: boolean; days: { date: string; entries: DisplayEntry[] }[] };

const ukTime = (at: Date) => at.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });

function display(v: Viewer, owner: Person, e: CalendarEntry, date: string): DisplayEntry {
  const allDay = e.start <= ukLocalToInstant(date, DAY_START) && e.end >= ukLocalToInstant(date, DAY_END);
  const time = allDay ? "All day" : `${ukTime(e.start)}–${ukTime(e.end)}`;
  if (e.isInterview && e.interview) {
    const i = e.interview;
    const named = owner.id === v.id || isJobManager(v, i.roleId);
    return {
      start: e.start, end: e.end, time, kind: "interview",
      label: named ? `Interview: ${i.candidateName} (${i.roleTitle})` : `Interview (${i.roleTitle})`,
      href: named ? `/jobs/${i.roleId}/${i.stageKey}?c=${i.candidateId}` : undefined,
    };
  }
  return {
    start: e.start, end: e.end, time,
    label: shownSubject(e),
    kind: e.showAs === "oof" ? "oof" : e.showAs === "tentative" ? "tentative" : "busy",
  };
}

const keep = (show: Show, e: DisplayEntry) => show === "all" || (show === "interviews" ? e.kind === "interview" : e.kind === "oof");

/** Calendar rows for the dates given (one per person the viewer may see), filtered by name and type. */
export async function staffCalendar(v: Viewer, dates: string[], opts: { q?: string; show?: Show } = {}): Promise<CalendarRow[]> {
  const show = opts.show ?? "all";
  const everyone = canSeeStaffCalendar(v);
  const staff = await db.user.findMany({ where: { active: true, ...(everyone ? {} : { id: v.id }) }, orderBy: { name: "asc" } });
  const terms = (opts.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const people: Person[] = staff
    .filter((u) => terms.every((t) => u.name.toLowerCase().includes(t)))
    .map((u) => ({ id: u.id, name: u.name, email: u.email }));
  if (people.length === 0 || dates.length === 0) return [];
  const from = ukLocalToInstant(dates[0], "00:00");
  const to = ukLocalToInstant(addDays(dates[dates.length - 1], 1), "00:00");
  const entries = await getCalendarAdapter().getEntries(people.map((p) => p.email), from, to);
  return people.map((p) => ({
    person: p,
    isMe: p.id === v.id,
    days: dates.map((date) => ({
      date,
      entries: (entries[p.email] ?? [])
        .filter((e) => ukDate(e.start) === date)
        .sort((a, b) => a.start.getTime() - b.start.getTime())
        .map((e) => display(v, p, e, date))
        .filter((e) => keep(show, e)),
    })),
  }));
}

/** Who the viewer can see is out of office today, for the summary line. */
export async function outOfOfficeToday(v: Viewer, now = new Date()): Promise<string[]> {
  const rows = await staffCalendar(v, [ukDate(now)], { show: "oof" });
  return rows.filter((r) => r.days[0].entries.length > 0).map((r) => r.person.name);
}
