import { db } from "@/lib/db";
import { requireKat } from "@/lib/auth/current";
import { formatUkDateTime } from "@/lib/dates";
import { ActionForm } from "../ActionForm";
import { inviteAction, toggleActiveAction, toggleAdminAction, toggleOwnerAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function Staff() {
  const me = await requireKat();
  const [users, roles] = await Promise.all([
    db.user.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { ownedRoles: true, _count: { select: { assignments: true } } } }),
    db.role.findMany({ orderBy: { createdAt: "desc" } }),
  ]);

  return (
    <div className="wrap">
      <h1>Staff</h1>
      <p className="muted">Only people invited here can sign in, and they see only the candidates they&apos;re assigned to.</p>

      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>Person</th><th>Admin</th>
              {roles.map((r) => <th key={r.id}>Owns {r.title}</th>)}
              <th>Assignments</th><th>Last sign-in</th><th></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} style={u.active ? undefined : { opacity: 0.55 }}>
                <td><strong>{u.name}</strong><div className="small muted">{u.email}</div></td>
                <td>
                  <form action={toggleAdminAction.bind(null, u.id, !u.isAdmin)}>
                    <button className="btn small secondary" disabled={!u.active}>{u.isAdmin ? "Admin ✓" : "Make admin"}</button>
                  </form>
                </td>
                {roles.map((r) => {
                  const owns = u.ownedRoles.some((o) => o.roleId === r.id);
                  return (
                    <td key={r.id}>
                      <form action={toggleOwnerAction.bind(null, r.id, u.id, !owns)}>
                        <button className="btn small secondary" disabled={!u.active}>{owns ? "Owner ✓" : "Make owner"}</button>
                      </form>
                    </td>
                  );
                })}
                <td>{u._count.assignments}</td>
                <td className="small">{u.lastSignInAt ? formatUkDateTime(u.lastSignInAt) : "Never"}</td>
                <td>
                  {u.id !== me.id && (
                    <form action={toggleActiveAction.bind(null, u.id, !u.active)}>
                      <button className="btn small secondary">{u.active ? "Remove access" : "Restore access"}</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Invite someone</h2>
        <ActionForm action={inviteAction} submit="Invite">
          <div className="grid2">
            <div className="field"><label htmlFor="name">Name</label><input id="name" name="name" type="text" /></div>
            <div className="field"><label htmlFor="email">STL email address</label><input id="email" name="email" type="email" /></div>
          </div>
        </ActionForm>
      </div>
    </div>
  );
}
