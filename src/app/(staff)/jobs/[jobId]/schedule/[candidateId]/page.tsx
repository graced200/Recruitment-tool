import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireJobManager } from "@/lib/auth/current";
import { addDays, availability, describeClash, mondayOf, ukDate, type DayGrid, type Person } from "@/lib/calendar";
import { formatUkDateTime } from "@/lib/dates";
import {
  BUILT_IN_INVITE, DEFAULT_DURATION, DEFAULT_LOCATION, formatDuration, inviteSummary, inviteTemplates, round1Offer, ROUND1_DURATION_MIN, ROUND1_NOTICE_WORKING_DAYS, type InterviewKind,
} from "@/lib/interviews";
import { parseStages, stageByKey } from "@/lib/stages";
import { ActionForm } from "../../../../ActionForm";
import { scheduleInterviewAction } from "../../../actions";

export const dynamic = "force-dynamic";

const DURATIONS = [30, 45, 60, 90, 120, 150, 180];
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const list = (x: string | string[] | undefined) => (Array.isArray(x) ? x : x ? [x] : []);

/** Times down the side, days across the top. */
function Grid({ grid, pick }: { grid: DayGrid[]; pick: boolean }) {
  const times = [...new Set(grid.flatMap((d) => d.slots.map((s) => s.time)))].sort();
  if (times.length === 0) return <p className="muted">No times left in this week.</p>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="small" style={{ minWidth: 640 }}>
        <thead><tr><th></th>{grid.map((d) => <th key={d.date}>{dayLabel(d.date)}</th>)}</tr></thead>
        <tbody>
          {times.map((t) => (
            <tr key={t}>
              <td><strong>{t}</strong></td>
              {grid.map((d) => {
                const s = d.slots.find((x) => x.time === t);
                if (!s) return <td key={d.date} className="muted">—</td>;
                const hard = s.clashes.some((x) => x.hard);
                const free = s.clashes.length === 0;
                const bg = free ? "var(--pass-bg, #e6f4ea)" : hard ? "var(--na-bg, #f1f1f1)" : "var(--review-bg, #fff4e0)";
                const radio = pick && !hard ? <input type="radio" name="slot" value={s.start.toISOString()} style={{ marginRight: 4 }} /> : null;
                return (
                  <td key={d.date} style={{ background: bg, verticalAlign: "top" }}>
                    <label style={{ cursor: radio ? "pointer" : "default", fontWeight: 400 }}>
                      {radio}
                      {free ? "Everyone free" : (
                        <span className={hard ? "muted" : ""}>
                          {s.clashes.map((x, i) => <span key={i} style={{ display: "block" }}>{describeClash(x)}</span>)}
                        </span>
                      )}
                    </label>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function Schedule({
  params, searchParams,
}: {
  params: Promise<{ jobId: string; candidateId: string }>;
  searchParams: Promise<{ week?: string; with?: string | string[]; dur?: string }>;
}) {
  const { jobId, candidateId } = await params;
  const sp = await searchParams;
  await requireJobManager(jobId);
  const c = await db.candidate.findUnique({
    where: { id: candidateId },
    include: { role: true, assignments: { where: { conflictFlaggedAt: null }, include: { user: true } }, emails: { where: { kind: "interview_invite" }, orderBy: { createdAt: "desc" } } },
  });
  if (!c || c.roleId !== jobId || c.anonymisedAt) notFound();
  const stages = parseStages(c.role.stagesJson);
  const stage = stageByKey(stages, c.stage);
  const back = `/jobs/${jobId}/${c.stage}?c=${c.id}`;
  const name = `${c.firstName} ${c.lastName}`;

  if (stage?.kind !== "round1" && stage?.kind !== "round2") notFound();
  const kind: InterviewKind = stage.kind;
  const round = kind === "round1" ? "Round 1" : "Round 2";
  const offer = kind === "round1" ? await round1Offer(c.id) : null;

  const staff = await db.user.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const panelIds = [...new Set(c.assignments.filter((a) => a.stage.startsWith(kind)).map((a) => a.userId))];
  const chosen = sp.with !== undefined ? list(sp.with).filter((id) => staff.some((u) => u.id === id)) : panelIds;
  const people: Person[] = staff.filter((u) => chosen.includes(u.id)).map((u) => ({ id: u.id, name: u.name, email: u.email }));
  const dur = DURATIONS.includes(Number(sp.dur)) ? Number(sp.dur) : DEFAULT_DURATION[kind];
  const today = ukDate(new Date());
  const week = mondayOf(sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? sp.week : today);
  const thisWeek = mondayOf(today);
  const dates = Array.from({ length: 5 }, (_, i) => addDays(week, i));
  const grid = people.length ? await availability(people, dates, dur, new Date()) : [];
  const qs = (w: string) => `?week=${w}&dur=${dur}${chosen.map((id) => `&with=${id}`).join("")}`;
  const templates = inviteTemplates(c.role.templatesJson, kind);

  return (
    <>
      <p className="small"><Link href={back}>← Back to {name}</Link></p>
      <div className="card">
        <h2>Schedule the {round} interview: {name}</h2>
        <p className="small muted">
          Choose who to invite to see what&apos;s in their calendars. Green: everyone free. Amber: something you could ask them to move,
          such as focus time; you can book over it once you&apos;ve checked with them. Grey: out of office or another interview, so it
          can&apos;t be booked. Entries marked Private in Outlook show only as &quot;Private appointment&quot;. Only you and the hiring manager see
          calendar details. In this mockup the calendars are made up; once Microsoft 365 is connected they come from Outlook.
        </p>
        {c.emails.map((e) => <div key={e.id} className="notice ok" style={{ marginBottom: 8 }}>Already invited: {inviteSummary(e)}</div>)}

        <form method="get" style={{ marginBottom: 12 }}>
          <input type="hidden" name="week" value={week} />
          <div className="field">
            <label>Interviewers</label>
            <div className="row" style={{ flexWrap: "wrap", gap: 12 }}>
              {staff.map((u) => (
                <label key={u.id} className="small" style={{ fontWeight: 400 }}>
                  <input type="checkbox" name="with" value={u.id} defaultChecked={chosen.includes(u.id)} /> {u.name}{panelIds.includes(u.id) ? " (on the panel)" : ""}
                </label>
              ))}
            </div>
          </div>
          <div className="row" style={{ alignItems: "flex-end", gap: 12 }}>
            <div className="field"><label>Length</label>
              <select name="dur" defaultValue={String(dur)}>{DURATIONS.map((d) => <option key={d} value={d}>{formatDuration(d)}</option>)}</select>
            </div>
            <button className="btn secondary">Show availability</button>
          </div>
        </form>

        <div className="spread" style={{ marginBottom: 8 }}>
          {week > thisWeek ? <Link href={qs(addDays(week, -7))}>← Previous week</Link> : <span />}
          <strong>Week of {dayLabel(week)}</strong>
          <Link href={qs(addDays(week, 7))}>Next week →</Link>
        </div>

        {people.length === 0 ? <p className="muted">Choose at least one interviewer.</p> : (
          <ActionForm action={scheduleInterviewAction.bind(null, jobId, c.id)} submit="Send invites" confirm={`Send the interview invite to ${name} and calendar invites to the interviewers?`}>
            {chosen.map((id) => <input key={id} type="hidden" name="with" value={id} />)}
            <input type="hidden" name="dur" value={dur} />
            <Grid grid={grid} pick />
            <label className="small" style={{ display: "block", marginTop: 8, fontWeight: 400 }}>
              <input type="checkbox" name="bookOverClashes" value="yes" /> If I&apos;ve picked an amber time, I&apos;ve checked with the interviewers that they can move what&apos;s in their calendar
            </label>
            <div className="row" style={{ gap: 12, flexWrap: "wrap", marginTop: 12 }}>
              <div className="field"><label>Invite template</label>
                <select name="template" defaultValue={BUILT_IN_INVITE[kind]}>{templates.map(([k, t]) => <option key={k} value={k}>{t.name}</option>)}</select>
              </div>
              <div className="field" style={{ flex: 1, minWidth: 240 }}><label>Location</label>
                <input name="location" type="text" defaultValue={DEFAULT_LOCATION[kind]} />
              </div>
            </div>
            <p className="small muted" style={{ marginTop: 0 }}>
              Invite templates are edited in HR information › Jobs › {c.role.title} › Email templates. Interviewers: {people.map((p) => p.name).join(", ")}.
              {(kind === "round1" ? c.round1At : c.round2At) && ` Currently recorded: ${formatUkDateTime((kind === "round1" ? c.round1At : c.round2At)!)}.`}
            </p>
          </ActionForm>
        )}
      </div>

      {offer && (
        <div className="card">
          <details>
            <summary><strong>Or let the candidate book their own slot</strong> <span className="small muted">· the times they&apos;d be offered</span></summary>
            <p className="small muted">
              With self-booking, the candidate is only offered times when their whole Round 1 panel is free
              ({offer.panel.map((p) => p.name).join(" and ") || "no interviewers assigned yet"}), at least {ROUND1_NOTICE_WORKING_DAYS} working days ahead,
              for a {formatDuration(ROUND1_DURATION_MIN)} interview. They never see calendar details. Self-booking itself arrives in phase 3.
            </p>
            {offer.panel.length === 0 ? <p>Assign the Round 1 interviewers first.</p> : <>
              <Grid grid={offer.grid.slice(0, 5)} pick={false} />
              <h3>The week after</h3>
              <Grid grid={offer.grid.slice(5, 10)} pick={false} />
            </>}
          </details>
        </div>
      )}
    </>
  );
}
