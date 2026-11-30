// One mail adapter interface. The mock writes to the in-app outbox; the Microsoft Graph
// adapter (phase 5) sends as the careers mailbox only.
import { db } from "../db";

export type OutgoingAttachment = { fileName: string; mimeType: string; data: Buffer };
export type OutgoingEmail = { from: string; to: string; subject: string; body: string; attachments?: OutgoingAttachment[] };

export interface MailAdapter {
  readonly name: string;
  /** Whether messages actually leave STL (true for Graph). */
  readonly external: boolean;
  send(email: OutgoingEmail): Promise<void>;
}

export const mockMailAdapter: MailAdapter = {
  name: "mock",
  external: false,
  async send(email) {
    await db.mockMailbox.create({
      data: {
        fromAddress: email.from, toAddress: email.to, subject: email.subject, body: email.body,
        attachmentsJson: email.attachments?.length ? JSON.stringify(email.attachments.map((a) => a.fileName)) : null,
      },
    });
  },
};

export function getMailAdapter(): MailAdapter {
  const which = process.env.MAIL_ADAPTER ?? "mock";
  if (which === "mock") return mockMailAdapter;
  throw new Error(`Mail adapter "${which}" is not available yet (Microsoft Graph arrives in phase 5)`);
}

export function careersFromAddress(): string {
  return process.env.CAREERS_FROM_ADDRESS || "careers@stlpartners.com";
}

/** In the test environment, real email only goes to an allow-list of STL addresses. */
export function isAllowedRecipient(to: string, adapter: MailAdapter): boolean {
  if (!adapter.external) return true;
  if (process.env.APP_ENV === "live") return true;
  const allow = (process.env.EMAIL_ALLOW_LIST ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return allow.includes(to.toLowerCase());
}
