// Netlify scheduled function: the hosted equivalent of scripts/worker.ts.
// Sends due emails, scorers' reminders, and runs the 6-month retention deletion.
import { processDueEmails } from "../../src/lib/mail/queue";
import { runReminders } from "../../src/lib/reminders";
import { runRetention } from "../../src/lib/retention";

export default async () => {
  const emails = await processDueEmails();
  const reminders = await runReminders();
  const deleted = await runRetention();
  console.log(`hourly: emails ${emails}, reminders ${reminders}, retention ${deleted}`);
  return new Response("ok");
};

export const config = { schedule: "@hourly" };
