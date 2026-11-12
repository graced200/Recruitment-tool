import { headlineCounts } from "@/lib/reports";

/** What everyone except Kat and the hiring manager sees in All and Pre-screening: counts, no rows. */
export default async function Headline({ jobId }: { jobId: string }) {
  const h = await headlineCounts(jobId);
  return (
    <>
      <div className="stats">
        <div className="stat"><div className="n">{h.applied}</div><div className="l">Applied</div></div>
        <div className="stat"><div className="n">{h.passed}</div><div className="l">Passed pre-screening</div></div>
        <div className="stat"><div className="n">{h.rejected}</div><div className="l">Rejected at pre-screening</div></div>
        <div className="stat"><div className="n">{h.inProgress}</div><div className="l">Being checked</div></div>
      </div>
      <div className="card">
        <h2>Why applications failed the automatic checks</h2>
        {h.reasons.length === 0 ? <p className="muted">None yet.</p> : (
          <table><tbody>{h.reasons.map((r) => <tr key={r.reason}><td>{r.reason}</td><td style={{ width: 80 }}>{r.count}</td></tr>)}</tbody></table>
        )}
        <p className="small muted">Candidate-level details are visible to Kat and the job&apos;s hiring manager only.</p>
      </div>
    </>
  );
}
