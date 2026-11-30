import Link from "next/link";
import { requireViewer } from "@/lib/auth/current";
import { canSeeStaffCalendar } from "@/lib/access";
import { addDays, isWorkingDay, mondayOf, ukDate } from "@/lib/calendar";
import { outOfOfficeToday, staffCalendar, type DisplayEntry, type Show } from "@/lib/staffCalendar";

export const dynamic = "force-dynamic";

const COLOURS: Record<DisplayEntry["kind"], { bg: string; fg: string; border: string }> = {
  interview: { bg: "#e7ecfb", fg: "#24357a", border: "#4a63c9" },
  oof: { bg: "var(--reject-bg)", fg: "var(--reject)", border: "var(--reject)" },
  tentative: { bg: "#fff", fg: "var(--muted)", border: "var(--line)" },
  busy: { bg: "var(--na-bg)", fg: "var(--ink)", border: "#b9bfcc" },
};

const SHOW_LABEL: Record<Show, string> = { all: "Everything", interviews: "Interviews only", oof: "Out of office only" };

const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const dayNum = (d: string) => Number(d.slice(8, 10));
const dayName = (d: string, style: "long" | "short" | "narrow") => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: style, timeZone: "UTC" });
const monthTitle = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

function Chip({ e }: { e: DisplayEntry }) {
  const c = COLOURS[e.kind];
  const body = (
    <>
      <div style={{ fontWeight: 600 }}>{e.time}</div>
      <div>{e.label}{e.kind === "tentative" ? " (tentative)" : ""}</div>
    </>
  );
  const style = { display: "block", background: c.bg, color: c.fg, borderLeft: `3px solid ${c.border}`, borderRadius: 4, padding: "3px 6px", marginBottom: 4, fontSize: 12, lineHeight: 1.3, textDecoration: "none" };
  return e.href ? <Link href={e.href} style={style}>{body}</Link> : <div style={style}>{body}</div>;
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; date?: string; q?: string; show?: string }> }) {
  const v = await requireViewer();
  const sp = await searchParams;
  const view = sp.view === "month" ? "month" : "week";
  const show: Show = sp.show === "interviews" || sp.show === "oof" ? sp.show : "all";
  const today = ukDate(new Date());
  const anchor = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const q = (sp.q ?? "").slice(0, 80);

  let dates: string[];
  let title: string;
  let prev: string;
  let next: string;
  if (view === "week") {
    const mon = mondayOf(anchor);
    dates = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
    title = `${longDay(dates[0])} – ${longDay(dates[6])}`;
    prev = addDays(mon, -7);
    next = addDays(mon, 7);
  } else {
    const first = `${anchor.slice(0, 7)}-01`;
    dates = [];
    for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = addDays(d, 1)) dates.push(d);
    title = monthTitle(first);
    prev = `${addDays(first, -1).slice(0, 7)}-01`;
    next = `${addDays(dates[dates.length - 1], 1)}`;
  }

  const everyone = canSeeStaffCalendar(v);
  const [rows, out] = await Promise.all([staffCalendar(v, dates, { q, show }), outOfOfficeToday(v)]);
  const link = (o: { view?: string; date?: string; show?: string }) => {
    const p = new URLSearchParams({ view: o.view ?? view, date: o.date ?? anchor, show: o.show ?? show });
    if (q) p.set("q", q);
    return `/calendar?${p.toString()}`;
  };

  return (
    <div className="wrap" style={{ maxWidth: 1400 }}>
      <h1 style={{ marginBottom: 4 }}>Calendar</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        {out.length === 0 ? (everyone ? "Nobody is out of office today" : "You're not out of office today")
          : `Out of office today: ${out.join(", ")}`}
      </p>

      <div className="card" style={{ padding: 0 }}>
        <div className="row" style={{ padding: "14px 16px", gap: 12, flexWrap: "wrap", borderBottom: "1px solid var(--line)" }}>
          <Link className="btn secondary small" href={link({ date: today })}>Today</Link>
          <Link className="btn secondary small" href={link({ date: prev })} aria-label="Previous">‹</Link>
          <strong style={{ minWidth: 220, textAlign: "center" }}>{title}</strong>
          <Link className="btn secondary small" href={link({ date: next })} aria-label="Next">›</Link>
          <span style={{ display: "inline-flex", border: "1px solid var(--navy)", borderRadius: 6, overflow: "hidden" }}>
            {(["week", "month"] as const).map((w) => (
              <Link key={w} href={link({ view: w })} style={{ padding: "6px 14px", textDecoration: "none", background: view === w ? "var(--navy)" : "#fff", color: view === w ? "#fff" : "var(--navy)" }}>
                {w === "week" ? "Week" : "Month"}
              </Link>
            ))}
          </span>
          <form method="get" className="row" style={{ marginLeft: "auto", gap: 8, flexWrap: "nowrap" }}>
            <input type="hidden" name="view" value={view} />
            <input type="hidden" name="date" value={anchor} />
            {everyone && <input name="q" type="search" defaultValue={q} placeholder="Search by name" style={{ width: 180 }} />}
            <select name="show" defaultValue={show} style={{ width: "auto" }}>{(Object.keys(SHOW_LABEL) as Show[]).map((k) => <option key={k} value={k}>{SHOW_LABEL[k]}</option>)}</select>
            <button className="btn secondary small">Apply</button>
          </form>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ minWidth: view === "week" ? 980 : 1100, tableLayout: "fixed" }}>
            <thead>
              <tr>
                <th style={{ width: 180 }}>{everyone ? `Colleagues (${rows.length})` : "You"}</th>
                {dates.map((d) => (
                  <th key={d} style={{ textAlign: "center", background: d === today ? "#e7ecfb" : !isWorkingDay(d) ? "var(--bg)" : undefined, borderBottom: d === today ? "3px solid #4a63c9" : undefined, padding: view === "month" ? "6px 0" : undefined }}>
                    {view === "week" ? <><span style={{ fontSize: 20, marginRight: 6 }}>{dayNum(d)}</span>{dayName(d, "long")}</> : <><div style={{ fontSize: 11 }}>{dayName(d, "narrow")}</div>{dayNum(d)}</>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={dates.length + 1} className="muted">Nobody matches that search.</td></tr>}
              {rows.map((r) => (
                <tr key={r.person.id}>
                  <td><strong>{r.person.name}</strong>{r.isMe && <span className="small muted"> (you)</span>}</td>
                  {r.days.map((d) => (
                    <td key={d.date} style={{ background: d.date === today ? "#f6f8fe" : !isWorkingDay(d.date) ? "var(--bg)" : undefined, padding: view === "month" ? 2 : 6 }}>
                      {view === "week"
                        ? d.entries.map((e, i) => <Chip key={i} e={e} />)
                        : d.entries.map((e, i) => (
                          <div key={i} title={`${e.time} ${e.label}`} style={{ height: 6, borderRadius: 2, marginBottom: 2, background: COLOURS[e.kind].border }} />
                        ))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row small muted" style={{ padding: "10px 16px", gap: 16, flexWrap: "wrap" }}>
          {(["interview", "oof", "busy", "tentative"] as const).map((k) => (
            <span key={k}><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: COLOURS[k].border, marginRight: 6 }} />
              {k === "interview" ? "Interview (click to open)" : k === "oof" ? "Out of office" : k === "busy" ? "Calendar entry" : "Tentative"}</span>
          ))}
          {view === "month" && <span>Hover over a bar to see the entry.</span>}
        </div>
      </div>
      <p className="small muted">
        {everyone
          ? "You see every colleague's calendar because you organise interviews. Entries marked Private in Outlook show only as “Private appointment”. "
          : "You see your own calendar and the interviews you're on. "}
        In this mockup the calendars are made up, apart from interviews scheduled in the tool; once Microsoft 365 is connected they come from Outlook.
      </p>
    </div>
  );
}
