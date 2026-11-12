// Emails to STL staff (reminders, conflict alerts, assignment notices). Sent from the careers
// address like everything else; not logged against a candidate.
import { careersFromAddress, getMailAdapter, isAllowedRecipient } from "./adapter";
import { db } from "../db";

export async function sendStaffEmail(to: string, subject: string, body: string): Promise<boolean> {
  const adapter = getMailAdapter();
  if (!isAllowedRecipient(to, adapter)) return false;
  await adapter.send({ from: careersFromAddress(), to, subject, body });
  return true;
}

/** Alert every active admin (Kat), e.g. when a conflict of interest is flagged. */
export async function alertAdmins(subject: string, body: string) {
  const admins = await db.user.findMany({ where: { isAdmin: true, active: true } });
  for (const a of admins) await sendStaffEmail(a.email, subject, body);
}
