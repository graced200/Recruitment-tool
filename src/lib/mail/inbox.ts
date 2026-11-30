// Emails in both directions, beyond the ones the tool sends itself.
// - Received at careers@: filed against the candidate whose application uses the sender's address.
//   In this mockup they arrive through the "Simulate a received email" form in HR information › Inbox;
//   once the careers@ mailbox is connected (Microsoft 365), the mailbox feeds the same function.
// - Logged by hand: an email to or from a candidate that went outside the tool (for example a Round 2
//   invite sent from Outlook), recorded on the candidate's record so the correspondence is complete.
// Received emails share the email log with sent ones, so retention, export and erasure cover them too.
import { db } from "../db";
import { audit } from "../audit";
import { emailKey } from "../people";
import { isJobManager, type Viewer } from "../access";
import { careersFromAddress } from "./adapter";

const actorOf = (v: Viewer) => `${v.name} <${v.email}>`;
const EMAIL_RE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;

/** "Amira Shah <amira@example.com>" or "amira@example.com" → "amira@example.com". */
export function bareAddress(from: string): string {
  const m = from.match(/<([^>]+)>/);
  return (m ? m[1] : from).trim();
}

/**
 * Which application a received email belongs to: a held application using the sender's address.
 * If the person has several, the one whose job title is in the subject, otherwise the newest.
 */
export async function matchSender(from: string, subject: string) {
  const key = emailKey(bareAddress(from));
  if (!key) return null;
  const apps = await db.candidate.findMany({
    where: { emailKey: key, anonymisedAt: null },
    orderBy: { submittedAt: "desc" },
    include: { role: { select: { title: true } } },
  });
  if (apps.length === 0) return null;
  const subj = subject.toLowerCase();
  return apps.find((a) => subj.includes(a.role.title.toLowerCase())) ?? apps[0];
}

type Received = { from: string; subject: string; body: string; receivedAt?: Date };

/** An email arriving at careers@. Unmatched ones wait in the Inbox for Kat to file or discard. */
export async function receiveEmail({ from, subject, body, receivedAt = new Date() }: Received) {
  const address = bareAddress(from);
  if (!EMAIL_RE.test(address)) throw new Error("Enter the sender's email address");
  if (!subject.trim() && !body.trim()) throw new Error("The email is empty");
  const match = await matchSender(address, subject);
  const e = await db.emailLog.create({
    data: {
      candidateId: match?.id ?? null,
      direction: "in",
      source: "mailbox",
      template: "received",
      fromAddress: address,
      toAddress: careersFromAddress(),
      subject: subject.trim() || "(no subject)",
      body,
      status: "received",
      sendAfter: receivedAt,
      sentAt: receivedAt,
    },
  });
  if (match) await audit("email_received", { candidateId: match.id, roleId: match.roleId, actor: "System (careers@ mailbox)", detail: `Filed: ${e.subject}` });
  return e;
}

/** Kat files an unmatched received email against an application (e.g. sent from a different address). */
export async function fileEmail(v: Viewer, emailId: string, candidateId: string) {
  if (!v.isAdmin) throw new Error("Only Kat can file received emails");
  const c = await db.candidate.findUnique({ where: { id: candidateId } });
  if (!c || c.anonymisedAt) throw new Error("Choose an application");
  const res = await db.emailLog.updateMany({ where: { id: emailId, direction: "in", candidateId: null }, data: { candidateId } });
  if (res.count === 0) throw new Error("This email has already been filed or removed");
  await audit("email_filed", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: "Received email filed by hand" });
}

/** Kat discards an unmatched received email that isn't from a candidate. */
export async function discardEmail(v: Viewer, emailId: string) {
  if (!v.isAdmin) throw new Error("Only Kat can discard received emails");
  const res = await db.emailLog.deleteMany({ where: { id: emailId, direction: "in", candidateId: null } });
  if (res.count === 0) throw new Error("This email has already been filed or removed");
}

type Logged = { direction: "in" | "out"; at: Date; subject: string; body: string; stlAddress?: string };

/** Kat or the hiring manager records an email that went outside the tool. */
export async function logEmail(v: Viewer, candidateId: string, { direction, at, subject, body, stlAddress }: Logged) {
  const c = await db.candidate.findUniqueOrThrow({ where: { id: candidateId } });
  if (!isJobManager(v, c.roleId)) throw new Error("Only Kat or the hiring manager can log emails");
  if (c.anonymisedAt) throw new Error("This candidate's data has been deleted");
  if (!subject.trim()) throw new Error("Give the email's subject");
  if (Number.isNaN(at.getTime())) throw new Error("Give the date and time");
  if (at.getTime() > Date.now() + 60_000) throw new Error("The date and time can't be in the future");
  const stl = (stlAddress ?? "").trim() || careersFromAddress();
  if (!EMAIL_RE.test(stl)) throw new Error("Check the STL email address");
  const e = await db.emailLog.create({
    data: {
      candidateId,
      direction,
      source: "logged",
      loggedBy: actorOf(v),
      template: "logged",
      fromAddress: direction === "out" ? stl : c.email,
      toAddress: direction === "out" ? c.email : stl,
      subject: subject.trim(),
      body,
      status: direction === "out" ? "sent" : "received",
      sendAfter: at,
      sentAt: at,
    },
  });
  await audit("email_logged", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: `${direction === "out" ? "Sent" : "Received"}: ${e.subject}` });
  return e;
}

/** How an email is labelled in correspondence lists. */
export function emailKind(e: { direction: string; source: string }): string {
  if (e.direction === "in") return e.source === "logged" ? "From candidate (logged)" : "From candidate";
  return e.source === "logged" ? "Sent outside the tool (logged)" : "";
}
