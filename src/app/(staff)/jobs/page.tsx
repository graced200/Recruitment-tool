import Link from "next/link";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/auth/current";
import { formatUkDate } from "@/lib/dates";
import { parseStages } from "@/lib/stages";
import { JobStatusPill } from "../ui";

export const dynamic = "force-dynamic";

// Every user sees every Open, Interviewing or Closed job. Archived jobs are hidden.
export default async function Jobs() {
  const v = await requireViewer();
  const jobs = await db.role.findMany({
    where: { status: { in: ["Open", "Interviewing", "Closed"] } },
    include: { cycles: { orderBy: { createdAt: "desc" }, take: 1 }, hiringManager: true, _count: { select: { candidates: true } } },
    orderBy: { createdAt: "desc" },
  });
  return (
    <div className="wrap">
      <h1>Jobs</h1>
      {jobs.length === 0 && <div className="card muted">No live jobs.</div>}
      <div className="tiles">
        {jobs.map((j) => {
          const first = parseStages(j.stagesJson)[0];
          const mine = v.isAdmin || j.hiringManagerId === v.id;
          return (
            <Link key={j.id} className="tile" href={`/jobs/${j.id}/${first.key}`}>
              <div className="spread">
                <h2 style={{ margin: 0 }}>{j.title}</h2>
                <JobStatusPill status={j.status} />
              </div>
              <p className="small muted" style={{ margin: "6px 0" }}>{j.location}</p>
              <div className="small">Closing date: <strong>{formatUkDate(j.cycles[0].closeDate)}</strong></div>
              <div className="small muted">{j._count.candidates} applicant{j._count.candidates === 1 ? "" : "s"}{j.hiringManager ? ` · Hiring manager: ${j.hiringManager.name}` : ""}</div>
              {mine && !v.isAdmin && <div className="small" style={{ marginTop: 6 }}><span className="pill neutral">You manage this job</span></div>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
