// Interview scheduling.
// - Round 2 (in person): the organiser (Kat or the hiring manager) picks the interviewers and a time
//   using their calendar availability, chooses an invite template, and the tool sends the invite from
//   careers@ and a calendar invite to each interviewer.
// - Round 1 (Microsoft Teams): the organiser can schedule it the same way, or leave the candidate to
//   book their own slot (phase 3), offered only times when the whole panel is free, at least 2 working
//   days ahead; `round1Offer` works those times out.
// In both, the organiser sees what's in the interviewers' calendars (Private entries hidden) and can
// book over something movable, such as focus time, once they've checked with the person.
// The invite is kept in the candidate's correspondence with the round, time and who was invited.
import { db } from "./db";
import { audit } from "./audit";
import { isJobManager, type Viewer } from "./access";
import { addWorkingDays, availability, clashesAt, describeClash, ukDate, type Person } from "./calendar";
import { formatUkDateTime } from "./dates";
import { parseTemplates, unknownPlaceholders, type TemplateKey } from "./mail/templates";
import { sendNow } from "./mail/queue";
import { sendStaffEmail } from "./mail/staff";
import { parseStages, stageByKey } from "./stages";

const actorOf = (v: Viewer) => `${v.name} <${v.email}>`;

export const ROUND1_DURATION_MIN = 60;
export const ROUND1_NOTICE_WORKING_DAYS = 2;

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h} hour${h === 1 ? "" : "s"}` : "", m ? `${m} minutes` : ""].filter(Boolean).join(" ");
}

const ukDateLong = (at: Date) => at.toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const ukTime = (at: Date) => at.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });

export type InterviewKind = "round1" | "round2";

/** The built-in invite for each round the organiser can schedule. */
export const BUILT_IN_INVITE: Record<InterviewKind, TemplateKey> = { round1: "round1ScheduledInvite", round2: "round2Invite" };
export const DEFAULT_LOCATION: Record<InterviewKind, string> = { round1: "Microsoft Teams (link in the calendar invite)", round2: "Screenworks Unit 313, 22 Highbury Grove, London, N5 2EF" };
export const DEFAULT_DURATION: Record<InterviewKind, number> = { round1: ROUND1_DURATION_MIN, round2: 90 };

/** Templates the organiser can choose for an invite: the round's built-in one and Kat's own. */
export function inviteTemplates(templatesJson: string, kind: InterviewKind) {
  return Object.entries(parseTemplates(templatesJson)).filter(([k]) => k === BUILT_IN_INVITE[kind] || k.startsWith("custom_"));
}

type ScheduleInput = {
  templateKey: string; start: Date; durationMin: number; location: string; inviteeIds: string[];
  /** The organiser has checked with the interviewers that they can move what's in their calendar. */
  bookOverClashes?: boolean;
  /** The invite's wording, edited by the organiser for this candidate only. Leave out to send the template as saved. */
  subject?: string;
  body?: string;
};

/** Schedule a Round 1 or Round 2 interview and send the invites. */
export async function scheduleInterview(v: Viewer, candidateId: string, { templateKey, start, durationMin, location, inviteeIds, bookOverClashes = false, subject, body }: ScheduleInput) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { role: true } });
  if (!isJobManager(v, c.roleId)) throw new Error("Only Kat or the hiring manager can schedule interviews");
  if (c.anonymisedAt || c.outcome !== "active") throw new Error("This candidate isn't active");
  const stage = stageByKey(parseStages(c.role.stagesJson), c.stage);
  if (stage?.kind !== "round1" && stage?.kind !== "round2") throw new Error("The candidate isn't at an interview stage");
  const kind: InterviewKind = stage.kind;
  const template = inviteTemplates(c.role.templatesJson, kind).find(([k]) => k === templateKey)?.[1];
  if (!template) throw new Error("Choose an invite template");
  // Wording edited on the scheduling page applies to this email only.
  const norm = (x: string) => x.replace(/\r\n/g, "\n").trim();
  const edited = (subject !== undefined && norm(subject) !== norm(template.subject)) || (body !== undefined && norm(body) !== norm(template.body));
  const wording = edited ? { subject: (subject ?? template.subject).trim(), body: norm(body ?? template.body) } : undefined;
  if (wording) {
    if (!wording.subject || !wording.body) throw new Error("The invite needs a subject and a message");
    const unknown = unknownPlaceholders(wording);
    if (unknown.length) throw new Error(`The invite has placeholders the tool doesn't know: ${unknown.map((p) => `{{${p}}}`).join(", ")}`);
  }
  if (Number.isNaN(start.getTime()) || start.getTime() <= Date.now()) throw new Error("Choose a time in the future");
  if (!(durationMin >= 15 && durationMin <= 480)) throw new Error("Choose how long the interview is");
  if (!location.trim()) throw new Error("Say where the interview takes place");
  const ids = [...new Set(inviteeIds.filter(Boolean))];
  if (ids.length === 0) throw new Error("Invite at least one interviewer");
  const users = await db.user.findMany({ where: { id: { in: ids } }, orderBy: { name: "asc" } });
  if (users.length !== ids.length || users.some((u) => !u.active)) throw new Error("One of those people no longer has access");
  const invited: Person[] = users.map((u) => ({ id: u.id, name: u.name, email: u.email }));

  // Check calendars again: someone may have booked something since the organiser looked.
  // Out of office and other interviews can't be booked over; anything else can, once the organiser
  // confirms they've checked with the person.
  const clashes = await clashesAt(invited, start, durationMin);
  const hard = clashes.filter((x) => x.hard);
  if (hard.length) throw new Error(`Can't book over ${hard.map(describeClash).join("; ")}`);
  if (clashes.length && !bookOverClashes) {
    throw new Error(`At that time: ${clashes.map(describeClash).join("; ")}. Tick "I've checked with them" to book over it.`);
  }

  const vars = {
    round: stage.name,
    interviewDate: ukDateLong(start),
    interviewTime: ukTime(start),
    duration: formatDuration(durationMin),
    location: location.trim(),
    format: location.trim(),
    interviewers: invited.map((p) => p.name).join(", "),
  };
  const e = await sendNow({ candidateId, template: templateKey as TemplateKey, extraVars: vars, wording });
  if (e.status !== "sent") throw new Error(`Email ${e.status}${e.error ? `: ${e.error}` : ""}`);
  const invite = await db.emailLog.update({
    where: { id: e.id },
    data: { kind: "interview_invite", stage: c.stage, interviewAt: start, durationMin, invitedJson: JSON.stringify(invited) },
  });
  await db.candidate.update({ where: { id: candidateId }, data: kind === "round1" ? { round1At: start } : { round2At: start } });

  // Calendar invite to each interviewer (an Outlook event once Microsoft 365 is connected).
  for (const p of invited) {
    await sendStaffEmail(
      p.email,
      `Calendar invite: ${stage.name} interview, ${c.firstName} ${c.lastName} (${c.role.title})`,
      `${stage.name} interview for ${c.role.title}\n\nCandidate: ${c.firstName} ${c.lastName}\nWhen: ${vars.interviewDate}, ${vars.interviewTime} (UK time), ${vars.duration}\nWhere: ${vars.location}\nInterviewers: ${vars.interviewers}\n\nOrganised by ${v.name}.`,
    );
  }
  await audit("interview_scheduled", {
    candidateId, roleId: c.roleId, actor: actorOf(v),
    detail: `${stage.name}: ${formatUkDateTime(start)} with ${vars.interviewers}${wording ? "; invite wording edited for this candidate" : ""}${clashes.length ? `; booked over ${clashes.map(describeClash).join("; ")}` : ""}`,
  });
  return invite;
}

/**
 * Round 1 self-booking (phase 3): the times a candidate would be offered, i.e. when their whole
 * Round 1 panel is free, from 2 working days ahead, over the next two weeks.
 */
export async function round1Offer(candidateId: string, now = new Date()) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { assignments: { where: { stage: "round1", conflictFlaggedAt: null }, include: { user: true } } } });
  const panel: Person[] = c.assignments.map((a) => ({ id: a.user.id, name: a.user.name, email: a.user.email }));
  const first = addWorkingDays(ukDate(now), ROUND1_NOTICE_WORKING_DAYS);
  const dates = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(`${first}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
  const grid = await availability(panel, dates, ROUND1_DURATION_MIN, now);
  return { panel, grid };
}

/** One line describing an interview invite, for correspondence lists. */
export function inviteSummary(e: { kind: string | null; interviewAt: Date | null; durationMin: number | null; invitedJson: string | null }): string | null {
  if (e.kind !== "interview_invite" || !e.interviewAt) return null;
  const invited = (JSON.parse(e.invitedJson ?? "[]") as Person[]).map((p) => p.name).join(", ");
  return `Interview ${formatUkDateTime(e.interviewAt)}${e.durationMin ? ` (${formatDuration(e.durationMin)})` : ""} · Interviewers invited: ${invited || "none"}`;
}
