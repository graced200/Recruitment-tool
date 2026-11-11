import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatMonth, formatUkDateTime, latestStartMonth, ukLocalToInstant } from "@/lib/dates";
import { isCycleLocked } from "@/lib/roles";
import { parseSettings, type WrittenQuestion } from "@/lib/settings";
import { parseTemplates, TEMPLATE_LABELS, type TemplateKey } from "@/lib/mail/templates";
import type { University } from "@/lib/universities";
import { ActionForm } from "../Forms";
import { updateCycleAction, updateDetailsAction, updateTemplateAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function RolePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const role = await db.role.findUnique({ where: { id }, include: { cycles: { orderBy: { createdAt: "desc" }, take: 1 } } });
  if (!role || !role.cycles[0]) notFound();
  const cycle = role.cycles[0];
  const settings = parseSettings(cycle.settingsJson);
  const questions = JSON.parse(role.questionsJson) as WrittenQuestion[];
  const templates = parseTemplates(role.templatesJson);
  const universities = JSON.parse(cycle.universitiesJson) as University[];
  const locked = await isCycleLocked(cycle.id, cycle.kickOffDate);
  const topTier = universities.filter((u) => u.topTier);
  const unverified = topTier.filter((u) => !u.verified).length;

  return (
    <div className="wrap narrow">
      <p className="small"><Link href="/admin/roles">← Roles</Link></p>
      <h1>{role.title}</h1>
      <p className="muted">Form: <Link href={`/apply/${role.slug}`}>/apply/{role.slug}</Link></p>

      <div className="card">
        <h2>Role details</h2>
        <ActionForm action={updateDetailsAction.bind(null, role.id)} submit="Save details">
          <div className="grid2">
            <div className="field"><label htmlFor="title">Role title</label><input id="title" name="title" type="text" defaultValue={role.title} /></div>
            <div className="field"><label htmlFor="location">Location</label><input id="location" name="location" type="text" defaultValue={role.location} /></div>
            <div className="field"><label htmlFor="salaryText">Salary text</label><input id="salaryText" name="salaryText" type="text" defaultValue={role.salaryText} /></div>
            <div className="field"><label htmlFor="roleOwner">Role owner (backup)</label><input id="roleOwner" name="roleOwner" type="text" defaultValue={role.roleOwner} /></div>
          </div>
        </ActionForm>
      </div>

      <div className="card">
        <div className="spread">
          <h2>Cycle settings</h2>
          {locked ? <span className="pill neutral">Fixed for this cycle</span> : <span className="pill review">Editable until kick-off or the first application</span>}
        </div>
        <ActionForm action={updateCycleAction.bind(null, role.id, cycle.id)} submit="Save cycle settings" disabled={locked}>
          <div className="grid2">
            <div className="field"><label htmlFor="kickOffDate">Kick-off date</label><input id="kickOffDate" name="kickOffDate" type="date" defaultValue={cycle.kickOffDate} /></div>
            <div className="field">
              <label htmlFor="closeDate">Application close date</label>
              <input id="closeDate" name="closeDate" type="date" defaultValue={cycle.closeDate} />
              <div className="small muted">Form closes {formatUkDateTime(ukLocalToInstant(cycle.closeDate, settings.formCloseTimeLocal))} UK time</div>
            </div>
            <div className="field">
              <label htmlFor="latestStartOffsetMonths">Latest start: months after close date</label>
              <input id="latestStartOffsetMonths" name="latestStartOffsetMonths" type="number" min="0" defaultValue={settings.latestStartOffsetMonths} />
              <div className="small muted">Latest accepted start month: {formatMonth(latestStartMonth(cycle.closeDate, settings.latestStartOffsetMonths))}</div>
            </div>
            <div className="field">
              <label htmlFor="rejectionEmailDelayHours">Rejection email delay (hours)</label>
              <input id="rejectionEmailDelayHours" name="rejectionEmailDelayHours" type="number" min="0" defaultValue={settings.rejectionEmailDelayHours} />
            </div>
            <div className="field"><label htmlFor="minGpa">Minimum GPA</label><input id="minGpa" name="minGpa" type="number" step="0.01" defaultValue={settings.firstDegree.minGpa} /></div>
            <div className="field"><label htmlFor="gpaScale">GPA scale it applies to</label><input id="gpaScale" name="gpaScale" type="number" step="0.1" defaultValue={settings.firstDegree.gpaScale} /></div>
          </div>
          <h3>Written questions</h3>
          {questions.map((q, i) => (
            <div key={q.id} className="field">
              <input type="hidden" name="qid" value={q.id} />
              <label htmlFor={`q_${q.id}_text`}>Question {i + 1}</label>
              <textarea id={`q_${q.id}_text`} name={`q_${q.id}_text`} rows={2} defaultValue={q.text} />
              <div className="row small" style={{ marginTop: 6 }}>
                Words: <input name={`q_${q.id}_min`} type="number" min="1" defaultValue={q.minWords} style={{ width: 90 }} /> to{" "}
                <input name={`q_${q.id}_max`} type="number" min="1" defaultValue={q.maxWords} style={{ width: 90 }} />
              </div>
            </div>
          ))}
        </ActionForm>
        <h3>University list</h3>
        <p className="small">
          {topTier.length} top-tier universities ({universities.length} listed in total) from: {cycle.rankingEditions}.
          {unverified > 0 && <span className="pill review" style={{ marginLeft: 8 }}>{unverified} unverified</span>}
        </p>
        <p className="small muted">Placeholder list until the scoring framework workbook is loaded.</p>
      </div>

      <div className="card">
        <h2>Email templates</h2>
        <p className="small muted">Placeholders: {"{{firstName}}"}, {"{{lastName}}"}, {"{{roleTitle}}"}. All emails send from the careers address.</p>
        {(Object.keys(TEMPLATE_LABELS) as TemplateKey[]).map((k) => (
          <details key={k} style={{ borderTop: "1px solid var(--line)", padding: "10px 0" }}>
            <summary style={{ cursor: "pointer", fontWeight: 500 }}>{TEMPLATE_LABELS[k]}</summary>
            <div style={{ marginTop: 10 }}>
              <ActionForm action={updateTemplateAction.bind(null, role.id, k)} submit="Save template">
                <div className="field"><label>Subject</label><input name="subject" type="text" defaultValue={templates[k].subject} /></div>
                <div className="field"><label>Body</label><textarea name="body" rows={8} defaultValue={templates[k].body} /></div>
              </ActionForm>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
