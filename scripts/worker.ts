// Background worker, run alongside the web app:
// - sends any scheduled emails when due
// - sends scorers' reminder emails (at most one per person per 24 hours)
// - deletes data whose 6-month retention period has ended (skipping legal holds)
import { processDueEmails } from "../src/lib/mail/queue";
import { runReminders } from "../src/lib/reminders";
import { runRetention } from "../src/lib/retention";

const INTERVAL_MS = 30_000;
const HOURLY_MS = 3600_000;
let lastHourly = 0;

async function tick() {
  try {
    const n = await processDueEmails();
    if (n > 0) console.log(`${new Date().toISOString()} sent ${n} due email(s)`);
    if (Date.now() - lastHourly >= HOURLY_MS) {
      lastHourly = Date.now();
      const r = await runReminders();
      const d = await runRetention();
      if (r || d) console.log(`${new Date().toISOString()} reminders: ${r}, retention deletions: ${d}`);
    }
  } catch (e) {
    console.error("worker tick failed", e);
  }
}

console.log("Recruitment worker running");
tick();
setInterval(tick, INTERVAL_MS);
