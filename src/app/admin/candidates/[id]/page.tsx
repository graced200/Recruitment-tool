import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { formatMonth, formatUkDateTime } from "@/lib/dates";
import { MANUAL_CHECKS } from "@/lib/applications";
import type { Outcome, PrescreenCheck } from "@/lib/prescreen";
import { EO_QUESTIONS } from "@/lib/formOptions";
import { parseTemplates, templateName } from "@/lib/mail/templates";
import { parseSettings, type WrittenQuestion } from "@/lib/settings";
import { actorName, requireCandidateManager } from "@/lib/auth/current";
import { canReopenScore, canSeeEqualOpportunities } from "@/lib/access";
import { getRedactedCv } from "@/lib/screening";
import { findIdentifiers, countPdfPages } from "@/lib/redaction";
import { readDecrypted } from "@/lib/storage";
import { parseCriteria } from "@/lib/criteria";
import type { University } from "@/lib/universities";
import { ActionForm } from "../../ActionForm";
import { EmailStatusPill, ResultPill, StatusPill } from "../../ui";
import {
  assignScreenerAction, cancelEmailAction, manualCheckAction, overrideAction, overrideScreeningAction, redactAnswersAction,
  redactPhraseAction, releaseAction, reopenScoreAction, saveRedactionAction, sendTemplateAction,
} from "./actions";

export const dynamic = "force-dynamic";

type App = {
  firstDegree: { university: string; country: string; subject: string; grade: string; gpaScore?: number; gpaScale?: number; internationalGrade?: string; status: string };
  masters: { university: string; subject: string; grade: string; status: string; internationalGrade?: string } | null;
  answers: Record<string, string>;
};

export default async function CandidatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireCandidateManager(id);
  const c = await db.candidate.findUnique({
    where: { id },
    include: {
      role: true,
      cycle: true,
      documents: true,
      emails: { orderBy: { createdAt: "asc" } },
      audit: { orderBy: { at: "desc" }, take: 40 },
      assignments: { include: { user: true } },
      scores: { include: { user: true } },
    },
  });
  if (!c) notFound();
  // Every view of a candidate record is logged.
  await audit("view", { candidateId: c.id, actor: actorName(v) });

  const app = JSON.parse(c.applicationJson) as App;
  const checks = JSON.parse(c.prescreenChecks) as PrescreenCheck[];
  const manual = JSON.parse(c.manualChecksJson) as Record<string, "ok" | "issue" | null>;
  const questions = JSON.parse(c.role.questionsJson) as WrittenQuestion[];
  const templates = parseTemplates(c.role.templatesJson);
  const customTemplates = Object.entries(templates).filter(([k]) => k.startsWith("custom_"));
  const showEo = canSeeEqualOpportunities(v);
  const eo = showEo && c.eoRef ? await db.equalOpportunities.findUnique({ where: { ref: c.eoRef } }) : null;
  const eoAnswers = eo ? (JSON.parse(eo.answersJson) as Record<string, string>) : {};
  const effective = (c.overrideOutcome ?? c.prescreenOutcome) as Outcome;
  const delay = parseSettings(c.cycle.settingsJson).rejectionEmailDelayHours;
  const cv = c.documents.find((d) => d.kind === "cv_original");
  const pages = cv?.mimeType === "application/pdf" ? await countPdfPages(await readDecrypted(cv.storageKey)) : null;

  const inScreeningFlow = c.status === "Pre-screen passed" || c.status === "CV screening" || c.rejectedStage === "CV screening";
  const redactedCv = inScreeningFlow ? await getRedactedCv(c.id) : null;
  const redactedAnswers = JSON.parse(c.redactedAnswersJson ?? "{}") as Record<string, string>;
  const screenerAssignment = c.assignments.find((a) => a.stage === "cv_screening");
  const cvScore = c.scores.find((s) => s.stage === "cv_screening");
  const scored = !!cvScore?.submittedAt;
  const staff = inScreeningFlow ? await db.user.findMany({ where: { active: true }, orderBy: { name: "asc" } }) : [];
  const terms = {
    firstName: c.firstName, lastName: c.lastName, email: c.email, phone: c.phone,
    universities: [app.firstDegree.university, app.masters?.university].filter(Boolean) as string[],
    universityList: JSON.parse(c.cycle.universitiesJson) as University[],
  };
  const answerWarnings = questions
    .map((q, i) => ({ i, hits: findIdentifiers(redactedAnswers[q.id] ?? "", terms) }))
    .filter((w) => w.hits.length);
  const cvWarnings = redactedCv ? findIdentifiers(redactedCv, terms) : [];
  const criteria = parseCriteria(c.role.criteriaJson).cv_screening;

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
        {(c.status === "Held for review" || c.status === "Pre-screen passed" || c.rejectedStage === "Pre-screen") && (
          <>
            <h3>Override</h3>
            <ActionForm action={overrideAction.bind(null, c.id)} submit="Save override" secondary>
              <div className="row" style={{ alignItems: "flex-end", marginBottom: 10 }}>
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
              </div>
            </ActionForm>
            <p className="small muted">Rejecting schedules the rejection email for {delay} hours later. Overturning a rejection cancels it if it hasn&apos;t sent.</p>
          </>
        )}
      </div>

      {effective !== "reject" && (
        <div className="card">
          <h2>Manual checks</h2>
          <table>
            <tbody>
              {MANUAL_CHECKS.map((m) => (
                <tr key={m.key}>
                  <td>
                    {m.label}
                    {m.key === "cvLength" && pages !== null && (
                      <div className={`small ${pages > 2 ? "err" : "muted"}`}>The PDF has {pages} page{pages === 1 ? "" : "s"}</div>
                    )}
                  </td>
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

      {inScreeningFlow && (
        <div className="card">
          <div className="spread">
            <h2>CV redaction and screening</h2>
            {c.redactionReleasedAt
              ? <span className="pill neutral">Released {formatUkDateTime(c.redactionReleasedAt)}</span>
              : <span className="pill review">Not yet released to a screener</span>}
          </div>

          {!scored && (
            <>
              <h3>1. Check the redacted copy</h3>
              <p className="small muted">
                This is exactly what the screener will see. Name, universities, email, phone, address and LinkedIn have
                been removed automatically; employer names stay. Edit anything else by hand: replace it with [REDACTED].
              </p>
              {redactedCv === null && (
                <div className="notice" style={{ marginBottom: 10 }}>
                  The CV&apos;s text couldn&apos;t be read automatically (for example a scanned PDF or an old .doc file).
                  Paste the CV text below, redact it, and save.
                </div>
              )}
              {cvWarnings.length > 0 && <div className="notice" style={{ marginBottom: 10 }}>The redacted CV may still contain {cvWarnings.join(", ")}.</div>}
              <ActionForm action={saveRedactionAction.bind(null, c.id)} submit="Save redacted copy" secondary>
                <div className="field">
                  <label htmlFor="cv">Redacted CV</label>
                  <textarea id="cv" name="cv" rows={16} defaultValue={redactedCv ?? ""} style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 13 }} />
                </div>
                {questions.map((q, i) => (
                  <div className="field" key={q.id}>
                    <label htmlFor={`answer_${q.id}`}>Written answer {i + 1}</label>
                    <textarea id={`answer_${q.id}`} name={`answer_${q.id}`} rows={6} defaultValue={redactedAnswers[q.id] ?? ""} />
                  </div>
                ))}
              </ActionForm>
              {answerWarnings.length > 0 && (
                <div className="notice" style={{ marginTop: 10 }}>
                  {answerWarnings.map((w) => <div key={w.i}>Written answer {w.i + 1} mentions {w.hits.join(", ")}.</div>)}
                  <form action={redactAnswersAction.bind(null, c.id)} style={{ marginTop: 6 }}>
                    <button className="btn small">Redact these in the answers</button>
                  </form>
                </div>
              )}
              <div style={{ marginTop: 12 }}>
                <ActionForm action={redactPhraseAction.bind(null, c.id)} submit="Redact everywhere" secondary>
                  <div className="field">
                    <label htmlFor="phrase">Redact a word or phrase in the CV and both answers</label>
                    <input id="phrase" name="phrase" type="text" placeholder="e.g. a school or a home town" />
                  </div>
                </ActionForm>
              </div>

              <h3>2. Assign a screener</h3>
              <ActionForm action={assignScreenerAction.bind(null, c.id)} submit={screenerAssignment ? "Change screener" : "Assign"} secondary>
                <div className="field" style={{ maxWidth: 360 }}>
                  <select name="userId" defaultValue={screenerAssignment?.userId ?? ""}>
                    <option value="">Choose…</option>
                    {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </div>
              </ActionForm>

              {c.status === "Pre-screen passed" && (
                <>
                  <h3>3. Release to the screener</h3>
                  <p className="small muted">Once released, {screenerAssignment?.user.name ?? "the screener"} can see the redacted CV and answers and score them.</p>
                  <ActionForm action={releaseAction.bind(null, c.id)} submit="Release redacted copy">
                    <span />
                  </ActionForm>
                </>
              )}
              {c.status === "CV screening" && (
                <p className="small muted" style={{ marginTop: 12 }}>
                  With {screenerAssignment?.user.name ?? "the screener"} for scoring.
                  {cvScore && !cvScore.submittedAt && " They have saved a draft."}
                </p>
              )}
            </>
          )}

          {scored && cvScore && (
            <>
              <h3>Screening score: {cvScore.total} / {cvScore.maxTotal}</h3>
              <p className="small muted">
                Scored by {cvScore.user.name}, submitted {formatUkDateTime(cvScore.submittedAt!)} and locked.
                {cvScore.reopenedAt && ` Previously reopened by ${cvScore.reopenedBy}.`}
              </p>
              <table>
                <thead><tr><th>Criterion</th><th style={{ width: 80 }}>Score</th><th>Comment</th></tr></thead>
                <tbody>
                  {(JSON.parse(cvScore.itemsJson) as { criterionId: string; value: number; comment?: string }[]).map((it) => {
                    const cr = criteria.find((x) => x.id === it.criterionId);
                    return <tr key={it.criterionId}><td>{cr?.name ?? it.criterionId}</td><td>{it.value} / {cr?.max}</td><td className="small">{it.comment ?? ""}</td></tr>;
                  })}
                </tbody>
              </table>
              {cvScore.overallComment && <p><strong>Overall:</strong> {cvScore.overallComment}</p>}
              <p>
                Decision: <strong>{c.screeningDecision === "interview" ? "Interview" : "Reject"}</strong>
                {c.screeningOverridden && <span className="small muted"> (overridden by {c.screeningDecisionBy})</span>}
              </p>
              <div className="grid2">
                <div>
                  <h3>Override the decision</h3>
                  <ActionForm action={overrideScreeningAction.bind(null, c.id)} submit="Override" secondary>
                    <div className="field">
                      <select name="decision" defaultValue={c.screeningDecision === "interview" ? "reject" : "interview"}>
                        <option value="interview">Interview</option>
                        <option value="reject">Reject (email after {delay} hours)</option>
                      </select>
                    </div>
                    <div className="field"><input name="reason" type="text" placeholder="Reason (logged)" required /></div>
                  </ActionForm>
                </div>
                {canReopenScore(v) && (
                  <div>
                    <h3>Reopen the score</h3>
                    <ActionForm action={reopenScoreAction.bind(null, c.id, cvScore.id)} submit="Reopen" secondary>
                      <p className="small muted" style={{ marginTop: 0 }}>Unlocks it for {cvScore.user.name} and undoes the decision.</p>
                      <div className="field"><input name="reason" type="text" placeholder="Reason (logged)" required /></div>
                    </ActionForm>
                  </div>
                )}
              </div>
            </>
          )}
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
                  <td>{templateName(templates, e.template)}<div className="small muted">{e.subject} · from {e.fromAddress}</div></td>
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
        {customTemplates.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <ActionForm action={sendTemplateAction.bind(null, c.id)} submit="Send now" secondary>
              <div className="field" style={{ maxWidth: 360 }}>
                <label htmlFor="template">Send one of your templates</label>
                <select id="template" name="template">
                  {customTemplates.map(([k, t]) => <option key={k} value={k}>{t.name}</option>)}
                </select>
              </div>
            </ActionForm>
          </div>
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
          <dt>CV (original)</dt>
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

      {showEo && (
        <div className="card">
          <h2>Equal opportunities</h2>
          <p className="small muted">Visible to you only. Never shown to role owners, screeners, interviewers, scoring views or ranked lists.</p>
          {Object.keys(eoAnswers).length === 0 ? <p className="muted">Not answered.</p> : (
            <dl className="kv">
              {EO_QUESTIONS.filter((q) => eoAnswers[q.id]).map((q) => (
                <Fragment key={q.id}><dt>{q.label}</dt><dd>{eoAnswers[q.id]}</dd></Fragment>
              ))}
            </dl>
          )}
        </div>
      )}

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
