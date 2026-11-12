// Scoring reminders: one email per person listing every assigned candidate still unscored
// 24 hours after assignment (CV screening) or after the interview (Round 1: booked time;
// Round 2: the date Kat recorded). Repeats every 24 hours until they're all scored.
import { db } from "./db";
import { audit } from "./audit";
import { candidateLabel, parseStages, stageByKey } from "./stages";
import { identityRevealed } from "./access";
import { sendStaffEmail } from "./mail/staff";

const DAY = 24 * 3600_000;

export async function outstandingFor(userId: string, now = new Date()) {
  const assignments = await db.assignment.findMany({
    where: { userId, conflictFlaggedAt: null, candidate: { outcome: "active", anonymisedAt: null } },
    include: { candidate: { include: { role: true, scores: { where: { userId } } } } },
  });
  const out: { job: string; label: string; since: Date }[] = [];
  for (const a of assignments) {
    const c = a.candidate;
    if (c.scores.some((s) => s.stage === a.stage && s.submittedAt)) continue;
    const stages = parseStages(c.role.stagesJson);
    const kind = stageByKey(stages, c.stage)?.kind;
    let since: Date | null = null;
    if (a.stage === "cv_screening" && kind === "cv_screening" && c.redactionReleasedAt) {
      since = new Date(Math.max(a.createdAt.getTime(), c.redactionReleasedAt.getTime()));
    } else if (a.stage === "round1" && kind === "round1" && c.round1At) since = c.round1At;
    else if (a.stage.startsWith("round2") && kind === "round2" && c.round2At) since = c.round2At;
    if (!since || since.getTime() + DAY > now.getTime()) continue;
    out.push({
      job: c.role.title,
      label: identityRevealed(stages, c.stage) ? `${c.firstName} ${c.lastName}` : candidateLabel(c.number),
      since,
    });
  }
  return out;
}

/** Run hourly by the worker; each person gets at most one reminder per 24 hours. */
export async function runReminders(now = new Date()): Promise<number> {
  const users = await db.user.findMany({ where: { active: true, assignments: { some: {} } } });
  let sent = 0;
  for (const u of users) {
    if (u.lastReminderAt && u.lastReminderAt.getTime() + DAY > now.getTime()) continue;
    const items = await outstandingFor(u.id, now);
    if (!items.length) continue;
    const lines = items.map((i) => `- ${i.job}: ${i.label}`).join("\n");
    await sendStaffEmail(u.email, `Reminder: ${items.length} candidate${items.length === 1 ? "" : "s"} to score`,
      `Hello ${u.name},\n\nThese candidates are still waiting for your score:\n\n${lines}\n\nPlease score them in the recruitment tool, or flag a conflict of interest if you can't.`);
    await db.user.update({ where: { id: u.id }, data: { lastReminderAt: now } });
    await audit("reminder", { actor: "System (reminders)", detail: `${u.email}: ${items.length} outstanding` });
    sent++;
  }
  return sent;
}
