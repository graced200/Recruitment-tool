import Link from "next/link";
import { db } from "@/lib/db";
import { requireKat } from "@/lib/auth/current";
import { formatUkDateTime } from "@/lib/dates";

export const dynamic = "force-dynamic";

// Kat only: who viewed, scored, reassigned, released scores, changed a status or setting, or exported data, and when.
export default async function Audit({ searchParams }: { searchParams: Promise<{ q?: string; candidate?: string }> }) {
  await requireKat();
  const { q, candidate } = await searchParams;
  const rows = await db.auditLog.findMany({
    where: {
      ...(candidate ? { candidateId: candidate } : {}),
      ...(q ? { OR: [{ action: { contains: q } }, { actor: { contains: q } }, { detail: { contains: q } }] } : {}),
    },
    include: { candidate: { select: { firstName: true, lastName: true, anonymisedAt: true } } },
    orderBy: { at: "desc" },
    take: 300,
  });
  return (
    <>
      <form className="row" style={{ marginBottom: 12 }}>
        <input name="q" type="text" defaultValue={q ?? ""} placeholder="Search by person, action or detail" style={{ maxWidth: 360 }} />
        <button className="btn small secondary">Search</button>
        {(q || candidate) && <Link className="small" href="/hr/audit">Clear</Link>}
      </form>
      <div className="card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>When</th><th>Who</th><th>What</th><th>Candidate</th><th>Detail</th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="small" style={{ whiteSpace: "nowrap" }}>{formatUkDateTime(a.at)}</td>
                <td className="small">{a.actor}</td>
                <td className="small">{a.action}</td>
                <td className="small">{a.candidate ? <Link href={`/hr/candidates/${a.candidateId}`}>{a.candidate.firstName} {a.candidate.lastName}</Link> : ""}</td>
                <td className="small">{a.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted">Showing the latest 300 entries.</p>
    </>
  );
}
