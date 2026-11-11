import { db } from "@/lib/db";
import { formatUkDateTime } from "@/lib/dates";
import { processDueEmails } from "@/lib/mail/queue";
import { revalidatePath } from "next/cache";
import { requireKat } from "@/lib/auth/current";

export const dynamic = "force-dynamic";

async function runWorkerNow() {
  "use server";
  await requireKat();
  await processDueEmails();
  revalidatePath("/admin/outbox");
}

// What the mock mail adapter has "sent". In the live build this is the careers mailbox.
export default async function Outbox() {
  await requireKat();
  const [mail, scheduled] = await Promise.all([
    db.mockMailbox.findMany({ orderBy: { sentAt: "desc" }, take: 50 }),
    db.emailLog.count({ where: { status: "scheduled" } }),
  ]);
  return (
    <div className="wrap">
      <div className="spread">
        <h1>Outbox (mock)</h1>
        <form action={runWorkerNow} className="row">
          <span className="small muted">{scheduled} scheduled</span>
          <button className="btn small secondary">Send anything due now</button>
        </form>
      </div>
      <p className="muted small">Emails the tool would have sent. Nothing here leaves this computer.</p>
      {mail.length === 0 && <div className="card muted">Nothing sent yet.</div>}
      {mail.map((m) => (
        <div className="card" key={m.id}>
          <div className="spread">
            <strong>{m.subject}</strong>
            <span className="small muted">{formatUkDateTime(m.sentAt)}</span>
          </div>
          <div className="small muted">From {m.fromAddress} to {m.toAddress}</div>
          <pre className="mail">{m.body}</pre>
        </div>
      ))}
    </div>
  );
}
