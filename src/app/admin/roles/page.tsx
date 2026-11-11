import Link from "next/link";
import { db } from "@/lib/db";
import { formatUkDate } from "@/lib/dates";
import { ActionForm } from "./Forms";
import { createRoleAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function Roles() {
  const roles = await db.role.findMany({
    orderBy: { createdAt: "desc" },
    include: { cycles: { orderBy: { createdAt: "desc" }, take: 1 }, _count: { select: { candidates: true } } },
  });
  return (
    <div className="wrap">
      <h1>Roles &amp; cycles</h1>
      <div className="card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Role</th><th>Form</th><th>Kick-off</th><th>Closes</th><th>Candidates</th></tr></thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id}>
                <td><Link href={`/admin/roles/${r.id}`}>{r.title}</Link></td>
                <td className="small"><Link href={`/apply/${r.slug}`}>/apply/{r.slug}</Link></td>
                <td>{r.cycles[0] && formatUkDate(r.cycles[0].kickOffDate)}</td>
                <td>{r.cycles[0] && formatUkDate(r.cycles[0].closeDate)}</td>
                <td>{r._count.candidates}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>New role</h2>
        <p className="small muted">Starts with the default criteria, questions, email templates and cycle settings, which you can then edit.</p>
        <ActionForm action={createRoleAction} submit="Create role">
          <div className="grid2">
            <div className="field"><label htmlFor="title">Role title</label><input id="title" name="title" type="text" required /></div>
            <div className="field"><label htmlFor="slug">Form path</label><input id="slug" name="slug" type="text" placeholder="e.g. consultant-2027" required /></div>
            <div className="field"><label htmlFor="location">Location</label><input id="location" name="location" type="text" required /></div>
            <div className="field"><label htmlFor="salaryText">Salary text</label><input id="salaryText" name="salaryText" type="text" required /></div>
            <div className="field"><label htmlFor="roleOwner">Role owner (backup)</label><input id="roleOwner" name="roleOwner" type="text" required /></div>
            <div />
            <div className="field"><label htmlFor="kickOffDate">Kick-off date</label><input id="kickOffDate" name="kickOffDate" type="date" required /></div>
            <div className="field"><label htmlFor="closeDate">Application close date</label><input id="closeDate" name="closeDate" type="date" required /></div>
          </div>
        </ActionForm>
      </div>
    </div>
  );
}
