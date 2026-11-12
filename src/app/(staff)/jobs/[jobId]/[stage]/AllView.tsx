import Link from "next/link";
import { db } from "@/lib/db";
import { canSeeCandidateRows, type Viewer } from "@/lib/access";
import { formatUkDateTime } from "@/lib/dates";
import { candidateLabel, stageByKey, type Stage } from "@/lib/stages";
import { OutcomePill, PrescreenPill } from "../../../ui";
import Headline from "./Headline";

export default async function AllView({ v, job, stages }: { v: Viewer; job: { id: string }; stages: Stage[] }) {
  if (!canSeeCandidateRows(v, job.id, "all")) return <Headline jobId={job.id} />;
  const cands = await db.candidate.findMany({ where: { roleId: job.id }, orderBy: { number: "asc" } });
  return (
    <div className="card" style={{ padding: 0 }}>
      <table>
        <thead><tr><th>#</th><th>Candidate</th><th>Applied</th><th>Stage</th><th>Pre-screening</th><th>Status</th><th>Reason</th></tr></thead>
        <tbody>
          {cands.map((c) => (
            <tr key={c.id}>
              <td className="small muted">{candidateLabel(c.number).replace("Candidate ", "")}</td>
              <td>{c.anonymisedAt ? <span className="muted">Deleted</span> : <Link href={`/hr/candidates/${c.id}`}>{c.firstName} {c.lastName}</Link>}</td>
              <td className="small">{formatUkDateTime(c.submittedAt)}</td>
              <td className="small">{stageByKey(stages, c.stage)?.name}</td>
              <td><PrescreenPill state={c.prescreenState} /></td>
              <td><OutcomePill outcome={c.outcome} /></td>
              <td className="small">{c.outcomeReason ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {cands.length === 0 && <p className="muted" style={{ padding: 16 }}>No applications yet.</p>}
    </div>
  );
}
