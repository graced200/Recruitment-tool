import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { formatMonth, formatUkDateTime } from "@/lib/dates";
import { MANUAL_CHECKS } from "@/lib/applications";
import type { Outcome, PrescreenCheck } from "@/lib/prescreen";
import { EO_QUESTIONS } from "@/lib/formOptions";
import { TEMPLATE_LABELS, type TemplateKey } from "@/lib/mail/templates";
import { parseSettings, type WrittenQuestion } from "@/lib/settings";
import { EmailStatusPill, ResultPill, StatusPill } from "../../ui";
import { cancelEmailAction, manualCheckAction, overrideAction } from "./actions";

export const dynamic = "force-dynamic";

type App = {
  firstDegree: { university: string; country: string; subject: string; grade: string; gpaScore?: number; gpaScale?: number; internationalGrade?: string; status: string };
  masters: { university: string; subject: string; grade: string; status: string; internationalGrade?: string } | null;
  answers: Record<string, string>;
};

export default async function CandidatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await db.candidate.findUnique({
    where: { id },
    include: {
      role: true,
      cycle: true,
      documents: true,
      emails: { orderBy: { createdAt: "asc" } },
      audit: { orderBy: { at: "desc" }, take: 30 },
    },
  });
  if (!c) notFound();
  // Every view of a candidate record is logged.
  await audit("view", { candidateId: c.id });

  const app = JSON.parse(c.applicationJson) as App;
  const checks = JSON.parse(c.prescreenChecks) as PrescreenCheck[];
  const manual = JSON.parse(c.manualChecksJson) as Record<string, "ok" | "issue" | null>;
  const questions = JSON.parse(c.role.questionsJson) as WrittenQuestion[];
  const eo = c.eoRef ? await db.equalOpportunities.findUnique({ where: { ref: c.eoRef } }) : null;
  const eoAnswers = eo ? (JSON.parse(eo.answersJson) as Record<string, string>) : {};
  const effective = (c.overrideOutcome ?? c.prescreenOutcome) as Outcome;
  const delay = parseSettings(c.cycle.settingsJson).rejectionEmailDelayHours;
  const cv = c.documents.find((d) => d.kind === "cv_original");

  const grade = (g: App["firstDegree"] | NonNullable<App["masters"]>) =>
    g.grade === "GPA" && "gpaScore" in g ? `GPA ${g.gpaScore} / ${g.gpaScale}`
    : g.grade === "International" ? `International: ${g.internationalGrade}`
    : g.grade;

  return (
    <div className="wrap">
      <p className="small"><Link href="/admin">← Candidates</Link></p>
      <div className="spread">
        <div>
          <h1>{c.firstName} {c.lastName}</h1>
          <div className="muted">{c.role.title} · applied {formatUkDateTime(c.submittedAt)}</div>
        </div>
        <StatusPill status={c.status} stage={c.rejectedStage} />
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="spread">
          <h2>Pre-screen</h2>
          <div>
            Automatic result: <ResultPill result={c.prescreenOutcome as Outcome} />
            {c.overrideOutcome && <> · Override: <ResultPill result={c.overrideOutcome as Outcome} /></>}
          </div>
        </div>
        <table>
          <thead><tr><th style={{ width: 180 }}>Check</th><th style={{ width: 120 }}>Result</th><th>Reason</th></tr></thead>
          <tbody>
            {checks.map((k) => (
              <tr key={k.key}><td>{k.label}</td><td><ResultPill result={k.result} /></td><td>{k.reason}</td></tr>
            ))}
          </tbody>
        </table>
        {c.overrideOutcome && (
          <p className="small muted">Overridden by {c.overrideBy} on {formatUkDateTime(c.overrideAt!)}: {c.overrideReason}</p>
        )}

        <h3>Override</h3>
        <form action={overrideAction.bind(null, c.id)} className="row" style={{ alignItems: "flex-end" }}>
          <div style={{ width: 170 }}>
            <label htmlFor="outcome">New outcome</label>
            <select id="outcome" name="outcome" defaultValue={effective}>
              <option value="pass">Pass</option>
              <option value="review">Hold for review</option>
              <option value="reject">Reject</option>
            </select>
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <label htmlFor="reason">Reason (logged)</label>
            <input id="reason" name="reason" type="text" required />
          </div>
          <button className="btn secondary">Save override</button>
        </form>
        <p className="small muted">Rejecting schedules the rejection email for {delay} hours later. Overturning a rejection cancels it if it hasn&apos;t sent.</p>
      </div>

      {effective !== "reject" && (
        <div className="card">
          <h2>Manual checks</h2>
          <table>
            <tbody>
              {MANUAL_CHECKS.map((m) => (
                <tr key={m.key}>
                  <td>{m.label}</td>
                  <td style={{ width: 120 }}>
                    {manual[m.key] === "ok" ? <ResultPill result="pass" label="OK" /> : manual[m.key] === "issue" ? <ResultPill result="reject" label="Issue" /> : <span className="muted small">Not checked</span>}
                  </td>
                  <td style={{ width: 260 }}>
                    <form action={manualCheckAction.bind(null, c.id, m.key)} className="row">
                      <button className="btn small secondary" name="value" value="ok">OK</button>
                      <button className="btn small secondary" name="value" value="issue">Issue</button>
                      <button className="btn small secondary" name="value" value="">Clear</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <h2>Emails</h2>
        {c.emails.length === 0 ? <p className="muted">None.</p> : (
          <table>
            <thead><tr><th>Email</th><th>Status</th><th>When</th><th></th></tr></thead>
            <tbody>
              {c.emails.map((e) => (
                <tr key={e.id}>
                  <td>{TEMPLATE_LABELS[e.template as TemplateKey] ?? e.template}<div className="small muted">From {e.fromAddress}</div></td>
                  <td><EmailStatusPill status={e.status} /></td>
                  <td className="small">
                    {e.status === "sent" && `Sent ${formatUkDateTime(e.sentAt!)}`}
                    {e.status === "scheduled" && `Sends ${formatUkDateTime(e.sendAfter)}`}
                    {e.status === "cancelled" && `Cancelled ${formatUkDateTime(e.cancelledAt!)} by ${e.cancelledBy}`}
                    {e.error && <div className="err">{e.error}</div>}
                  </td>
                  <td>
                    {e.status === "scheduled" && (
                      <form action={cancelEmailAction.bind(null, c.id, e.id)}>
                        <button className="btn small">Cancel email</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h2>Application</h2>
        <dl className="kv">
          <dt>Email</dt><dd>{c.email}</dd>
          <dt>Phone</dt><dd>{c.phone}</dd>
          <dt>LinkedIn</dt><dd>{c.linkedIn || "—"}</dd>
          <dt>Heard about the role</dt><dd>{c.source}{c.sourceOther ? `: ${c.sourceOther}` : ""}</dd>
          <dt>Right to work in the UK</dt><dd>{c.rightToWork ? "Yes" : "No"}</dd>
          <dt>Needs visa sponsorship</dt><dd>{c.needsSponsorship === null ? "—" : c.needsSponsorship ? "Yes" : "No"}</dd>
          <dt>Available from</dt><dd>{formatMonth(c.startMonth)}</dd>
          <dt>First degree</dt>
          <dd>{app.firstDegree.subject}, {app.firstDegree.university} ({app.firstDegree.country}) · {grade(app.firstDegree)} ({app.firstDegree.status})</dd>
          <dt>Masters</dt>
          <dd>{app.masters ? `${app.masters.subject}, ${app.masters.university} · ${grade(app.masters)} (${app.masters.status})` : "None"}</dd>
          <dt>CV</dt>
          <dd>{cv ? <a href={`/admin/candidates/${c.id}/cv`}>{cv.fileName}</a> : "—"} {cv && <span className="small muted">({Math.round(cv.sizeBytes / 1024)} KB)</span>}</dd>
          <dt>Adjustments</dt><dd>{c.adjustments || "—"}</dd>
        </dl>
        {questions.map((q, i) => (
          <div key={q.id}>
            <h3>{i + 1}. {q.text}</h3>
            <p style={{ whiteSpace: "pre-wrap" }}>{app.answers[q.id]}</p>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Equal opportunities</h2>
        <p className="small muted">Visible to Kat only. Never shown to screeners, interviewers, scoring views or ranked lists.</p>
        {Object.keys(eoAnswers).length === 0 ? <p className="muted">Not answered.</p> : (
          <dl className="kv">
            {EO_QUESTIONS.filter((q) => eoAnswers[q.id]).map((q) => (
              <Fragment key={q.id}><dt>{q.label}</dt><dd>{eoAnswers[q.id]}</dd></Fragment>
            ))}
          </dl>
        )}
      </div>

      <div className="card">
        <h2>History</h2>
        <table>
          <tbody>
            {c.audit.map((a) => (
              <tr key={a.id}><td className="small" style={{ width: 170 }}>{formatUkDateTime(a.at)}</td><td className="small">{a.actor}</td><td className="small">{a.action}{a.detail ? `: ${a.detail}` : ""}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
