import Link from "next/link";
import { requireCandidates } from "@/lib/auth/current";
import { listProfiles } from "@/lib/people";
import { formatUkDate } from "@/lib/dates";
import { OutcomePill } from "../ui";

export const dynamic = "force-dynamic";

// Candidates: one profile per person, across every job they've applied for. Admins only,
// because searching by name would get round blind scoring.
export default async function Candidates({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireCandidates();
  const q = ((await searchParams).q ?? "").trim();
  const people = await listProfiles(q);
  return (
    <div className="wrap">
      <h1>Candidates</h1>
      <p className="small muted">Everyone who has applied, with all their applications in one profile. Applications with the same email address are joined automatically.</p>
      <form className="row" style={{ marginBottom: 16 }} action="/candidates">
        <input name="q" type="search" defaultValue={q} placeholder="Search by name or email" style={{ flex: 1, maxWidth: 420 }} aria-label="Search by name or email" />
        <button className="btn">Search</button>
        {q && <Link className="small" href="/candidates">Clear</Link>}
      </form>
      {people.length === 0 ? (
        <div className="card"><p className="muted">{q ? `No candidates match “${q}”.` : "No candidates yet."}</p></div>
      ) : (
        <div className="card" style={{ padding: 0, overflowX: "auto" }}>
          <table>
            <thead><tr><th>Candidate</th><th>Applications</th><th>Latest application</th></tr></thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.personId}>
                  <td><Link href={`/candidates/${p.personId}`}><strong>{p.name}</strong></Link><div className="small muted">{p.email}</div></td>
                  <td className="small">
                    {p.applications.map((a) => (
                      <div key={a.id} className="row" style={{ gap: 6, marginBottom: 2 }}>{a.roleTitle} <OutcomePill outcome={a.outcome} /></div>
                    ))}
                  </td>
                  <td className="small">{formatUkDate(p.latestAt.toISOString().slice(0, 10))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted">{people.length} candidate{people.length === 1 ? "" : "s"}{q ? " found" : ""}.</p>
    </div>
  );
}
