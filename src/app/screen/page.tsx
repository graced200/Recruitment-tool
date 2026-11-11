import Link from "next/link";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/auth/current";
import { candidateRef } from "@/lib/screening";
import { formatUkDateTime } from "@/lib/dates";

export const dynamic = "force-dynamic";

// A screener's list: only candidates assigned to them and released by Kat. No names.
export default async function MyScreening() {
  const v = await requireViewer();
  const assignments = await db.assignment.findMany({
    where: { userId: v.id, stage: "cv_screening", candidate: { redactionReleasedAt: { not: null } } },
    include: { candidate: { include: { role: true, scores: { where: { userId: v.id, stage: "cv_screening" } } } } },
    orderBy: { createdAt: "asc" },
  });
  const todo = assignments.filter((a) => !a.candidate.scores[0]?.submittedAt);
  const done = assignments.filter((a) => a.candidate.scores[0]?.submittedAt);

  const Table = ({ rows, empty }: { rows: typeof assignments; empty: string }) =>
    rows.length === 0 ? <p className="muted" style={{ padding: 20, margin: 0 }}>{empty}</p> : (
      <table>
        <thead><tr><th>Candidate</th><th>Role</th><th>Released</th><th>Score</th></tr></thead>
        <tbody>
          {rows.map((a) => {
            const s = a.candidate.scores[0];
            return (
              <tr key={a.id}>
                <td><Link href={`/screen/${a.candidateId}`}>{candidateRef(a.candidateId)}</Link></td>
                <td>{a.candidate.role.title}</td>
                <td className="small">{formatUkDateTime(a.candidate.redactionReleasedAt!)}</td>
                <td className="small">{s?.submittedAt ? `${s.total} / ${s.maxTotal}, ${s.decision}` : s ? "Draft saved" : "Not started"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );

  return (
    <div className="wrap">
      <h1>My CV screening</h1>
      <p className="muted small">Candidates are shown by reference only. Their CVs are redacted.</p>
      <h2 style={{ marginTop: 20 }}>To score ({todo.length})</h2>
      <div className="card" style={{ padding: 0 }}><Table rows={todo} empty="Nothing to score right now." /></div>
      <h2>Submitted ({done.length})</h2>
      <div className="card" style={{ padding: 0 }}><Table rows={done} empty="None yet." /></div>
    </div>
  );
}
