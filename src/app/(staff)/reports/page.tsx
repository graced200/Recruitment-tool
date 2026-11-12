import Link from "next/link";
import { db } from "@/lib/db";
import { requireReports } from "@/lib/auth/current";
import { canSeeEqualOpportunities, isJobManager } from "@/lib/access";
import { eoReport, pipelineReport } from "@/lib/reports";
import { OUTCOME_LABEL } from "@/lib/stages";

export const dynamic = "force-dynamic";

// Kat sees every job; a hiring manager sees their own jobs. The equal opportunities section is Kat's only.
export default async function Reports({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const v = await requireReports();
  const { job: jobParam } = await searchParams;
  const jobs = (await db.role.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { candidates: true } } } })).filter((j) => isJobManager(v, j.id));
  const job = jobs.find((j) => j.id === jobParam) ?? jobs.find((j) => j._count.candidates > 0) ?? jobs[0];
  if (!job) return <div className="wrap"><h1>Reports</h1><div className="card muted">No jobs to report on.</div></div>;
  const r = await pipelineReport(job.id);
  const eo = canSeeEqualOpportunities(v) ? await eoReport(job.id) : null;
  const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)}%`);

  return (
    <div className="wrap">
      <h1>Reports</h1>
      <div className="subtabs">
        {jobs.map((j) => <Link key={j.id} href={`/reports?job=${j.id}`} className={j.id === job.id ? "on" : ""}>{j.title}</Link>)}
      </div>

      <div className="card">
        <h2>Pipeline: {job.title}</h2>
        <table>
          <thead><tr><th>Stage</th><th>Reached</th><th>There now</th><th>Pass rate to next stage</th><th>Average time in stage</th></tr></thead>
          <tbody>
            {r.stages.map((s) => (
              <tr key={s.key}>
                <td>{s.name}</td><td>{s.reached}</td><td>{s.current}</td><td>{pct(s.passRate)}</td>
                <td>{s.avgDays === null ? "—" : `${s.avgDays.toFixed(1)} days`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>Outcomes</h3>
        <p className="small">
          {Object.entries(r.outcomes).map(([k, n]) => `${OUTCOME_LABEL[k] ?? k}: ${n}`).join(" · ") || "No applications yet."}
        </p>
        <p className="small muted">Withdrawn and On hold are counted separately from rejections. Totals include candidates whose data has since been deleted (anonymised).</p>
        <h3>Automatic pre-screening failures</h3>
        {r.prescreenReasons.length === 0 ? <p className="muted small">None.</p> : (
          <table><tbody>{r.prescreenReasons.map((x) => <tr key={x.reason}><td>{x.reason}</td><td style={{ width: 80 }}>{x.count}</td></tr>)}</tbody></table>
        )}
      </div>

      {eo && (
        <div className="card">
          <h2>Equal opportunities</h2>
          <p className="small muted">
            Visible to you only. {eo.responded} of {eo.totalApplicants} applicants consented and answered. Numbers below {eo.suppressBelow} are shown as &ldquo;&lt;{eo.suppressBelow}&rdquo; so nobody can be identified.
          </p>
          {eo.questions.map((q) => (
            <details key={q.id} style={{ borderTop: "1px solid var(--line)", padding: "8px 0" }}>
              <summary style={{ cursor: "pointer", fontWeight: 500 }}>{q.label}</summary>
              <table className="small" style={{ marginTop: 6 }}>
                <thead><tr><th>Answer</th>{eo.stageNames.map((s) => <th key={s}>Reached {s}</th>)}</tr></thead>
                <tbody>
                  {q.rows.map((row) => (
                    <tr key={row.option}>
                      <td>{row.option}</td>
                      {row.byStage.map((b) => <td key={b.stage}>{b.count === 0 ? 0 : b.count < eo.suppressBelow ? `<${eo.suppressBelow}` : b.count}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
