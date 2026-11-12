import { db } from "./db";
import { parseSettings, type WrittenQuestion } from "./settings";
import { ukLocalToInstant } from "./dates";
import type { University } from "./universities";

export async function getRoleWithCurrentCycle(slug: string) {
  const role = await db.role.findUnique({
    where: { slug },
    include: { cycles: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!role || role.cycles.length === 0) return null;
  const cycle = role.cycles[0];
  const settings = parseSettings(cycle.settingsJson);
  return {
    role,
    cycle,
    settings,
    questions: JSON.parse(role.questionsJson) as WrittenQuestion[],
    universities: JSON.parse(cycle.universitiesJson) as University[],
    closesAt: ukLocalToInstant(cycle.closeDate, settings.formCloseTimeLocal),
  };
}

export type RoleContext = NonNullable<Awaited<ReturnType<typeof getRoleWithCurrentCycle>>>;

export function isFormOpen(ctx: RoleContext, now = new Date()): boolean {
  return ctx.role.status === "Open" && now.getTime() <= ctx.closesAt.getTime();
}

/**
 * Job settings are fixed once applications open: from the kick-off date, or as soon as the
 * first application arrives. Status, closing date and latest graduation date stay editable.
 */
export async function isCycleLocked(cycleId: string, kickOffDate: string, now = new Date()): Promise<boolean> {
  if (now.getTime() >= ukLocalToInstant(kickOffDate, "00:00").getTime()) return true;
  return (await db.candidate.count({ where: { cycleId } })) > 0;
}
