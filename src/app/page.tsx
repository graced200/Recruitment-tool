import Link from "next/link";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

// Placeholder landing page for the careers subdomain. The public careers page stays on
// WordPress; its "Apply now" buttons link straight to /apply/<role>.
export default async function Home() {
  const roles = await db.role.findMany({ where: { status: "Open" }, orderBy: { createdAt: "desc" } });
  return (
    <>
      <div className="hero">
        <div className="wrap narrow" style={{ padding: 0 }}>
          <div className="accent" />
          <h1>Careers at STL Partners</h1>
          <p className="meta">Open roles</p>
        </div>
      </div>
      <div className="wrap narrow">
        {roles.map((r) => (
          <div className="card spread" key={r.id}>
            <div>
              <h2 style={{ margin: 0 }}>{r.title}</h2>
              <div className="muted small">{r.location} · {r.salaryText}</div>
            </div>
            <Link className="btn" href={`/apply/${r.slug}`}>Apply now</Link>
          </div>
        ))}
        <p className="small muted">Staff: <Link href="/jobs">recruitment tool</Link></p>
      </div>
    </>
  );
}
