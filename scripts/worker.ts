// Background worker: sends scheduled emails when they fall due (the 24-hour rejection
// delay and, from phase 3, reminders and the withdrawn rule). Run alongside the web app.
import { processDueEmails } from "../src/lib/mail/queue";

const INTERVAL_MS = 30_000;

async function tick() {
  try {
    const n = await processDueEmails();
    if (n > 0) console.log(`${new Date().toISOString()} processed ${n} due email(s)`);
  } catch (e) {
    console.error("worker tick failed", e);
  }
}

console.log(`Email worker running every ${INTERVAL_MS / 1000}s`);
tick();
setInterval(tick, INTERVAL_MS);
