import Link from "next/link";
import { requireViewer } from "@/lib/auth/current";
import { canSeeCandidates, canSeeHrInformation, canSeeReports } from "@/lib/access";
import { mockSignInAllowed } from "@/lib/auth/session";
import { signOut } from "../signin/actions";
import NavLinks from "./NavLinks";

// One shell for every signed-in user. Permissions only hide tabs a person has no use for;
// the layout, navigation and views are the same for everyone.
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const v = await requireViewer();
  const tabs = [
    { href: "/jobs", label: "Jobs" },
    ...(canSeeCandidates(v) ? [{ href: "/candidates", label: "Candidates" }] : []),
    { href: "/calendar", label: "Calendar" },
    { href: "/settings", label: "Settings" },
    ...(canSeeReports(v) ? [{ href: "/reports", label: "Reports" }] : []),
    ...(canSeeHrInformation(v) ? [{ href: "/hr", label: "HR information" }] : []),
  ];
  return (
    <>
      <header className="topbar">
        <Link className="brand" href="/jobs">STL <span>Recruitment</span></Link>
        <NavLinks tabs={tabs} />
        <form action={signOut} style={{ marginLeft: "auto" }} className="row">
          <span className="small" style={{ color: "#cfd3e0" }}>{v.name}</span>
          <button className="btn small secondary">Sign out</button>
        </form>
      </header>
      {mockSignInAllowed() && (
        <div className="devnote">Development build: made-up staff and candidates. Emails go to the mock outbox, not real inboxes.</div>
      )}
      {children}
    </>
  );
}
