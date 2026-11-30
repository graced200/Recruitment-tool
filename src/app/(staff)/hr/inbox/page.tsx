import Link from "next/link";
import { db } from "@/lib/db";
import { requireKat } from "@/lib/auth/current";
import { formatUkDateTime } from "@/lib/dates";
import { ActionForm } from "../../ActionForm";
import { discardEmailAction, fileEmailAction, receiveEmailAction } from "../actions";

export const dynamic = "force-dynamic";

// Emails received at careers@. Ones from an address on an application are filed with that candidate
// automatically; the rest wait here for Kat to file or discard.
export default async function Inbox() {
  await requireKat();
  const [unfiled, filed, apps] = await Promise.all([
    db.emailLog.findMany({ where: { direction: "in", candidateId: null }, orderBy: { sentAt: "desc" } }),
    db.emailLog.findMany({
      where: { direction: "in", source: "mailbox", candidateId: { not: null } },
      orderBy: { sentAt: "desc" },
      take: 30,
      include: { candidate: { select: { id: true, firstName: true, lastName: true, role: { select: { title: true } } } } },
    }),
    db.candidate.findMany({
      where: { anonymisedAt: null },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      select: { id: true, firstName: true, lastName: true, email: true, role: { select: { title: true } } },
    }),
  ]);

  return (
    <>
      <p className="muted small">
        Emails received at careers@. If the sender&apos;s address is on an application, the email is filed with that candidate
        automatically and shows in their correspondence. In this mockup nothing arrives from outside: use the form at the
        bottom to simulate a received email.
      </p>

      <h2>Waiting to be filed</h2>
      {unfiled.length === 0 && <div className="card muted">Nothing waiting.</div>}
      {unfiled.map((m) => (
        <div className="card" key={m.id}>
          <div className="spread"><strong>{m.subject}</strong><span className="small muted">{m.sentAt && formatUkDateTime(m.sentAt)}</span></div>
          <div className="small muted">From {m.fromAddress}: no application uses this address</div>
          <pre className="mail">{m.body}</pre>
          <div className="row" style={{ alignItems: "flex-end", gap: 16 }}>
            <ActionForm action={fileEmailAction.bind(null, m.id)} submit="File with this application" secondary>
              <div className="field" style={{ maxWidth: 480 }}>
                <label>Application</label>
                <select name="candidateId" defaultValue="">
                  <option value="">Choose…</option>
                  {apps.map((a) => <option key={a.id} value={a.id}>{a.firstName} {a.lastName} · {a.role.title} · {a.email}</option>)}
                </select>
              </div>
            </ActionForm>
            <ActionForm action={discardEmailAction.bind(null, m.id)} submit="Discard" secondary confirm="Delete this email? It isn't from a candidate." />
          </div>
        </div>
      ))}
      <p className="small muted">Emails nobody files are deleted automatically 6 months after they arrive.</p>

      <h2>Recently filed</h2>
      {filed.length === 0 ? <div className="card muted">None yet.</div> : (
        <div className="card" style={{ padding: 0, overflowX: "auto" }}>
          <table>
            <thead><tr><th>Received</th><th>From</th><th>Subject</th><th>Filed with</th></tr></thead>
            <tbody>
              {filed.map((m) => (
                <tr key={m.id}>
                  <td className="small">{m.sentAt && formatUkDateTime(m.sentAt)}</td>
                  <td className="small">{m.fromAddress}</td>
                  <td>{m.subject}</td>
                  <td className="small">{m.candidate && <Link href={`/hr/candidates/${m.candidate.id}`}>{m.candidate.firstName} {m.candidate.lastName}</Link>} · {m.candidate?.role.title}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <h2>Simulate a received email (mockup only)</h2>
        <p className="small muted">Stands in for the careers@ mailbox until it&apos;s connected to Microsoft 365.</p>
        <ActionForm action={receiveEmailAction} submit="Receive email">
          <div className="field" style={{ maxWidth: 480 }}><label>From</label><input name="from" type="text" placeholder="amira.shah@example.com" /></div>
          <div className="field" style={{ maxWidth: 480 }}><label>Subject</label><input name="subject" type="text" placeholder="Re: Your application" /></div>
          <div className="field"><label>Message</label><textarea name="body" rows={5} /></div>
        </ActionForm>
      </div>
    </>
  );
}
