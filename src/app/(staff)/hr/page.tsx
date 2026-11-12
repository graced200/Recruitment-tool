import Link from "next/link";
import { db } from "@/lib/db";
import { requireHrInformation } from "@/lib/auth/current";
import { canCreateJobs, isJobManager } from "@/lib/access";
import { formatUkDate } from "@/lib/dates";
import { ActionForm } from "../ActionForm";
import { JobStatusPill } from "../ui";
import { createJobAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function HrJobs() {
  const v = await requireHrInformation();
  const jobs = (await db.role.findMany({
    orderBy: { createdAt: "desc" },
    include: { cycles: { orderBy: { createdAt: "desc" }, take: 1 }, hiringManager: true, _count: { select: { candidates: true } } },
  })).filter((j) => isJobManager(v, j.id));
  const conflicts = await db.assignment.findMany({
    where: { conflictFlaggedAt: { not: null }, candidate: { roleId: { in: jobs.map((j) => j.id) }, outcome: "active" } },
    include: { user: true, candidate: true },
  });

  return (
    <>
      {conflicts.length > 0 && (
        <div className="notice" style={{ marginBottom: 16 }}>
          <strong>Conflicts of interest to reassign:</strong>
          {conflicts.map((a) => (
            <div key={a.id}>
              {a.user.name} on <Link href={`/jobs/${a.candidate.roleId}/${a.candidate.stage}?c=${a.candidateId}`}>{a.candidate.firstName} {a.candidate.lastName}</Link>
              {a.conflictNote ? `: ${a.conflictNote}` : ""}
            </div>
          ))}
        </div>
      )}
      <div className="card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Job</th><th>Status</th><th>Closing date</th><th>Latest graduation</th><th>Hiring manager</th><th>Applicants</th><th>Form</th></tr></thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id}>
                <td><Link href={`/hr/jobs/${j.id}`}>{j.title}</Link></td>
                <td><JobStatusPill status={j.status} /></td>
                <td>{formatUkDate(j.cycles[0].closeDate)}</td>
                <td>{j.cycles[0].latestGraduationDate ? formatUkDate(j.cycles[0].latestGraduationDate) : <span className="muted">No limit</span>}</td>
                <td>{j.hiringManager?.name ?? <span className="muted">None</span>}</td>
                <td>{j._count.candidates}</td>
                <td className="small"><Link href={`/apply/${j.slug}`}>/apply/{j.slug}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {canCreateJobs(v) && (
        <div className="card">
          <h2>New job</h2>
          <p className="small muted">Starts with the Graduate Consultant stages, questions, criteria and email templates, which you can change before applications open. Its application form is created at the same time.</p>
          <ActionForm action={createJobAction} submit="Create job">
            <div className="grid2">
              <div className="field"><label htmlFor="title">Job title</label><input id="title" name="title" type="text" /></div>
              <div className="field"><label htmlFor="slug">Form path</label><input id="slug" name="slug" type="text" placeholder="e.g. graduate-consultant-2027-autumn" /></div>
              <div className="field"><label htmlFor="location">Location</label><input id="location" name="location" type="text" /></div>
              <div className="field"><label htmlFor="salaryText">Salary text</label><input id="salaryText" name="salaryText" type="text" /></div>
              <div className="field"><label htmlFor="kickOffDate">Applications open</label><input id="kickOffDate" name="kickOffDate" type="date" /></div>
              <div className="field"><label htmlFor="closeDate">Closing date</label><input id="closeDate" name="closeDate" type="date" /></div>
              <div className="field"><label htmlFor="latestGraduationDate">Latest acceptable graduation date <span className="opt">(blank: no check)</span></label><input id="latestGraduationDate" name="latestGraduationDate" type="date" /></div>
            </div>
          </ActionForm>
        </div>
      )}
    </>
  );
}
