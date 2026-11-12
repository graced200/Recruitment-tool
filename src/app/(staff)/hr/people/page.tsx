import { db } from "@/lib/db";
import { requireHrInformation } from "@/lib/auth/current";
import { formatUkDateTime } from "@/lib/dates";
import { ActionForm } from "../../ActionForm";
import { activeAction, canScreenAction, inviteAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function People() {
  const v = await requireHrInformation();
  const users = await db.user.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    include: { managedJobs: { select: { title: true } }, _count: { select: { assignments: true } } },
  });
  return (
    <>
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table>
          <thead><tr><th>Person</th><th>Roles</th><th>Can screen CVs</th><th>Assignments</th><th>Last sign-in</th>{v.isAdmin && <th></th>}</tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} style={u.active ? undefined : { opacity: 0.55 }}>
                <td><strong>{u.name}</strong><div className="small muted">{u.email}</div></td>
                <td className="small">
                  {u.isAdmin && <div>HR admin</div>}
                  {u.managedJobs.map((j) => <div key={j.title}>Hiring manager: {j.title}</div>)}
                </td>
                <td>
                  <ActionForm action={canScreenAction.bind(null, u.id, !u.canScreen)} submit={u.canScreen ? "Yes ✓ (remove)" : "Allow"} secondary disabled={!u.active} />
                </td>
                <td>{u._count.assignments}</td>
                <td className="small">{u.lastSignInAt ? formatUkDateTime(u.lastSignInAt) : "Never"}</td>
                {v.isAdmin && (
                  <td>{u.id !== v.id && <ActionForm action={activeAction.bind(null, u.id, !u.active)} submit={u.active ? "Remove access" : "Restore access"} secondary />}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted">Hiring managers are chosen on each job&apos;s settings page. Sign-in is with STL Microsoft 365 accounts, so anyone who leaves STL loses access when their account is closed.</p>
      {v.isAdmin && (
        <div className="card">
          <h2>Invite someone</h2>
          <ActionForm action={inviteAction} submit="Invite">
            <div className="grid2">
              <div className="field"><label htmlFor="name">Name</label><input id="name" name="name" type="text" /></div>
              <div className="field"><label htmlFor="email">STL email address</label><input id="email" name="email" type="email" /></div>
            </div>
          </ActionForm>
        </div>
      )}
    </>
  );
}
