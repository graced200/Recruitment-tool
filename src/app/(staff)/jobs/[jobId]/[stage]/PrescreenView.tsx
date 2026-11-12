import Link from "next/link";
import { db } from "@/lib/db";
import { canSeeCandidateRows, type Viewer } from "@/lib/access";
import { formatUkDateTime } from "@/lib/dates";
import { MANUAL_CHECKS } from "@/lib/applications";
import type { PrescreenCheck } from "@/lib/prescreen";
import type { Stage } from "@/lib/stages";
import { ActionForm } from "../../../ActionForm";
import { ResultPill } from "../../../ui";
import { batchConfirmAction, heldAction, manualCheckAction } from "../../actions";
import Headline from "./Headline";

const VIEWS = [
  { key: "pending", label: "Pending auto-rejection", state: "pending_auto_reject" },
  { key: "held", label: "Held for review", state: "held" },
  { key: "manual", label: "Awaiting manual check", state: "awaiting_manual" },
  { key: "passed", label: "Passed", state: "passed" },
] as const;

function Checks({ json }: { json: string }) {
  const checks = JSON.parse(json) as PrescreenCheck[];
  return (
    <table>
      <tbody>
        {checks.map((k) => (
          <tr key={k.key}><td style={{ width: 170 }}>{k.label}</td><td style={{ width: 100 }}><ResultPill result={k.result} /></td><td className="small">{k.reason}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function PrescreenView({ v, job, stage, view }: { v: Viewer; job: { id: string }; stages: Stage[]; stage: Stage; view?: string }) {
  if (!canSeeCandidateRows(v, job.id, "prescreen")) return <Headline jobId={job.id} />;
  const current = VIEWS.find((x) => x.key === view) ?? VIEWS[0];
  const counts = await db.candidate.groupBy({ by: ["prescreenState"], where: { roleId: job.id, outcome: { in: ["active", "on_hold"] } }, _count: true });
  const passedCount = await db.candidate.count({ where: { roleId: job.id, prescreenState: "passed" } });
  const n = (s: string) => (s === "passed" ? passedCount : counts.find((c) => c.prescreenState === s)?._count ?? 0);
  const cands = await db.candidate.findMany({
    where: { roleId: job.id, prescreenState: current.state, ...(current.state === "passed" ? {} : { outcome: { in: ["active", "on_hold"] } }) },
    orderBy: { submittedAt: "asc" },
  });
  const href = (k: string) => `/jobs/${job.id}/${stage.key}?pv=${k}`;

  return (
    <>
      <div className="subtabs">
        {VIEWS.map((x) => <Link key={x.key} href={href(x.key)} className={x.key === current.key ? "on" : ""}>{x.label} ({n(x.state)})</Link>)}
      </div>

      {cands.length === 0 && <div className="card muted">Nobody here.</div>}

      {current.key === "pending" && cands.length > 0 && (
        <div className="card">
          <h2>Daily confirmation</h2>
          <p className="small muted">These failed an automatic check. Nobody is rejected or emailed until you confirm. Overturned applications go to the manual check.</p>
          <ActionForm action={batchConfirmAction.bind(null, job.id)} submit="Apply decisions">
            <table>
              <thead><tr><th>Candidate</th><th>Applied</th><th>Failed checks</th><th style={{ width: 230 }}>Decision</th></tr></thead>
              <tbody>
                {cands.map((c) => {
                  const failed = (JSON.parse(c.prescreenChecks) as PrescreenCheck[]).filter((k) => k.result === "reject");
                  return (
                    <tr key={c.id}>
                      <td><Link href={`/hr/candidates/${c.id}`}>{c.firstName} {c.lastName}</Link></td>
                      <td className="small">{formatUkDateTime(c.submittedAt)}</td>
                      <td className="small">{failed.map((f) => <div key={f.key}><strong>{f.label}:</strong> {f.reason}</div>)}</td>
                      <td>
                        <div className="choice small">
                          <label><input type="radio" name={`d_${c.id}`} value="confirm" defaultChecked /> Confirm</label>
                          <label><input type="radio" name={`d_${c.id}`} value="overturn" /> Overturn</label>
                          <label><input type="radio" name={`d_${c.id}`} value="later" /> Later</label>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ActionForm>
        </div>
      )}

      {current.key === "held" && cands.map((c) => (
        <div className="card" key={c.id}>
          <div className="spread"><h2><Link href={`/hr/candidates/${c.id}`}>{c.firstName} {c.lastName}</Link></h2><span className="small muted">Applied {formatUkDateTime(c.submittedAt)}</span></div>
          <Checks json={c.prescreenChecks} />
          <div style={{ marginTop: 12 }}>
            <ActionForm action={heldAction.bind(null, job.id, c.id)} submit="Save decision" secondary>
              <div className="row" style={{ alignItems: "flex-end", marginBottom: 10 }}>
                <div className="choice">
                  <label><input type="radio" name="decision" value="pass" /> Pass to manual check</label>
                  <label><input type="radio" name="decision" value="reject" /> Reject</label>
                </div>
                <div style={{ flex: 1, minWidth: 220 }}><input name="reason" type="text" placeholder="Reason (logged)" /></div>
              </div>
            </ActionForm>
          </div>
        </div>
      ))}

      {current.key === "manual" && cands.map((c) => (
        <div className="card" key={c.id}>
          <div className="spread">
            <h2><Link href={`/hr/candidates/${c.id}`}>{c.firstName} {c.lastName}</Link></h2>
            <span className="small"><a href={`/hr/candidates/${c.id}/cv`}>Download CV</a> · <Link href={`/hr/candidates/${c.id}`}>Full application</Link></span>
          </div>
          <details className="small" style={{ marginBottom: 8 }}><summary style={{ cursor: "pointer" }}>Automatic checks</summary><Checks json={c.prescreenChecks} /></details>
          <ActionForm action={manualCheckAction.bind(null, job.id, c.id)} submit="Save manual check">
            <table>
              <tbody>
                {MANUAL_CHECKS.map((m) => (
                  <tr key={m.key}>
                    <td>{m.label}</td>
                    <td style={{ width: 200 }}>
                      <div className="choice small">
                        <label><input type="radio" name={`chk_${m.key}`} value="ok" /> OK</label>
                        <label><input type="radio" name={`chk_${m.key}`} value="issue" /> Issue</label>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="row" style={{ alignItems: "flex-end", margin: "10px 0" }}>
              <div className="choice">
                <label><input type="radio" name="decision" value="pass" /> Pass to CV screening</label>
                <label><input type="radio" name="decision" value="reject" /> Reject</label>
              </div>
              <div style={{ flex: 1, minWidth: 220 }}><input name="reason" type="text" placeholder="Reason (logged)" /></div>
            </div>
          </ActionForm>
        </div>
      ))}

      {current.key === "passed" && cands.length > 0 && (
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>Candidate</th><th>Applied</th><th>Manual check</th></tr></thead>
            <tbody>
              {cands.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/hr/candidates/${c.id}`}>{c.firstName} {c.lastName}</Link></td>
                  <td className="small">{formatUkDateTime(c.submittedAt)}</td>
                  <td className="small">{c.manualReason} <span className="muted">({c.manualDecisionBy?.replace(/ <.*>/, "")})</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
