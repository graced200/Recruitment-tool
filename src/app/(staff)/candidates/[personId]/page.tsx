import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { actorName, requireCandidates } from "@/lib/auth/current";
import { listProfiles } from "@/lib/people";
import { formatUkDateTime } from "@/lib/dates";
import { parseTemplates, templateName } from "@/lib/mail/templates";
import { emailKind } from "@/lib/mail/inbox";
import { inviteSummary } from "@/lib/interviews";
import { attachmentNames } from "@/lib/mail/attachments";
import { candidateLabel, parseStages, stageByKey } from "@/lib/stages";
import { ActionForm } from "../../ActionForm";
import { EmailStatusPill, OutcomePill } from "../../ui";
import { mergeAction, splitAction } from "../actions";

export const dynamic = "force-dynamic";

/** Unique values, ignoring case and spacing; keeps the first spelling seen (newest application first). */
const distinct = (xs: string[]) => {
  const seen = new Map<string, string>();
  for (const x of xs.map((s) => s.trim()).filter(Boolean)) if (!seen.has(x.toLowerCase())) seen.set(x.toLowerCase(), x);
  return [...seen.values()];
};

export default async function CandidateProfile({ params }: { params: Promise<{ personId: string }> }) {
  const v = await requireCandidates();
  const { personId } = await params;
  const person = await db.person.findUnique({
    where: { id: personId },
    include: {
      applications: {
        where: { anonymisedAt: null },
        orderBy: { submittedAt: "desc" },
        include: { role: true, documents: true, emails: { orderBy: { createdAt: "desc" } } },
      },
    },
  });
  if (!person || person.applications.length === 0) notFound();
  const apps = person.applications;
  for (const a of apps) {
    await audit("view", { candidateId: a.id, roleId: a.roleId, actor: actorName(v), detail: "Candidate profile (identity visible)" });
  }

  const latest = apps[0];
  const emails = distinct(apps.map((a) => a.email));
  const phones = distinct(apps.map((a) => a.phone));
  const correspondence = apps
    .flatMap((a) => a.emails.map((e) => ({ ...e, app: a })))
    .sort((x, y) => (y.sentAt ?? y.sendAfter).getTime() - (x.sentAt ?? x.sendAfter).getTime());

  // Other profiles that might be the same person: same name or phone number.
  const others = (await listProfiles()).filter((p) => p.personId !== personId);
  const names = new Set(apps.map((a) => `${a.firstName} ${a.lastName}`.toLowerCase()));
  const otherPhones = await db.candidate.findMany({
    where: { anonymisedAt: null, personId: { in: others.map((o) => o.personId) } },
    select: { personId: true, phone: true },
  });
  const phoneKey = (p: string) => p.replace(/\D/g, "");
  const myPhones = new Set(phones.map(phoneKey));
  const possible = others.filter(
    (o) => names.has(o.name.toLowerCase()) || otherPhones.some((r) => r.personId === o.personId && myPhones.has(phoneKey(r.phone))),
  );

  return (
    <div className="wrap">
      <p className="small"><Link href="/candidates">← Candidates</Link></p>
      <div className="spread">
        <div>
          <h1 style={{ margin: 0 }}>{latest.firstName} {latest.lastName}</h1>
          <div className="muted small">{apps.length} application{apps.length === 1 ? "" : "s"} · latest {formatUkDateTime(latest.submittedAt)}</div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Contact details</h2>
        <dl className="kv">
          <dt>Email</dt><dd>{emails.join(", ")}</dd>
          <dt>Phone</dt><dd>{phones.join(", ") || "—"}</dd>
          <dt>LinkedIn</dt><dd>{latest.linkedIn || "—"}</dd>
        </dl>
        <p className="small muted">From their applications. To correct details, open the application&apos;s full record.</p>
      </div>

      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <h2 style={{ padding: "16px 16px 0" }}>Applications</h2>
        <table>
          <thead><tr><th>Job</th><th>Applied</th><th>Stage</th><th>Outcome</th><th>CV</th><th></th></tr></thead>
          <tbody>
            {apps.map((a) => {
              const stages = parseStages(a.role.stagesJson);
              const cv = a.documents.find((d) => d.kind === "cv_original");
              return (
                <tr key={a.id}>
                  <td><strong>{a.role.title}</strong><div className="small muted">{candidateLabel(a.number)}</div></td>
                  <td className="small">{formatUkDateTime(a.submittedAt)}</td>
                  <td className="small">{stageByKey(stages, a.stage)?.name ?? a.stage}</td>
                  <td><OutcomePill outcome={a.outcome} />{a.legalHold && <span className="pill reject" style={{ marginLeft: 4 }}>Legal hold</span>}</td>
                  <td className="small">{cv ? <a href={`/hr/candidates/${a.id}/cv`}>{cv.fileName}</a> : "—"}</td>
                  <td className="small">
                    <Link href={`/hr/candidates/${a.id}`}>Full record</Link>
                    {apps.length > 1 && (
                      <div style={{ marginTop: 6 }}>
                        <ActionForm action={splitAction.bind(null, a.id)} submit="Not the same person" secondary confirm="Move this application to a profile of its own?" />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="small muted" style={{ padding: "0 16px 16px" }}>Each application is deleted 6 months after its decision, unless it&apos;s under a legal hold. Deleted applications drop off this profile.</p>
      </div>

      <div className="card">
        <h2>Correspondence</h2>
        {correspondence.length === 0 ? <p className="muted">No emails yet.</p> : (
          <table>
            <tbody>
              {correspondence.map((e) => (
                <tr key={e.id}>
                  <td className="small" style={{ width: 170 }}>{e.sentAt ? `${e.direction === "in" ? "Received" : "Sent"} ${formatUkDateTime(e.sentAt)}` : e.cancelledAt ? `Cancelled ${formatUkDateTime(e.cancelledAt)}` : `Due ${formatUkDateTime(e.sendAfter)}`}</td>
                  <td>
                    <details>
                      <summary><strong>{e.direction === "in" ? "← " : "→ "}{e.subject}</strong> <span className="small muted">· {emailKind(e) || templateName(parseTemplates(e.app.role.templatesJson), e.template)} · {e.app.role.title}</span></summary>
                      <div className="small muted" style={{ marginTop: 6 }}>From {e.fromAddress} to {e.toAddress}{e.loggedBy ? ` · logged by ${e.loggedBy.replace(/ <.*>$/, "")}` : ""}</div>
                      <p className="small" style={{ whiteSpace: "pre-wrap" }}>{e.body}</p>
                    </details>
                    {inviteSummary(e) && <div className="small" style={{ marginTop: 4 }}>{inviteSummary(e)}</div>}
                    {attachmentNames(e.attachmentsJson).length > 0 && <div className="small muted" style={{ marginTop: 2 }}>Attached: {attachmentNames(e.attachmentsJson).join(", ")}</div>}
                  </td>
                  <td><EmailStatusPill status={e.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="small muted">→ sent to the candidate, ← received from them, across all their applications. Replies to careers@ are filed automatically by sender address; emails that went outside the tool (such as a Round 2 invite from Outlook) can be logged on the application&apos;s full record.</p>
      </div>

      {others.length > 0 && (
        <div className="card">
          <h2>Same person, different email?</h2>
          {possible.length > 0 && (
            <p className="small"><strong>Possible matches</strong> (same name or phone): {possible.map((p, i) => <span key={p.personId}>{i > 0 && ", "}<Link href={`/candidates/${p.personId}`}>{p.name}</Link> ({p.email})</span>)}</p>
          )}
          <ActionForm action={mergeAction.bind(null, personId)} submit="Merge into this profile" secondary confirm="Move all of that profile's applications into this one?">
            <div className="field" style={{ maxWidth: 480 }}>
              <label>Profile to merge in</label>
              <select name="fromId" defaultValue="">
                <option value="">Choose…</option>
                {[...possible, ...others.filter((o) => !possible.includes(o)).sort((a, b) => a.name.localeCompare(b.name))].map((o) => (
                  <option key={o.personId} value={o.personId}>{o.name} · {o.email} · {o.applications.length} application{o.applications.length === 1 ? "" : "s"}</option>
                ))}
              </select>
            </div>
          </ActionForm>
          <p className="small muted">You can undo a merge with “Not the same person” on an application.</p>
        </div>
      )}
    </div>
  );
}
