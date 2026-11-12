import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/auth/current";
import { isJobManager } from "@/lib/access";
import { formatUkDate } from "@/lib/dates";
import { parseStages } from "@/lib/stages";
import { JobStatusPill } from "../../ui";
import StageTabs from "./StageTabs";

export default async function JobLayout({ children, params }: { children: React.ReactNode; params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const v = await requireViewer();
  const job = await db.role.findUnique({ where: { id: jobId }, include: { cycles: { orderBy: { createdAt: "desc" }, take: 1 }, hiringManager: true } });
  if (!job) notFound();
  if (job.status === "Archived" && !isJobManager(v, jobId)) notFound();
  const stages = parseStages(job.stagesJson);
  const counts = await db.candidate.groupBy({ by: ["stage"], where: { roleId: jobId, outcome: { in: ["active", "on_hold"] }, anonymisedAt: null }, _count: true });
  const total = await db.candidate.count({ where: { roleId: jobId } });
  const tabCounts = Object.fromEntries(stages.map((s) => [s.key, s.kind === "all" ? total : counts.find((c) => c.stage === s.key)?._count ?? 0]));

  return (
    <div className="wrap" style={{ maxWidth: 1240 }}>
      <p className="small"><Link href="/jobs">← Jobs</Link></p>
      <div className="spread">
        <div>
          <h1>{job.title}</h1>
          <div className="muted small">
            {job.location} · Closing date {formatUkDate(job.cycles[0].closeDate)}
            {job.hiringManager && ` · Hiring manager: ${job.hiringManager.name}`}
          </div>
        </div>
        <div className="row">
          <JobStatusPill status={job.status} />
          {isJobManager(v, jobId) && <Link className="btn small secondary" href={`/hr/jobs/${jobId}`}>Job settings</Link>}
        </div>
      </div>
      <StageTabs jobId={jobId} stages={stages.map((s) => ({ key: s.key, name: s.name, count: tabCounts[s.key] }))} />
      {children}
    </div>
  );
}
