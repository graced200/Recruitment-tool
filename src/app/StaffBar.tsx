import Link from "next/link";
import { canUseAdminArea, type Viewer } from "@/lib/access";
import { mockSignInAllowed } from "@/lib/auth/session";
import { signOut } from "./signin/actions";

/** Top bar for signed-in staff. Links depend on what the person can do. */
export default function StaffBar({ viewer }: { viewer: Viewer }) {
  const admin = canUseAdminArea(viewer);
  return (
    <>
      <header className="topbar">
        <Link className="brand" href={admin ? "/admin" : "/screen"}>STL <span>Recruitment</span></Link>
        <nav>
          {admin && <Link href="/admin">Candidates</Link>}
          <Link href="/screen">My screening</Link>
          {admin && <Link href="/admin/roles">Roles &amp; cycles</Link>}
          {viewer.isAdmin && <Link href="/admin/staff">Staff</Link>}
          {viewer.isAdmin && <Link href="/admin/outbox">Outbox (mock)</Link>}
        </nav>
        <form action={signOut} style={{ marginLeft: "auto" }} className="row">
          <span className="small" style={{ color: "#cfd3e0" }}>{viewer.name}</span>
          <button className="btn small secondary">Sign out</button>
        </form>
      </header>
      {mockSignInAllowed() && (
        <div className="devnote">Development build: made-up staff and candidates; emails go to the mock outbox, not real inboxes.</div>
      )}
    </>
  );
}
