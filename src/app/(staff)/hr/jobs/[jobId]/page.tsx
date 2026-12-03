import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireJobManager } from "@/lib/auth/current";
import { canChooseHiringManager, canCreateJobs } from "@/lib/access";
import { formatMonth, latestStartMonth } from "@/lib/dates";
import { isJobLocked } from "@/lib/roleAdmin";
import { parseSettings, type WrittenQuestion } from "@/lib/settings";
import { isBuiltIn, parseTemplates, PLACEHOLDERS } from "@/lib/mail/templates";
import { JOB_STATUSES, parseStages, STAGE_KINDS } from "@/lib/stages";
import { parseCriteria } from "@/lib/criteria";
import { SLOT_LABEL } from "@/lib/screening";
import { ActionForm } from "../../../ActionForm";
import {
  createTemplateAction, criteriaAction, deleteTemplateAction, detailsAction, fixedSettingsAction, hiringManagerAction,
  removeJobAction, stagesAction, statusDatesAction, templateAction, addAttachmentAction, removeAttachmentAction,
} from "../../actions";
import { ALLOWED_EXTENSIONS, formatSize } from "@/lib/mail/attachments";

export const dynamic = "force-dynamic";

export default async function JobSettings({ params, searchParams }: { params: Promise<{ jobId: string }>; searchParams: Promise<{ template?: string }> }) {
  const { jobId } = await params;
  const openTemplate = (await searchParams).template;
  const v = await requireJobManager(jobId);
  const job = await db.role.findUnique({ where: { id: jobId }, include: { cycles: { orderBy: { createdAt: "desc" }, take: 1 }, hiringManager: true, _count: { select: { candidates: true } } } });
  if (!job) notFound();
  const cycle = job.cycles[0];
  const settings = parseSettings(cycle.settingsJson);
  const questions = JSON.parse(job.questionsJson) as WrittenQuestion[];
  const templates = parseTemplates(job.templatesJson);
  const files = await db.templateAttachment.findMany({ where: { roleId: jobId }, orderBy: { createdAt: "asc" } });
  const stages = parseStages(job.stagesJson);
  const criteria = parseCriteria(job.criteriaJson);
  const locked = await isJobLocked(jobId);
  const staff = canChooseHiringManager(v) ? await db.user.findMany({ where: { active: true }, orderBy: { name: "asc" } }) : [];

  return (
    <div className="narrow" style={{ maxWidth: 860 }}>
      <p className="small"><Link href="/hr">← Jobs</Link> · <Link href={`/jobs/${jobId}`}>Open the job</Link></p>
      <h2>{job.title}</h2>

      <div className="card">
        <h2>Status and dates</h2>
        <p className="small muted" style={{ marginTop: 0 }}>These can change at any time. Every change is logged.</p>
        <ActionForm action={statusDatesAction.bind(null, jobId)} submit="Save">
          <div className="grid3">
            <div className="field"><label>Status</label>
              <select name="status" defaultValue={job.status}>{JOB_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
            </div>
            <div className="field"><label>Closing date</label><input type="date" name="closeDate" defaultValue={cycle.closeDate} /></div>
            <div className="field"><label>Latest graduation date <span className="opt">(blank: no check)</span></label><input type="date" name="latestGraduationDate" defaultValue={cycle.latestGraduationDate ?? ""} /></div>
          </div>
          <p className="small muted">The form accepts applications only while the status is Open and before the closing date. Archived jobs are hidden from the Jobs tab.</p>
        </ActionForm>
      </div>

      <div className="card">
        <h2>Hiring manager</h2>
        {canChooseHiringManager(v) ? (
          <ActionForm action={hiringManagerAction.bind(null, jobId)} submit="Save" secondary>
            <div className="field" style={{ maxWidth: 360 }}>
              <select name="userId" defaultValue={job.hiringManagerId ?? ""}>
                <option value="">None</option>
                {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
            <p className="small muted">Kat&apos;s backup for this job: the same rights as Kat for it, except equal opportunities data and the audit log.</p>
          </ActionForm>
        ) : <p>{job.hiringManager?.name ?? "None"}</p>}
      </div>

      <div className="card">
        <div className="spread">
          <h2>Job set-up</h2>
          {locked ? <span className="pill neutral">Fixed: applications have opened</span> : <span className="pill review">Editable until applications open</span>}
        </div>
        <h3>Details</h3>
        <ActionForm action={detailsAction.bind(null, jobId)} submit="Save details" secondary disabled={locked}>
          <div className="grid3">
            <div className="field"><label>Title</label><input name="title" type="text" defaultValue={job.title} /></div>
            <div className="field"><label>Location</label><input name="location" type="text" defaultValue={job.location} /></div>
            <div className="field"><label>Salary text</label><input name="salaryText" type="text" defaultValue={job.salaryText} /></div>
          </div>
        </ActionForm>

        <h3>Stages</h3>
        <ActionForm action={stagesAction.bind(null, jobId)} submit="Save stages" secondary disabled={locked}>
          <table className="small">
            <thead><tr><th style={{ width: 70 }}>Order</th><th>Name</th><th>Type</th>{!locked && <th>Remove</th>}</tr></thead>
            <tbody>
              {[...stages, ...(locked ? [] : [{ key: "", name: "", kind: "custom" as const }])].map((st, i) => (
                <tr key={st.key || "new"}>
                  <td><input type="number" name="order" defaultValue={i + 1} style={{ width: 60 }} /><input type="hidden" name="key" value={st.key} /></td>
                  <td><input type="text" name="name" defaultValue={st.name} placeholder={st.key ? "" : "Add a stage…"} /></td>
                  <td>
                    <select name="kind" defaultValue={st.kind}>
                      {STAGE_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
                    </select>
                  </td>
                  {!locked && <td>{st.key && st.kind !== "prescreen" && <input type="checkbox" name="remove" value={st.key} />}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </ActionForm>

        <h3>Eligibility and written questions</h3>
        <ActionForm action={fixedSettingsAction.bind(null, jobId)} submit="Save" secondary disabled={locked}>
          <div className="grid2">
            <div className="field"><label>Applications open</label><input type="date" name="kickOffDate" defaultValue={cycle.kickOffDate} /></div>
            <div className="field">
              <label>Latest start: months after closing date</label>
              <input type="number" name="latestStartOffsetMonths" min="0" defaultValue={settings.latestStartOffsetMonths} />
              <div className="small muted">Currently {formatMonth(latestStartMonth(cycle.closeDate, settings.latestStartOffsetMonths))}</div>
            </div>
            <div className="field"><label>Minimum GPA</label><input type="number" step="0.01" name="minGpa" defaultValue={settings.firstDegree.minGpa} /></div>
            <div className="field"><label>GPA scale it applies to</label><input type="number" step="0.1" name="gpaScale" defaultValue={settings.firstDegree.gpaScale} /></div>
          </div>
          {questions.map((q, i) => (
            <div className="field" key={q.id}>
              <input type="hidden" name="qid" value={q.id} />
              <label>Written question {i + 1}</label>
              <textarea name={`q_${q.id}_text`} rows={2} defaultValue={q.text} />
              <div className="row small" style={{ marginTop: 6 }}>
                Words: <input name={`q_${q.id}_min`} type="number" defaultValue={q.minWords} style={{ width: 90 }} /> to <input name={`q_${q.id}_max`} type="number" defaultValue={q.maxWords} style={{ width: 90 }} />
              </div>
            </div>
          ))}
        </ActionForm>

        <h3>Scoring criteria</h3>
        {Object.entries(criteria).map(([slot, list]) => (
          <details key={slot} style={{ borderTop: "1px solid var(--line)", padding: "8px 0" }}>
            <summary style={{ cursor: "pointer", fontWeight: 500 }}>{SLOT_LABEL[slot] ?? slot}: {list.length} criteria, out of {list.reduce((a, c) => a + c.max, 0)}</summary>
            <ActionForm action={criteriaAction.bind(null, jobId, slot)} submit="Save criteria" secondary disabled={locked}>
              {list.map((c) => (
                <div key={c.id} style={{ borderTop: "1px dashed var(--line)", padding: "8px 0" }}>
                  <div className="field"><label>Criterion (scored 1–{c.max})</label><input name={`${c.id}_name`} type="text" defaultValue={c.name} /></div>
                  <div className="field"><label>Guidance <span className="opt">(optional)</span></label><input name={`${c.id}_help`} type="text" defaultValue={c.help ?? ""} /></div>
                  {Array.from({ length: c.max }, (_, i) => (
                    <div className="row small" key={i} style={{ marginBottom: 4 }}><strong style={{ width: 16 }}>{i + 1}</strong><input name={`${c.id}_d${i + 1}`} type="text" defaultValue={c.descriptors[String(i + 1)]} style={{ flex: 1 }} /></div>
                  ))}
                </div>
              ))}
            </ActionForm>
          </details>
        ))}
      </div>

      <div className="card">
        <h2>Email templates</h2>
        <p className="small muted">All emails send from careers@stlpartners.com. An email won&apos;t send if one of its placeholders has nothing to fill it.</p>
        <details className="small" style={{ marginBottom: 8 }}>
          <summary style={{ cursor: "pointer" }}>Placeholders you can use</summary>
          <table style={{ marginTop: 6 }}><tbody>{PLACEHOLDERS.map((p) => <tr key={p.key}><td><code>{`{{${p.key}}}`}</code></td><td>{p.description}</td></tr>)}</tbody></table>
        </details>
        {Object.entries(templates).map(([k, t]) => (
          <details key={k} id={`template-${k}`} open={openTemplate === k} style={{ scrollMarginTop: 16, borderTop: "1px solid var(--line)", padding: "10px 0" }}>
            <summary style={{ cursor: "pointer", fontWeight: 500 }}>{t.name} {isBuiltIn(k) ? <span className="pill na">Sent by the tool</span> : <span className="pill neutral">Your template</span>}{files.some((f) => f.templateKey === k) && <span className="small muted"> · {files.filter((f) => f.templateKey === k).length} file{files.filter((f) => f.templateKey === k).length === 1 ? "" : "s"} attached</span>}</summary>
            <div style={{ marginTop: 10 }}>
              <ActionForm action={templateAction.bind(null, jobId, k)} submit="Save template" secondary>
                {!isBuiltIn(k) && <div className="field"><label>Name</label><input name="name" type="text" defaultValue={t.name} /></div>}
                <div className="field"><label>Subject</label><input name="subject" type="text" defaultValue={t.subject} /></div>
                <div className="field"><label>Body</label><textarea name="body" rows={8} defaultValue={t.body} /></div>
              </ActionForm>
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px dashed var(--line)" }}>
                <h4 style={{ margin: "0 0 6px" }}>Attached files</h4>
                {files.filter((f) => f.templateKey === k).length === 0 && <p className="small muted" style={{ margin: "0 0 6px" }}>None. Files added here are sent with every email from this template.</p>}
                {files.filter((f) => f.templateKey === k).map((f) => (
                  <div key={f.id} className="row small" style={{ gap: 10, marginBottom: 6 }}>
                    <a href={`/hr/jobs/${jobId}/attachments/${f.id}`}>{f.fileName}</a>
                    <span className="muted">{formatSize(f.size)} · added by {f.uploadedBy.replace(/ <.*>$/, "")}</span>
                    <ActionForm action={removeAttachmentAction.bind(null, jobId, f.id)} submit="Remove" secondary confirm={`Remove ${f.fileName} from this template? Emails already sent keep it.`} />
                  </div>
                ))}
                <ActionForm action={addAttachmentAction.bind(null, jobId, k)} submit="Attach file" secondary>
                  <div className="field" style={{ maxWidth: 420 }}>
                    <input name="file" type="file" accept={ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(",")} />
                    <div className="small muted">PDF, Word, PowerPoint or Excel, up to 5MB.</div>
                  </div>
                </ActionForm>
              </div>
              {!isBuiltIn(k) && <div style={{ marginTop: 6 }}><ActionForm action={deleteTemplateAction.bind(null, jobId, k)} submit="Delete template" secondary confirm="Delete this template and its attached files?" /></div>}
            </div>
          </details>
        ))}
        <details style={{ borderTop: "1px solid var(--line)", padding: "10px 0" }}>
          <summary style={{ cursor: "pointer", fontWeight: 500 }}>+ New template</summary>
          <div style={{ marginTop: 10 }}>
            <ActionForm action={createTemplateAction.bind(null, jobId)} submit="Create template">
              <div className="field"><label>Name</label><input name="name" type="text" /></div>
              <div className="field"><label>Subject</label><input name="subject" type="text" /></div>
              <div className="field"><label>Body</label><textarea name="body" rows={8} defaultValue={"Dear {{firstName}},\n\n\n\nBest wishes,\n\nThe STL Partners recruitment team"} /></div>
            </ActionForm>
          </div>
        </details>
      </div>

      {canCreateJobs(v) && job._count.candidates === 0 && (
        <div className="card">
          <h2>Remove this job</h2>
          <ActionForm action={removeJobAction.bind(null, jobId)} submit="Remove job" secondary confirm="Remove this job posting and its form?" />
        </div>
      )}
    </div>
  );
}
