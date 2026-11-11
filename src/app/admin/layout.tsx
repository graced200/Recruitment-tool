import Link from "next/link";
import { requireAdmin } from "@/lib/adminGuard";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  requireAdmin();
  return (
    <>
      <header className="topbar">
        <Link className="brand" href="/admin">STL <span>Recruitment</span></Link>
        <nav>
          <Link href="/admin">Candidates</Link>
          <Link href="/admin/roles">Roles &amp; cycles</Link>
          <Link href="/admin/outbox">Outbox (mock)</Link>
        </nav>
      </header>
      <div className="devnote">
        Development build: no sign-in yet (phase 2). Emails go to the mock outbox, not to real inboxes.
      </div>
      {children}
    </>
  );
}
