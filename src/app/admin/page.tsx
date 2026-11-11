import Link from "next/link";
import { db } from "@/lib/db";
import { formatUkDateTime } from "@/lib/dates";
import type { Outcome } from "@/lib/prescreen";
import { ResultPill, StatusPill } from "./ui";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "review", label: "Held for review", where: { status: "Held for review" } },
  { key: "passed", label: "Pre-screen passed", where: { status: "Pre-screen passed" } },
  { key: "rejected", label: "Rejected at pre-screen", where: { status: "Rejected", rejectedStage: "Pre-screen" } },
  { key: "all", label: "All", where: {} },
] as const;

export default async function Queue({ searchParams }: { searchParams: Promise<{ tab?: string; role?: string }> }) {
  const { tab = "review", role: roleId } = await searchParams;
  const roles = await db.role.findMany({ orderBy: { createdAt: "desc" } });
  const current = TABS.find((t) => t.key === tab) ?? TABS[0];
  const roleFilter = roleId ? { roleId } : {};

  const [candidates, counts] = await Promise.all([
    db.candidate.findMany({
      where: { ...current.where, ...roleFilter },
      orderBy: { submittedAt: "asc" },
      include: { role: true, emails: { where: { status: "scheduled" } } },
    }),
    Promise.all(TABS.map((t) => db.candidate.count({ where: { ...t.where, ...roleFilter } }))),
  ]);

  const q = (t: string) => `/admin?tab=${t}${roleId ? `&role=${roleId}` : ""}`;

  return (
    <div className="wrap">
      <div className="spread">
        <h1>Candidates</h1>
        {roles.length > 1 && (
          <form className="row">
            <input type="hidden" name="tab" value={tab} />
            <select name="role" defaultValue={roleId ?? ""}>
              <option value="">All roles</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
            </select>
            <button className="btn small secondary">Filter</button>
          </form>
        )}
      </div>
      <nav className="tabs">
        {TABS.map((t, i) => (
          <Link key={t.key} href={q(t.key)} className={t.key === current.key ? "on" : ""}>
            {t.label} ({counts[i]})
          </Link>
        ))}
      </nav>
      <div className="card" style={{ padding: 0 }}>
        {candidates.length === 0 ? (
          <p className="muted" style={{ padding: 20, margin: 0 }}>No candidates here.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Candidate</th><th>Role</th><th>Applied</th><th>Status</th><th>Pre-screen</th><th>Flags</th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((c) => {
                const checks = JSON.parse(c.prescreenChecks) as { label: string; result: string }[];
                const flagged = checks.filter((x) => x.result === "reject" || x.result === "review").map((x) => x.label);
                const effective = (c.overrideOutcome ?? c.prescreenOutcome) as Outcome;
                return (
                  <tr key={c.id}>
                    <td><Link href={`/admin/candidates/${c.id}`}>{c.firstName} {c.lastName}</Link></td>
                    <td>{c.role.title}</td>
                    <td className="small">{formatUkDateTime(c.submittedAt)}</td>
                    <td><StatusPill status={c.status} stage={c.rejectedStage} /></td>
                    <td>
                      <ResultPill result={effective} />
                      {c.overrideOutcome && <span className="small muted"> overridden</span>}
                    </td>
                    <td className="small">
                      {flagged.join(", ") || "—"}
                      {c.emails.length > 0 && <div className="muted">Rejection email pending</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
