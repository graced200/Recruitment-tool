import Link from "next/link";
import { db } from "@/lib/db";
import {
  canOpenApplication, canReleaseScores, canSeeCorrespondence, canReopenScore, isJobManager, scoringSlot, showName, type Viewer,
} from "@/lib/access";
import { BANDS, DEFAULT_CRITERIA } from "@/lib/criteria";
import { formatUkDateTime } from "@/lib/dates";
import { emailKind } from "@/lib/mail/inbox";
import { parseTemplates, templateName } from "@/lib/mail/templates";
import { inviteSummary } from "@/lib/interviews";
import { attachmentNames } from "@/lib/mail/attachments";
import { findIdentifiers } from "@/lib/redaction";
import { getRedactedCv, rankings, SLOT_LABEL, type RankingRow } from "@/lib/screening";
import { candidateLabel, SCORER_SLOTS, type Stage } from "@/lib/stages";
import type { WrittenQuestion } from "@/lib/settings";
import type { University } from "@/lib/universities";
import { ActionForm } from "../../../ActionForm";
import { DecisionPill, OutcomePill } from "../../../ui";
import {
  assignAction, outcomeAction, progressAction, redactPhraseAction, rejectAction, releaseRedactedAction, releaseScoresAction,
  reopenAction, round2DateAction, saveRedactionAction,
} from "../../actions";
import ScoreForm from "./ScoreForm";

type Job = { id: string; title: string; questionsJson: string; criteriaJson: string; templatesJson: string };

export default async function ScoredView({
  v, job, stages, stage, selectedId, showRankings,
}: { v: Viewer; job: Job; stages: Stage[]; stage: Stage; selectedId?: string; showRankings: boolean }) {
  const kind = stage.kind;
  const manager = isJobManager(v, job.id);
  const r = await rankings(v, job.id, stage.key);
  const cands = await db.candidate.findMany({
    where: { roleId: job.id, stage: stage.key, outcome: { in: ["active", "on_hold"] }, anonymisedAt: null },
    include: { assignments: { include: { user: true } }, scores: true, cycle: true },
    orderBy: { number: "asc" },
  });
  const label = (c: { firstName: string; lastName: string; number: number; stage: string }) =>
    showName(v, job.id, stages, c.stage) ? `${c.firstName} ${c.lastName}` : candidateLabel(c.number);
  const mineFirst = cands.find((c) => c.assignments.some((a) => a.userId === v.id && !a.conflictFlaggedAt));
  const selected = cands.find((c) => c.id === selectedId) ?? mineFirst ?? cands[0];
  const base = `/jobs/${job.id}/${stage.key}`;

  return (
    <div className="stage-grid">
      <aside>
        <div className="subtabs">
          <Link href={selected ? `${base}?c=${selected.id}` : base} className={!showRankings ? "on" : ""}>Candidates</Link>
          <Link href={`${base}?view=rankings`} className={showRankings ? "on" : ""}>Rankings</Link>
        </div>
        <div className="sidebar">
          {cands.length === 0 && <div className="small muted" style={{ padding: 14 }}>No candidates at this stage.</div>}
          {cands.map((c) => {
            const mine = c.assignments.some((a) => a.userId === v.id && !a.conflictFlaggedAt);
            const myScore = c.scores.find((s) => s.userId === v.id);
            return (
              <Link key={c.id} href={`${base}?c=${c.id}`} className={!showRankings && selected?.id === c.id ? "on" : ""}>
                {label(c)}
                <div className="meta">
                  {mine ? (myScore?.submittedAt ? "You've scored" : "Assigned to you") : c.assignments.length ? "Assigned" : "Not assigned yet"}
                  {c.outcome === "on_hold" ? " · On hold" : ""}
                </div>
              </Link>
            );
          })}
        </div>
      </aside>

      <section>
        {showRankings ? <Rankings v={v} job={job} stage={stage} r={r} /> : selected ? (
          <CandidatePanel v={v} job={job} stages={stages} stage={stage} c={selected} row={r.rows.find((x) => x.candidateId === selected.id)!} manager={manager} label={label(selected)} roundInfo={{ fully: r.fully, total: r.total, open: r.roundOpen }} />
        ) : <div className="card muted">Nobody at this stage yet.</div>}
      </section>
    </div>
  );

  // ---- pieces ----
  async function CandidatePanel({
    v, job, stages, stage, c, row, manager, label, roundInfo,
  }: {
    v: Viewer; job: Job; stages: Stage[]; stage: Stage; c: (typeof cands)[number]; row: RankingRow; manager: boolean; label: string;
    roundInfo: { fully: number; total: number; open: boolean };
  }) {
    const openable = canOpenApplication(v, c, kind);
    const slot = scoringSlot(v, c, kind);
    const criteria = { ...DEFAULT_CRITERIA, ...(JSON.parse(job.criteriaJson || "{}") as typeof DEFAULT_CRITERIA) };
    const myScore = slot ? c.scores.find((s) => s.userId === v.id && s.stage === slot) : undefined;
    const myConflict = c.assignments.find((a) => a.userId === v.id && a.conflictFlaggedAt);
    const questions = JSON.parse(job.questionsJson) as WrittenQuestion[];
    const app = JSON.parse(c.applicationJson || "{}") as { answers?: Record<string, string>; firstDegree?: { university: string }; masters?: { university: string } | null };
    const redactedAnswers = JSON.parse(c.redactedAnswersJson ?? "{}") as Record<string, string>;
    const redactedCv = kind === "cv_screening" && openable ? await getRedactedCv(c.id) : null;
    const scored = c.scores.some((s) => s.stage === "cv_screening" && s.submittedAt);
    const staff = manager ? await db.user.findMany({ where: { active: true }, orderBy: { name: "asc" } }) : [];
    const showEmails = kind !== "cv_screening" && canSeeCorrespondence(v, c);
    const emails = showEmails ? await db.emailLog.findMany({ where: { candidateId: c.id }, orderBy: { createdAt: "asc" } }) : [];
    const templates = parseTemplates(job.templatesJson);

    return (
      <>
        <div className="card">
          <div className="spread">
            <h2 style={{ margin: 0 }}>{label}</h2>
            <div className="row">
              <OutcomePill outcome={c.outcome} />
              {manager && <Link className="small" href={`/hr/candidates/${c.id}`}>Full record</Link>}
            </div>
          </div>
          <div className="small muted" style={{ marginTop: 4 }}>
            {(SCORER_SLOTS[kind] ?? []).map((sl) => {
              const people = c.assignments.filter((a) => a.stage === sl.stage);
              return <div key={sl.stage}>{SLOT_LABEL[sl.stage]}: {people.length ? people.map((a) => `${a.user.name}${a.conflictFlaggedAt ? " (conflict flagged)" : ""}`).join(", ") : "not assigned"}</div>;
            })}
            {kind === "round2" && <div>Round 2: {c.round2At ? formatUkDateTime(c.round2At) : "date not recorded yet"}</div>}
          </div>
        </div>

        {slot && !myScore?.submittedAt && (
          <div className="card">
            <h2>Your score</h2>
            <ScoreForm
              jobId={job.id}
              candidateId={c.id}
              criteria={criteria[slot]}
              bands={BANDS[slot]?.bands ?? null}
              reopened={!!myScore?.reopenedAt}
              initial={{
                items: Object.fromEntries((myScore ? (JSON.parse(myScore.itemsJson) as { criterionId: string; value: number | null; comment?: string }[]) : []).map((i) => [i.criterionId, { value: i.value, comment: i.comment ?? "" }])),
                overallComment: myScore?.overallComment ?? "",
                decision: myScore?.decision ?? "",
              }}
            />
          </div>
        )}
        {myScore?.submittedAt && <div className="notice ok" style={{ marginBottom: 16 }}>You submitted your score on {formatUkDateTime(myScore.submittedAt)}. It&apos;s locked; ask Kat if it needs reopening.</div>}
        {myConflict && <div className="notice" style={{ marginBottom: 16 }}>You flagged a conflict of interest for this candidate, so you can&apos;t score them. Kat will reassign them.</div>}

        <ScoresCard v={v} job={job} row={row} kind={kind} roundInfo={roundInfo} criteria={criteria} />

        {openable && (
          <div className="card">
            <h2>Application</h2>
            {kind === "cv_screening" ? (
              <>
                {manager && <p className="small muted">The screener sees this redacted copy only.</p>}
                <h3>CV (redacted)</h3>
                <pre className="mail" style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 13, maxHeight: 520, overflow: "auto" }}>{redactedCv ?? "No redacted copy yet."}</pre>
                {questions.map((q, i) => (
                  <div key={q.id}><h3>{i + 1}. {q.text}</h3><p style={{ whiteSpace: "pre-wrap" }}>{redactedAnswers[q.id]}</p></div>
                ))}
              </>
            ) : (
              <>
                <p><a href={`/jobs/${job.id}/cv/${c.id}`}>Download CV</a></p>
                {c.adjustmentsResponse && <div className="notice" style={{ marginBottom: 10 }}><strong>Adjustments requested:</strong> {c.adjustmentsResponse}</div>}
                {questions.map((q, i) => (
                  <div key={q.id}><h3>{i + 1}. {q.text}</h3><p style={{ whiteSpace: "pre-wrap" }}>{app.answers?.[q.id]}</p></div>
                ))}
              </>
            )}
          </div>
        )}
        {showEmails && (
          <div className="card">
            <h2>Correspondence</h2>
            {emails.length === 0 ? <p className="muted">No emails yet.</p> : (
              <table>
                <tbody>
                  {[...emails].sort((x, y) => (x.sentAt ?? x.sendAfter).getTime() - (y.sentAt ?? y.sendAfter).getTime()).map((e) => (
                    <tr key={e.id}>
                      <td className="small" style={{ width: 170 }}>{e.sentAt ? `${e.direction === "in" ? "Received" : "Sent"} ${formatUkDateTime(e.sentAt)}` : e.cancelledAt ? "Cancelled" : `Due ${formatUkDateTime(e.sendAfter)}`}</td>
                      <td>
                        <details>
                          <summary><strong>{e.direction === "in" ? "← " : "→ "}{e.subject}</strong> <span className="small muted">· {emailKind(e) || templateName(templates, e.template)}</span></summary>
                          <div className="small muted" style={{ marginTop: 6 }}>From {e.fromAddress} to {e.toAddress}</div>
                          <p className="small" style={{ whiteSpace: "pre-wrap" }}>{e.body}</p>
                        </details>
                        {inviteSummary(e) && <div className="small" style={{ marginTop: 4 }}>{inviteSummary(e)}</div>}
                        {attachmentNames(e.attachmentsJson).length > 0 && <div className="small muted" style={{ marginTop: 2 }}>Attached: {attachmentNames(e.attachmentsJson).join(", ")}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="small muted">Emails to and from the candidate about this job. Seen by Kat, the hiring manager and the candidate&apos;s interviewers.</p>
          </div>
        )}

        {!openable && !manager && (
          <p className="small muted">Only the people assigned to this candidate can open their application.</p>
        )}

        {manager && (
          <div className="card">
            <h2>Manage</h2>
            {(SCORER_SLOTS[kind] ?? []).map((sl) => {
              const current = c.assignments.filter((a) => a.stage === sl.stage && !a.conflictFlaggedAt).map((a) => a.userId);
              const options = staff.filter((u) => sl.stage !== "cv_screening" || u.canScreen);
              return (
                <div key={sl.stage} style={{ marginBottom: 12 }}>
                  <h3>{SLOT_LABEL[sl.stage]}</h3>
                  {c.assignments.filter((a) => a.stage === sl.stage && a.conflictFlaggedAt).map((a) => (
                    <div key={a.id} className="notice" style={{ marginBottom: 6 }}>{a.user.name} flagged a conflict of interest{a.conflictNote ? `: ${a.conflictNote}` : ""}. Choose someone else.</div>
                  ))}
                  <ActionForm action={assignAction.bind(null, job.id, c.id, sl.stage)} submit="Save" secondary>
                    <div className="row" style={{ marginBottom: 8 }}>
                      {Array.from({ length: sl.count }, (_, i) => (
                        <select key={i} name="userId" defaultValue={current[i] ?? ""} style={{ maxWidth: 240 }}>
                          <option value="">Choose…</option>
                          {options.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                        </select>
                      ))}
                    </div>
                  </ActionForm>
                  {sl.stage === "cv_screening" && <p className="small muted" style={{ margin: "4px 0 0" }}>Only people with permission to screen CVs are listed.</p>}
                </div>
              );
            })}

            {kind === "cv_screening" && !scored && (
              <RedactionTools jobId={job.id} c={c} questions={questions} redactedAnswers={redactedAnswers} redactedCv={redactedCv} app={app} />
            )}

            {kind === "round1" && (
              <>
                <h3>Round 1 interview</h3>
                <p style={{ marginTop: 0 }}><Link className="btn" href={`/jobs/${job.id}/schedule/${c.id}`}>Schedule interview</Link></p>
                <p className="small muted">Book it yourself using the interviewers&apos; calendars, or leave the candidate to book their own slot (phase 3); the same page shows the times they&apos;d be offered.{c.round1At ? ` Booked: ${formatUkDateTime(c.round1At)}.` : ""}</p>
              </>
            )}
            {kind === "round2" && (
              <>
                <h3>Round 2 interview</h3>
                <p style={{ marginTop: 0 }}><Link className="btn" href={`/jobs/${job.id}/schedule/${c.id}`}>Schedule interview</Link></p>
                <p className="small muted">Find a time using the interviewers&apos; calendars and send the invite. If it was arranged another way, record the date here instead.</p>
                <ActionForm action={round2DateAction.bind(null, job.id, c.id)} submit="Save date" secondary>
                  <div className="row" style={{ marginBottom: 8 }}>
                    <input type="date" name="date" defaultValue={c.round2At ? c.round2At.toISOString().slice(0, 10) : ""} style={{ maxWidth: 180 }} />
                    <input type="time" name="time" defaultValue={c.round2At ? c.round2At.toISOString().slice(11, 16) : "10:00"} style={{ maxWidth: 120 }} />
                  </div>
                </ActionForm>
              </>
            )}

            <h3>Decision</h3>
            {c.outcome === "active" ? (
              <div className="grid2">
                <ActionForm action={progressAction.bind(null, job.id, c.id)} submit={`Progress to the next stage`} confirm={`Move ${label} to the next stage?`}>
                  {kind === "cv_screening" && <p className="small muted" style={{ marginTop: 0 }}>The Round 1 invite with the booking link arrives with Round 1 booking (phase 3).</p>}
                </ActionForm>
                <ActionForm action={rejectAction.bind(null, job.id, c.id)} submit="Reject and send email" danger confirm={`Reject ${label}? The rejection email is sent straight away.`}>
                  <div className="field"><input name="reason" type="text" placeholder="Reason (logged, not sent)" /></div>
                  {kind === "round2" && (
                    <div className="field">
                      <label>Feedback for the candidate (goes into the email)</label>
                      <textarea name="feedback" rows={4} placeholder="Draw on the scorers' comments above" />
                    </div>
                  )}
                </ActionForm>
              </div>
            ) : null}
            <div style={{ marginTop: 10 }}>
              <ActionForm action={outcomeAction.bind(null, job.id, c.id)} submit="Update status" secondary>
                <div className="row" style={{ marginBottom: 8 }}>
                  <select name="outcome" defaultValue="">
                    <option value="">Withdrawn or on hold…</option>
                    <option value="withdrawn">Withdrawn</option>
                    {c.outcome === "active" && <option value="on_hold">On hold</option>}
                    {c.outcome === "on_hold" && <option value="active">Resume (back to active)</option>}
                  </select>
                  <input name="reason" type="text" placeholder="Note (optional)" style={{ flex: 1, minWidth: 160 }} />
                </div>
              </ActionForm>
            </div>
          </div>
        )}
      </>
    );
  }
}

function ScoresCard({
  v, job, row, kind, roundInfo, criteria,
}: {
  v: Viewer; job: { id: string }; row: RankingRow; kind: string; roundInfo: { fully: number; total: number; open: boolean };
  criteria: Record<string, { id: string; name: string; max: number }[]>;
}) {
  if (row.visibility === "progress_only") {
    return (
      <div className="card">
        <h2>Scores</h2>
        <p className="muted">Scores are hidden until every score for this round is in: {roundInfo.fully} of {roundInfo.total} candidates fully scored.</p>
      </div>
    );
  }
  const others = row.scores.filter((s) => s.submitted && !(row.visibility === "own" && s.mine));
  if (!others.length && !row.summary.length) {
    return (
      <div className="card">
        <h2>Scores</h2>
        <p className="muted">{row.visibility === "own" ? "You'll see the other scores for this candidate once you've submitted yours." : "No scores submitted yet."}</p>
      </div>
    );
  }
  return (
    <div className="card">
      <h2>Scores</h2>
      {row.summary.length > 0 && (
        <div className="stats">
          {row.summary.map((s) => (
            <div className="stat" key={s.label}><div className="n" style={{ fontSize: 22 }}>{s.value}</div><div className="l">{s.label}{s.band ? ` · ${s.band}` : ""}</div></div>
          ))}
        </div>
      )}
      {others.map((s) => (
        <div key={s.id} style={{ borderTop: "1px solid var(--line)", padding: "10px 0" }}>
          <div className="spread">
            <strong>{s.scorer} <span className="muted small">({SLOT_LABEL[s.slot]})</span></strong>
            <span>{s.total} / {s.maxTotal} <DecisionPill decision={s.decision} /></span>
          </div>
          {s.comment && <p style={{ whiteSpace: "pre-wrap", margin: "6px 0" }}>{s.comment}</p>}
          <details className="small">
            <summary style={{ cursor: "pointer" }}>Criterion scores</summary>
            <table>
              <tbody>
                {s.items.map((it) => {
                  const cr = criteria[s.slot]?.find((x) => x.id === it.criterionId);
                  return <tr key={it.criterionId}><td>{cr?.name ?? it.criterionId}</td><td style={{ width: 70 }}>{it.value} / {cr?.max}</td><td>{it.comment ?? ""}</td></tr>;
                })}
              </tbody>
            </table>
          </details>
          {canReopenScore(v) && (
            <div style={{ marginTop: 6 }}>
              <ActionForm action={reopenAction.bind(null, job.id, s.id)} submit="Reopen score" secondary>
                <div className="field" style={{ marginBottom: 6 }}><input name="reason" type="text" placeholder="Reason for reopening (logged)" /></div>
              </ActionForm>
            </div>
          )}
        </div>
      ))}
      <p className="small muted">Comments follow the same visibility rules as scores.</p>
    </div>
  );
}

function RedactionTools({
  jobId, c, questions, redactedAnswers, redactedCv, app,
}: {
  jobId: string;
  c: { id: string; firstName: string; lastName: string; email: string; phone: string; redactionReleasedAt: Date | null; assignments: { stage: string; conflictFlaggedAt: Date | null }[]; cycle: { universitiesJson: string } };
  questions: WrittenQuestion[]; redactedAnswers: Record<string, string>; redactedCv: string | null;
  app: { firstDegree?: { university: string }; masters?: { university: string } | null };
}) {
  const terms = {
    firstName: c.firstName, lastName: c.lastName, email: c.email, phone: c.phone,
    universities: [app.firstDegree?.university, app.masters?.university].filter(Boolean) as string[],
    universityList: JSON.parse(c.cycle.universitiesJson) as University[],
  };
  const warnings = [
    ...(redactedCv ? findIdentifiers(redactedCv, terms).map((h) => `The CV may still contain ${h}`) : []),
    ...questions.flatMap((q, i) => findIdentifiers(redactedAnswers[q.id] ?? "", terms).map((h) => `Written answer ${i + 1} mentions ${h}`)),
  ];
  return (
    <>
      <h3>Redaction check {c.redactionReleasedAt ? <span className="pill neutral">Released {formatUkDateTime(c.redactionReleasedAt)}</span> : <span className="pill review">Not released yet</span>}</h3>
      <p className="small muted" style={{ marginTop: 0 }}>
        Name, universities, email, phone, address and LinkedIn were removed automatically; employer names stay. Check it and add anything else by hand ([REDACTED]).
      </p>
      {redactedCv === null && <div className="notice" style={{ marginBottom: 8 }}>The CV&apos;s text couldn&apos;t be read automatically. Paste it in below and redact it.</div>}
      {warnings.length > 0 && <div className="notice" style={{ marginBottom: 8 }}>{warnings.map((w) => <div key={w}>{w}.</div>)}</div>}
      <details>
        <summary style={{ cursor: "pointer" }}>Edit the redacted copy</summary>
        <div style={{ marginTop: 8 }}>
          <ActionForm action={saveRedactionAction.bind(null, jobId, c.id)} submit="Save redacted copy" secondary>
            <div className="field"><textarea name="cv" rows={14} defaultValue={redactedCv ?? ""} style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 13 }} /></div>
            {questions.map((q, i) => (
              <div className="field" key={q.id}><label>Written answer {i + 1}</label><textarea name={`answer_${q.id}`} rows={5} defaultValue={redactedAnswers[q.id] ?? ""} /></div>
            ))}
          </ActionForm>
        </div>
      </details>
      <div style={{ margin: "10px 0" }}>
        <ActionForm action={redactPhraseAction.bind(null, jobId, c.id)} submit="Redact everywhere" secondary>
          <div className="field" style={{ marginBottom: 8 }}><input name="phrase" type="text" placeholder="A word or phrase to redact in the CV and answers (blank: redact identifying details in the answers)" /></div>
        </ActionForm>
      </div>
      {!c.redactionReleasedAt && (
        <ActionForm action={releaseRedactedAction.bind(null, jobId, c.id)} submit="Release to the screener" />
      )}
    </>
  );
}

async function Rankings({ v, job, stage, r }: { v: Viewer; job: { id: string }; stage: Stage; r: Awaited<ReturnType<typeof rankings>> }) {
  const progressOnly = r.rows.length > 0 && r.rows.every((x) => x.visibility === "progress_only");
  const visibleRows = r.rows.filter((x) => x.visibility !== "progress_only");
  return (
    <div className="card">
      <div className="spread">
        <h2>Rankings: {stage.name}</h2>
        <span className="small muted">{r.fully} of {r.total} candidates fully scored</span>
      </div>
      {r.release && <div className="notice" style={{ marginBottom: 10 }}>Scores were released early by {r.release.releasedBy.replace(/ <.*>/, "")} on {formatUkDateTime(r.release.releasedAt)}, before every score was in.</div>}
      {stage.kind !== "cv_screening" && !r.roundOpen && canReleaseScores(v, job.id) && (
        <div style={{ marginBottom: 12 }}>
          <ActionForm action={releaseScoresAction.bind(null, job.id, stage.key)} submit="Release scores now" secondary confirm="Show every score, decision, comment and the rankings to all users now, before all scores are in? This is logged.">
            <p className="small muted" style={{ marginTop: 0 }}>Scores, comments and rankings become visible to everyone once all scores are in. Release them now if someone will never submit.</p>
          </ActionForm>
        </div>
      )}
      {progressOnly ? (
        <p className="muted">Rankings appear once all scores for this round are in.</p>
      ) : visibleRows.length === 0 ? <p className="muted">No candidates.</p> : (
        <table>
          <thead><tr><th>#</th><th>Candidate</th><th>Score</th><th>Decisions and comments</th></tr></thead>
          <tbody>
            {visibleRows.map((row, i) => (
              <tr key={row.candidateId}>
                <td>{row.sortValue !== null ? i + 1 : "—"}</td>
                <td><Link href={`/jobs/${job.id}/${stage.key}?c=${row.candidateId}`}>{row.label}</Link>{!row.fullyScored && <div className="small muted">Not fully scored</div>}</td>
                <td className="small">{row.summary.length ? row.summary.map((s) => <div key={s.label}><strong>{s.label}:</strong> {s.value}{s.band ? ` (${s.band})` : ""}</div>) : <span className="muted">—</span>}</td>
                <td className="small">
                  {row.scores.filter((s) => s.submitted).map((s) => (
                    <div key={s.id} style={{ marginBottom: 6 }}>
                      <strong>{s.scorer}</strong> <DecisionPill decision={s.decision} />{s.comment ? <div>{s.comment}</div> : null}
                    </div>
                  ))}
                  {row.visibility === "own" && <span className="muted">Others&apos; scores appear once you&apos;ve submitted yours.</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {r.rows.some((x) => x.visibility === "progress_only") && !progressOnly && (
        <p className="small muted">Other candidates&apos; scores are hidden until every score for this round is in.</p>
      )}
      <p className="small muted">Scorers recommend; Kat or the hiring manager makes each Progress or Reject decision.</p>
    </div>
  );
}
