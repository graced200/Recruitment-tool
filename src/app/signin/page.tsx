import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { authMode, mockSignInAllowed } from "@/lib/auth/session";
import { getViewer } from "@/lib/auth/current";
import { canUseAdminArea } from "@/lib/access";
import { mockSignIn } from "./actions";

export const dynamic = "force-dynamic";

export default async function SignIn() {
  const v = await getViewer();
  if (v) redirect(canUseAdminArea(v) ? "/admin" : "/screen");

  if (!mockSignInAllowed()) {
    return (
      <div className="wrap narrow">
        <div className="card">
          <h1>Sign in</h1>
          {authMode() === "entra" ? (
            <p>Microsoft 365 sign-in will be connected once STL&apos;s Microsoft 365 admin approves the app registration (phase 5).</p>
          ) : (
            <p>Development sign-in is switched off in the live environment.</p>
          )}
        </div>
      </div>
    );
  }

  const users = await db.user.findMany({ where: { active: true }, orderBy: [{ isAdmin: "desc" }, { name: "asc" }], include: { ownedRoles: true } });
  return (
    <>
      <div className="hero">
        <div className="wrap narrow" style={{ padding: 0 }}>
          <div className="accent" />
          <h1>STL recruitment: sign in</h1>
          <p className="meta">Development sign-in. In the live tool, staff sign in with their STL Microsoft 365 account.</p>
        </div>
      </div>
      <div className="wrap narrow">
        <div className="card" style={{ padding: 0 }}>
          <table>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>{u.name}</strong>
                    <div className="small muted">
                      {u.email} · {u.isAdmin ? "Admin" : u.ownedRoles.length ? "Role owner" : "Staff"}
                    </div>
                  </td>
                  <td style={{ width: 140, textAlign: "right" }}>
                    <form action={mockSignIn.bind(null, u.id)}>
                      <button className="btn small">Sign in as</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
