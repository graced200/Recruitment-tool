import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { authMode, mockSignInAllowed } from "@/lib/auth/session";
import { getViewer } from "@/lib/auth/current";
import { mockSignIn } from "./actions";

export const dynamic = "force-dynamic";

export default async function SignIn() {
  if (await getViewer()) redirect("/jobs");

  if (!mockSignInAllowed()) {
    return (
      <div className="wrap narrow">
        <div className="card">
          <h1>Sign in</h1>
          <p>{authMode() === "entra"
            ? "Microsoft 365 sign-in will be connected once STL's Microsoft 365 admin approves the app registration."
            : "Development sign-in is switched off in the live environment."}</p>
        </div>
      </div>
    );
  }

  const users = await db.user.findMany({
    where: { active: true },
    orderBy: [{ isAdmin: "desc" }, { name: "asc" }],
    include: { managedJobs: { select: { title: true } }, assignments: { select: { stage: true } } },
  });
  const describe = (u: (typeof users)[number]) => {
    const parts: string[] = [];
    if (u.isAdmin) parts.push("HR admin");
    for (const j of u.managedJobs) parts.push(`Hiring manager: ${j.title}`);
    if (u.assignments.some((a) => a.stage === "cv_screening")) parts.push("Screener");
    if (u.assignments.some((a) => a.stage !== "cv_screening")) parts.push("Interviewer");
    return parts.join(" · ") || "No assignments";
  };
  return (
    <>
      <div className="hero">
        <div className="wrap narrow" style={{ padding: 0 }}>
          <div className="accent" />
          <h1>STL recruitment: sign in</h1>
          <p className="meta">Development sign-in with made-up staff. In the live tool, staff sign in with their STL Microsoft 365 account.</p>
        </div>
      </div>
      <div className="wrap narrow">
        <div className="card" style={{ padding: 0 }}>
          <table>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.name}</strong><div className="small muted">{u.email} · {describe(u)}</div></td>
                  <td style={{ width: 140, textAlign: "right" }}>
                    <form action={mockSignIn.bind(null, u.id)}><button className="btn small">Sign in as</button></form>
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
