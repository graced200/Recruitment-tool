import { db } from "@/lib/db";
import { requireKat } from "@/lib/auth/current";
import { formatUkDateTime } from "@/lib/dates";
import { ActionForm } from "../../ActionForm";
import { runWorkerAction } from "../actions";

export const dynamic = "force-dynamic";

// What the mock mail adapter has "sent" (candidate and staff emails). Nothing leaves this computer.
export default async function Outbox() {
  await requireKat();
  const mail = await db.mockMailbox.findMany({ orderBy: { sentAt: "desc" }, take: 60 });
  return (
    <>
      <div className="spread">
        <p className="muted small">Emails the tool would have sent. Nothing here leaves this computer.</p>
        <ActionForm action={runWorkerAction} submit="Send anything due now" secondary />
      </div>
      {mail.length === 0 && <div className="card muted">Nothing sent yet.</div>}
      {mail.map((m) => (
        <div className="card" key={m.id}>
          <div className="spread"><strong>{m.subject}</strong><span className="small muted">{formatUkDateTime(m.sentAt)}</span></div>
          <div className="small muted">From {m.fromAddress} to {m.toAddress}</div>
          {m.attachmentsJson && <div className="small muted">Attached: {(JSON.parse(m.attachmentsJson) as string[]).join(", ")}</div>}
          <pre className="mail">{m.body}</pre>
        </div>
      ))}
    </>
  );
}
