import { requireHrInformation } from "@/lib/auth/current";
import { canSeeAuditLog } from "@/lib/access";
import SubNav from "./SubNav";

// HR information: the admin area. Kat sees everything; a hiring manager sees it scoped to their
// own jobs, without equal opportunities data or the audit log.
export default async function HrLayout({ children }: { children: React.ReactNode }) {
  const v = await requireHrInformation();
  const links = [
    { href: "/hr", label: "Jobs" },
    { href: "/hr/people", label: "People" },
    { href: "/hr/content", label: "Privacy notice" },
    ...(canSeeAuditLog(v) ? [{ href: "/hr/audit", label: "Audit log" }, { href: "/hr/inbox", label: "Inbox" }, { href: "/hr/outbox", label: "Outbox (mock)" }] : []),
  ];
  return (
    <div className="wrap">
      <h1>HR information</h1>
      {!v.isAdmin && <p className="small muted">You&apos;re seeing the jobs you&apos;re hiring manager for.</p>}
      <SubNav links={links} />
      {children}
    </div>
  );
}
