// The email log is also the queue. Every email is written as "scheduled" with a
// send-after time; the worker sends anything due. Immediate emails are dispatched
// straight away as well, so they don't wait for the worker's next tick.
import { db } from "../db";
import { audit } from "../audit";
import { careersFromAddress, getMailAdapter, isAllowedRecipient } from "./adapter";
import { parseTemplates, renderTemplate, type TemplateKey } from "./templates";
import { loadForSending } from "./attachments";

type ScheduleOpts = {
  candidateId: string;
  template: TemplateKey;
  sendAfter: Date;
  extraVars?: Record<string, string>;
  /** Wording changed for this one email; the template itself is unchanged. Placeholders are still filled. */
  wording?: { subject: string; body: string };
};

export async function scheduleEmail({ candidateId, template, sendAfter, extraVars = {}, wording }: ScheduleOpts) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, include: { role: true } });
  const t = parseTemplates(c.role.templatesJson)[template];
  if (!t) throw new Error(`No "${template}" email template for this role`);
  const { subject, body, missing } = renderTemplate(wording ?? t, {
    firstName: c.firstName,
    lastName: c.lastName,
    fullName: `${c.firstName} ${c.lastName}`,
    roleTitle: c.role.title,
    ...extraVars,
  });
  if (missing.length > 0) {
    throw new Error(`"${t.name}" can't be sent yet: nothing to fill ${missing.map((m) => `{{${m}}}`).join(", ")}`);
  }
  const files = await db.templateAttachment.findMany({ where: { roleId: c.roleId, templateKey: template }, orderBy: { createdAt: "asc" } });
  return db.emailLog.create({
    data: {
      attachmentsJson: files.length ? JSON.stringify(files.map((f) => ({ id: f.id, fileName: f.fileName }))) : null,
      candidateId,
      template,
      toAddress: c.email,
      fromAddress: careersFromAddress(),
      subject,
      body,
      status: "scheduled",
      sendAfter,
    },
  });
}

async function dispatch(id: string) {
  const adapter = getMailAdapter();
  // Claim the row so two workers never send the same email twice.
  const claimed = await db.emailLog.updateMany({ where: { id, status: "scheduled" }, data: { status: "sending" } });
  if (claimed.count === 0) return;
  const e = await db.emailLog.findUniqueOrThrow({ where: { id } });
  if (!isAllowedRecipient(e.toAddress, adapter)) {
    await db.emailLog.update({ where: { id }, data: { status: "blocked", error: "Recipient not on the test allow-list" } });
    return;
  }
  try {
    const attachments = await loadForSending(e.attachmentsJson);
    await adapter.send({ from: e.fromAddress, to: e.toAddress, subject: e.subject, body: e.body, attachments });
    await db.emailLog.update({ where: { id }, data: { status: "sent", sentAt: new Date() } });
  } catch (err) {
    await db.emailLog.update({ where: { id }, data: { status: "failed", error: String(err) } });
  }
}

export async function sendNow(opts: Omit<ScheduleOpts, "sendAfter">) {
  const e = await scheduleEmail({ ...opts, sendAfter: new Date() });
  await dispatch(e.id);
  return db.emailLog.findUniqueOrThrow({ where: { id: e.id } });
}

/** Send every scheduled email whose time has come. Called by the worker. */
export async function processDueEmails(now = new Date()): Promise<number> {
  const due = await db.emailLog.findMany({
    where: { status: "scheduled", sendAfter: { lte: now } },
    orderBy: { sendAfter: "asc" },
    select: { id: true },
  });
  for (const { id } of due) await dispatch(id);
  return due.length;
}

/** Kat cancels a scheduled email before it sends. */
export async function cancelEmail(emailId: string, actor: string) {
  const res = await db.emailLog.updateMany({
    where: { id: emailId, status: "scheduled" },
    data: { status: "cancelled", cancelledAt: new Date(), cancelledBy: actor },
  });
  if (res.count === 0) throw new Error("This email has already been sent or cancelled");
  const e = await db.emailLog.findUniqueOrThrow({ where: { id: emailId } });
  await audit("cancel_email", { candidateId: e.candidateId ?? undefined, detail: `Cancelled ${e.template} email`, actor });
  return e;
}

/** Cancel any pending emails of a template, e.g. when Kat overturns a rejection. */
export async function cancelPending(candidateId: string, template: TemplateKey, actor: string) {
  const pending = await db.emailLog.findMany({ where: { candidateId, template, status: "scheduled" } });
  for (const e of pending) await cancelEmail(e.id, actor);
  return pending.length;
}
