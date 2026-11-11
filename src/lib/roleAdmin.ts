import { z } from "zod";
import { db } from "./db";
import { audit } from "./audit";
import { isCycleLocked } from "./roles";
import { DEFAULT_CYCLE_SETTINGS, DEFAULT_QUESTIONS, parseSettings, type WrittenQuestion } from "./settings";
import { DEFAULT_TEMPLATES, parseTemplates, type TemplateKey } from "./mail/templates";
import { SEED_UNIVERSITIES } from "./universities";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date");

const roleDetails = z.object({
  title: z.string().trim().min(1),
  location: z.string().trim().min(1),
  salaryText: z.string().trim().min(1),
  roleOwner: z.string().trim().min(1),
});

export async function createRole(input: { slug: string; kickOffDate: string; closeDate: string } & z.infer<typeof roleDetails>) {
  const slug = input.slug.trim().toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error("The form path can only use lower-case letters, numbers and hyphens");
  const d = roleDetails.parse(input);
  date.parse(input.kickOffDate);
  date.parse(input.closeDate);
  if (input.closeDate <= input.kickOffDate) throw new Error("The close date must be after the kick-off date");
  const role = await db.role.create({
    data: {
      ...d,
      slug,
      questionsJson: JSON.stringify(DEFAULT_QUESTIONS),
      templatesJson: JSON.stringify(DEFAULT_TEMPLATES),
      cycles: {
        create: {
          kickOffDate: input.kickOffDate,
          closeDate: input.closeDate,
          settingsJson: JSON.stringify(DEFAULT_CYCLE_SETTINGS),
          universitiesJson: JSON.stringify(SEED_UNIVERSITIES),
          rankingEditions: "Complete University Guide 2027; QS World University Rankings 2027 (partial, unverified)",
        },
      },
    },
  });
  await audit("create_role", { detail: `${d.title} (${slug})` });
  return role;
}

export async function updateRoleDetails(roleId: string, input: z.infer<typeof roleDetails>) {
  const d = roleDetails.parse(input);
  await db.role.update({ where: { id: roleId }, data: d });
  await audit("update_role", { detail: `${d.title}: details updated` });
}

export type CycleSettingsInput = {
  kickOffDate: string;
  closeDate: string;
  latestStartOffsetMonths: number;
  minGpa: number;
  gpaScale: number;
  rejectionEmailDelayHours: number;
  questions: WrittenQuestion[];
};

export async function updateCycleSettings(cycleId: string, input: CycleSettingsInput, now = new Date()) {
  const cycle = await db.cycle.findUniqueOrThrow({ where: { id: cycleId } });
  if (await isCycleLocked(cycleId, cycle.kickOffDate, now)) {
    throw new Error("This cycle has started, so its settings are fixed until the cycle ends");
  }
  date.parse(input.kickOffDate);
  date.parse(input.closeDate);
  if (input.closeDate <= input.kickOffDate) throw new Error("The close date must be after the kick-off date");
  for (const q of input.questions) {
    if (!q.text.trim() || q.minWords < 1 || q.maxWords < q.minWords) throw new Error("Check the written questions and word limits");
  }
  const s = parseSettings(cycle.settingsJson);
  const settings = {
    ...s,
    latestStartOffsetMonths: input.latestStartOffsetMonths,
    firstDegree: { ...s.firstDegree, minGpa: input.minGpa, gpaScale: input.gpaScale },
    rejectionEmailDelayHours: input.rejectionEmailDelayHours,
  };
  await db.cycle.update({
    where: { id: cycleId },
    data: { kickOffDate: input.kickOffDate, closeDate: input.closeDate, settingsJson: JSON.stringify(settings) },
  });
  await db.role.update({ where: { id: cycle.roleId }, data: { questionsJson: JSON.stringify(input.questions) } });
  await audit("update_settings", { detail: `Cycle ${cycleId} settings updated` });
}

export async function updateTemplate(roleId: string, key: TemplateKey, subject: string, body: string) {
  const role = await db.role.findUniqueOrThrow({ where: { id: roleId } });
  const t = parseTemplates(role.templatesJson);
  t[key] = { subject, body };
  await db.role.update({ where: { id: roleId }, data: { templatesJson: JSON.stringify(t) } });
  await audit("update_template", { detail: `${role.title}: ${key}` });
}
