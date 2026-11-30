import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { actorName, requireCandidateManager } from "@/lib/auth/current";
import { canCorrectOrDeleteCandidate, canSeeAuditLog, canSeeCandidates, canSeeEqualOpportunities, canSetLegalHold, isJobManager } from "@/lib/access";
import { formatMonth, formatUkDate, formatUkDateTime } from "@/lib/dates";
import { EO_QUESTIONS } from "@/lib/formOptions";
import { parseTemplates, templateName } from "@/lib/mail/templates";
import { emailKind } from "@/lib/mail/inbox";
import { inviteSummary } from "@/lib/interviews";
import { attachmentNames } from "@/lib/mail/attachments";
import { countPdfPages } from "@/lib/redaction";
import { readDecrypted } from "@/lib/storage";
import { candidateLabel, parseStages, stageByKey } from "@/lib/stages";
import type { PrescreenCheck } from "@/lib/prescreen";
import type { WrittenQuestion } from "@/lib/settings";
import { MANUAL_CHECKS } from "@/lib/applications";
import { ActionForm } from "../../../ActionForm";
import { EmailStatusPill, OutcomePill, PrescreenPill, ResultPill } from "../../../ui";
import { cancelEmailAction, correctAction, eraseAction, legalHoldAction, logEmailAction, sendTemplateAction } from "../../actions";

export const dynamic = "force-dynamic";

type App = {
  firstDegree?: { university: string; country: string; subject: string; grade: string; gpaScore?: number; gpaScale?: number; internationalGrade?: string; status: string };
  masters?: { university: string; subject: string; grade: string; status: string; internationalGrade?: string } | null;
  answers?: Record<string, string>;
};

export default async function CandidateRecord({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireCandidateManager(id);
  const c = await db.candidate.findUnique({
    where: { id },
    include: {
      role: true,
      documents: true,
      emails: { orderBy: { createdAt: "asc" } },
      audit: { orderBy: { at: "desc" }, take: 50 },
      history: { orderBy: { enteredAt: "asc" } },
    },
  });
  if (!c) notFound();
  // The same person's other applications (held ones only), for the "Also applied" note.
  const otherApps = c.personId
    ? await db.candidate.findMany({
        where: { personId: c.personId, anonymisedAt: null, id: { not: c.id } },
        orderBy: { submittedAt: "desc" },
        select: { id: true, roleId: true, submittedAt: true, outcome: true, role: { select: { title: true } } },
      })
    : [];
  // A hiring manager only sees the other applications for jobs they manage; the profile is admin-only.
  const visibleOtherApps = otherApps.filter((o) => isJobManager(v, o.roleId));
  await audit("view", { candidateId: c.id, roleId: c.roleId, actor: actorName(v), detail: "Full record (identity visible)" });

  const stages = parseStages(c.role.stagesJson);
  const app = JSON.parse(c.applicationJson || "{}") as App;
  const checks = JSON.parse(c.prescreenChecks || "[]") as PrescreenCheck[];
  const manual = JSON.parse(c.manualChecksJson || "{}") as Record<string, string>;
  const questions = JSON.parse(c.role.questionsJson) as WrittenQuestion[];
  const templates = parseTemplates(c.role.templatesJson);
  const custom = Object.entries(templates).filter(([k]) => k.startsWith("custom_"));
  const eo = canSeeEqualOpportunities(v) && c.eoRef ? await db.equalOpportunities.findUnique({ where: { ref: c.eoRef } }) : null;
  const eoAnswers = eo ? (JSON.parse(eo.answersJson) as Record<string, string>) : {};
  const cv = c.documents.find((d) => d.kind === "cv_original");
  const pages = cv?.mimeType === "application/pdf" ? await countPdfPages(await readDecrypted(cv.storageKey)) : null;
  const grade = (g: NonNullable<App["firstDegree"]> | NonNullable<App["masters"]>) =>
    g.grade === "GPA" && "gpaScore" in g ? `GPA ${g.gpaScore} / ${g.gpaScale}` : g.grade === "International" ? `International: ${g.internationalGrade}` : g.grade === "NotStated" ? "Not stated" : g.grade;

  if (c.anonymisedAt) {
    return (
      <div className="card">
        <h2>{candidateLabel(c.number)}: data deleted</h2>
        <p>This candidate&apos;s data was deleted on {formatUkDateTime(c.anonymisedAt)}. Only anonymised totals remain for reports.</p>
      </div>
    );
  }

  return (
    <>
      <p className="small"><Link href={`/jobs/${c.roleId}/${c.stage}`}>← {c.role.title}: {stageByKey(stages, c.stage)?.name}</Link></p>
      <div className="spread">
        <div>
          <h2 style={{ margin: 0 }}>{c.firstName} {c.lastName} <span className="muted small">({candidateLabel(c.number)})</span></h2>
          <div className="muted small">{c.role.title} · applied {formatUkDateTime(c.submittedAt)}</div>
        </div>
        <div className="row">
          <PrescreenPill state={c.prescreenState} />
          <OutcomePill outcome={c.outcome} />
          {c.legalHold && <span className="pill reject">Legal hold</span>}
          <a className="btn small secondary" href={`/hr/candidates/${c.id}/export`}>Export everything</a>
        </div>
      </div>
      {visibleOtherApps.length > 0 && (
        <div className="notice" style={{ marginTop: 12, display: "block" }}>
          <strong>Also applied:</strong>{" "}
          {visibleOtherApps.map((o, i) => (
            <span key={o.id}>{i > 0 && "; "}<Link href={`/hr/candidates/${o.id}`}>{o.role.title}</Link> on {formatUkDate(o.submittedAt.toISOString().slice(0, 10))} ({o.outcome.replace(/_/g, " ")})</span>
          ))}
          {canSeeCandidates(v) && c.personId && <> · <Link href={`/candidates/${c.personId}`}>Candidate profile</Link></>}
        </div>
      )}
      {c.deleteAfter && !c.legalHold && <p className="small muted">Data will be deleted automatically on {formatUkDate(c.deleteAfter.toISOString().slice(0, 10))} (6 months after the decision).</p>}

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Pre-screening</h2>
        <table>
          <tbody>
            {checks.map((k) => <tr key={k.key}><td style={{ width: 180 }}>{k.label}</td><td style={{ width: 100 }}><ResultPill result={k.result} /></td><td className="small">{k.reason}</td></tr>)}
          </tbody>
        </table>
        {Object.keys(manual).length > 0 && (
          <>
            <h3>Manual check</h3>
            <table><tbody>{MANUAL_CHECKS.map((m) => <tr key={m.key}><td>{m.label}</td><td>{manual[m.key] === "ok" ? <ResultPill result="pass" label="OK" /> : manual[m.key] === "issue" ? <ResultPill result="reject" label="Issue" /> : "—"}</td></tr>)}</tbody></table>
            <p className="small">{c.manualReason} <span className="muted">({c.manualDecisionBy})</span></p>
          </>
        )}
        {c.outcomeReason && <p className="small"><strong>Decision reason:</strong> {c.outcomeReason}</p>}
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
          <dt>Earliest start</dt><dd>{formatMonth(c.startMonth)}</dd>
          <dt>Graduation</dt><dd>{c.graduationMonth ? formatMonth(c.graduationMonth) : "—"}</dd>
          {app.firstDegree && <><dt>First degree</dt><dd>{app.firstDegree.subject}, {app.firstDegree.university} ({app.firstDegree.country}) · {grade(app.firstDegree)} ({app.firstDegree.status})</dd></>}
          <dt>Masters</dt><dd>{app.masters ? `${app.masters.subject}, ${app.masters.university} · ${grade(app.masters)} (${app.masters.status})` : "None"}</dd>
          <dt>CV</dt><dd>{cv ? <a href={`/hr/candidates/${c.id}/cv`}>{cv.fileName}</a> : "—"}{pages !== null && <span className={`small ${pages > 2 ? "err" : "muted"}`}> · {pages} page{pages === 1 ? "" : "s"}</span>}</dd>
          <dt>Adjustments</dt><dd>{c.adjustments || "—"}</dd>
          <dt>Adjustments reply</dt><dd>{c.adjustmentsResponse || "—"}</dd>
          <dt>Round 2</dt><dd>{c.round2At ? formatUkDateTime(c.round2At) : "—"}</dd>
        </dl>
        {questions.map((q, i) => <div key={q.id}><h3>{i + 1}. {q.text}</h3><p style={{ whiteSpace: "pre-wrap" }}>{app.answers?.[q.id]}</p></div>)}
      </div>

      <div className="card">
        <h2>Stage history</h2>
        <table><tbody>{c.history.map((h) => <tr key={h.id}><td>{stageByKey(stages, h.stage)?.name ?? h.stage}</td><td className="small">{formatUkDateTime(h.enteredAt)}</td><td className="small">{h.leftAt ? `→ ${formatUkDateTime(h.leftAt)}` : "now"}</td><td className="small">{h.result ?? ""}</td></tr>)}</tbody></table>
      </div>

      <div className="card">
        <h2>Correspondence</h2>
        {c.emails.length === 0 ? <p className="muted">None.</p> : (
          <table>
            <tbody>
              {[...c.emails].sort((x, y) => (x.sentAt ?? x.sendAfter).getTime() - (y.sentAt ?? y.sendAfter).getTime()).map((e) => (
                <tr key={e.id}>
                  <td>
                    <details>
                      <summary>
                        <strong>{e.direction === "in" ? "← " : "→ "}{emailKind(e) || templateName(templates, e.template)}</strong>
                        <span className="small muted"> · {e.subject}</span>
                      </summary>
                      <div className="small muted" style={{ marginTop: 6 }}>From {e.fromAddress} to {e.toAddress}{e.loggedBy ? ` · logged by ${e.loggedBy.replace(/ <.*>$/, "")}` : ""}</div>
                      <p className="small" style={{ whiteSpace: "pre-wrap" }}>{e.body}</p>
                    </details>
                    {inviteSummary(e) && <div className="small" style={{ marginTop: 4 }}>{inviteSummary(e)}</div>}
                    {attachmentNames(e.attachmentsJson).length > 0 && <div className="small muted" style={{ marginTop: 2 }}>Attached: {attachmentNames(e.attachmentsJson).join(", ")}</div>}
                  </td>
                  <td><EmailStatusPill status={e.status} /></td>
                  <td className="small">{e.sentAt ? `${e.direction === "in" ? "Received" : "Sent"} ${formatUkDateTime(e.sentAt)}` : e.cancelledAt ? `Cancelled ${formatUkDateTime(e.cancelledAt)}` : `Due ${formatUkDateTime(e.sendAfter)}`}</td>
                  <td>{e.status === "scheduled" && <ActionForm action={cancelEmailAction.bind(null, c.id, e.id)} submit="Cancel" secondary />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="small muted">→ sent to the candidate, ← received from them. Replies to careers@ from the address on this application are filed here automatically.</p>
        <details style={{ marginBottom: 12 }}>
          <summary className="small"><strong>Log an email sent or received outside the tool</strong> (for example a Round 2 invite sent from Outlook)</summary>
          <ActionForm action={logEmailAction.bind(null, c.id)} submit="Log email" secondary>
            <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
              <div className="field"><label>Direction</label>
                <select name="direction" defaultValue="out"><option value="out">Sent to the candidate</option><option value="in">Received from the candidate</option></select>
              </div>
              <div className="field"><label>Date</label><input name="date" type="date" /></div>
              <div className="field"><label>Time</label><input name="time" type="time" /></div>
              <div className="field"><label>STL address</label><input name="stlAddress" type="email" placeholder="careers@stlpartners.com" /></div>
            </div>
            <div className="field" style={{ maxWidth: 480 }}><label>Subject</label><input name="subject" type="text" /></div>
            <div className="field"><label>Message</label><textarea name="body" rows={5} /></div>
          </ActionForm>
        </details>
        {custom.length > 0 && (
          <ActionForm action={sendTemplateAction.bind(null, c.id)} submit="Send now" secondary>
            <div className="field" style={{ maxWidth: 360 }}>
              <label>Send one of your templates</label>
              <select name="template">{custom.map(([k, t]) => <option key={k} value={k}>{t.name}</option>)}</select>
            </div>
          </ActionForm>
        )}
      </div>

      {canSeeEqualOpportunities(v) && (
        <div className="card">
          <h2>Equal opportunities</h2>
          <p className="small muted">Visible to you only. Never shown to screeners, interviewers or hiring managers.</p>
          {Object.keys(eoAnswers).length === 0 ? <p className="muted">Not answered (or no consent given).</p> : (
            <dl className="kv">{EO_QUESTIONS.filter((q) => eoAnswers[q.id]).map((q) => <Fragment key={q.id}><dt>{q.label}</dt><dd>{eoAnswers[q.id]}</dd></Fragment>)}</dl>
          )}
        </div>
      )}

      {(canSetLegalHold(v) || canCorrectOrDeleteCandidate(v)) && (
        <div className="card">
          <h2>Candidate data</h2>
          {canSetLegalHold(v) && (
            <>
              <h3>Legal hold</h3>
              <p className="small muted" style={{ marginTop: 0 }}>Pauses automatic deletion while there&apos;s a claim or dispute.</p>
              <ActionForm action={legalHoldAction.bind(null, c.id, !c.legalHold)} submit={c.legalHold ? "Remove legal hold" : "Place legal hold"} secondary>
                {!c.legalHold && <div className="field" style={{ maxWidth: 420 }}><input name="reason" type="text" placeholder="Reason (logged)" /></div>}
              </ActionForm>
            </>
          )}
          {canCorrectOrDeleteCandidate(v) && (
            <>
              <h3>Correct contact details (on request)</h3>
              <ActionForm action={correctAction.bind(null, c.id)} submit="Save correction" secondary>
                <div className="grid2">
                  <div className="field"><label>First name</label><input name="firstName" type="text" defaultValue={c.firstName} /></div>
                  <div className="field"><label>Last name</label><input name="lastName" type="text" defaultValue={c.lastName} /></div>
                  <div className="field"><label>Email</label><input name="email" type="email" defaultValue={c.email} /></div>
                  <div className="field"><label>Phone</label><input name="phone" type="text" defaultValue={c.phone} /></div>
                </div>
              </ActionForm>
              <h3>Delete this candidate&apos;s data (on request)</h3>
              <ActionForm action={eraseAction.bind(null, c.id)} submit="Delete permanently" secondary>
                <p className="small muted" style={{ marginTop: 0 }}>Anonymises the record straight away: identity, application, documents, comments and emails. This can&apos;t be undone.</p>
                <div className="row" style={{ marginBottom: 8 }}>
                  <input name="reason" type="text" placeholder="Reason (logged)" style={{ flex: 1 }} />
                  <input name="confirm" type="text" placeholder="Type DELETE" style={{ width: 140 }} />
                </div>
              </ActionForm>
            </>
          )}
        </div>
      )}

      {canSeeAuditLog(v) && (
        <div className="card">
          <div className="spread"><h2>Activity</h2><Link className="small" href={`/hr/audit?candidate=${c.id}`}>Full audit log</Link></div>
          <table><tbody>{c.audit.map((a) => <tr key={a.id}><td className="small" style={{ width: 160 }}>{formatUkDateTime(a.at)}</td><td className="small">{a.actor}</td><td className="small">{a.action}{a.detail ? `: ${a.detail}` : ""}</td></tr>)}</tbody></table>
        </div>
      )}
    </>
  );
}
