// Job setup in HR information. Kat creates jobs and chooses hiring managers; Kat and the
// job's hiring manager edit everything else for that job.
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { audit } from "./audit";
import { removeTemplateAttachments } from "./mail/attachments";
import { isCycleLocked } from "./roles";
import { DEFAULT_CYCLE_SETTINGS, DEFAULT_QUESTIONS, parseSettings, type WrittenQuestion } from "./settings";
import { DEFAULT_TEMPLATES, isBuiltIn, parseTemplates, unknownPlaceholders, type TemplateKey } from "./mail/templates";
import { SEED_UNIVERSITIES } from "./universities";
import { GRADUATE_CONSULTANT_STAGES, JOB_STATUSES, validateStages, type Stage } from "./stages";
import { canChooseHiringManager, canCreateJobs, isJobManager, type Viewer } from "./access";
import { parseCriteria, type Criterion } from "./criteria";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date");
const actorOf = (v: Viewer) => `${v.name} <${v.email}>`;

const jobDetails = z.object({
  title: z.string().trim().min(1, "Enter a job title"),
  location: z.string().trim().min(1, "Enter a location"),
  salaryText: z.string().trim().min(1, "Enter the salary text"),
});

function must(v: Viewer, jobId: string) {
  if (!isJobManager(v, jobId)) throw new Error("Only Kat or this job's hiring manager can change this job");
}

async function assertUnlocked(jobId: string) {
  const cycle = await db.cycle.findFirstOrThrow({ where: { roleId: jobId }, orderBy: { createdAt: "desc" } });
  if (await isCycleLocked(cycle.id, cycle.kickOffDate)) {
    throw new Error("Applications have opened, so this setting is fixed. Only the status, closing date and latest graduation date can change");
  }
  return cycle;
}

export async function isJobLocked(jobId: string) {
  const cycle = await db.cycle.findFirstOrThrow({ where: { roleId: jobId }, orderBy: { createdAt: "desc" } });
  return isCycleLocked(cycle.id, cycle.kickOffDate);
}

export async function createJob(
  v: Viewer,
  input: { slug: string; kickOffDate: string; closeDate: string; latestGraduationDate?: string } & z.infer<typeof jobDetails>,
) {
  if (!canCreateJobs(v)) throw new Error("Only Kat can create jobs");
  const slug = input.slug.trim().toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error("The form path can only use lower-case letters, numbers and hyphens");
  if (await db.role.findUnique({ where: { slug } })) throw new Error("That form path is already used by another job");
  const d = jobDetails.parse(input);
  date.parse(input.kickOffDate);
  date.parse(input.closeDate);
  if (input.latestGraduationDate) date.parse(input.latestGraduationDate);
  if (input.closeDate <= input.kickOffDate) throw new Error("The closing date must be after the kick-off date");
  const job = await db.role.create({
    data: {
      ...d,
      slug,
      status: "Open",
      stagesJson: JSON.stringify(GRADUATE_CONSULTANT_STAGES),
      questionsJson: JSON.stringify(DEFAULT_QUESTIONS),
      templatesJson: JSON.stringify(DEFAULT_TEMPLATES),
      cycles: {
        create: {
          kickOffDate: input.kickOffDate,
          closeDate: input.closeDate,
          latestGraduationDate: input.latestGraduationDate || null,
          settingsJson: JSON.stringify(DEFAULT_CYCLE_SETTINGS),
          universitiesJson: JSON.stringify(SEED_UNIVERSITIES),
          rankingEditions: "Complete University Guide 2027; QS World University Rankings 2027 (partial, unverified)",
        },
      },
    },
  });
  await audit("create_job", { roleId: job.id, actor: actorOf(v), detail: `${d.title} (${slug})` });
  return job;
}

/** Remove a job posting. Jobs with applications are archived instead, so their data follows the retention rules. */
export async function removeJob(v: Viewer, jobId: string) {
  if (!canCreateJobs(v)) throw new Error("Only Kat can remove jobs");
  const job = await db.role.findUniqueOrThrow({ where: { id: jobId }, include: { _count: { select: { candidates: true } } } });
  if (job._count.candidates > 0) throw new Error("This job has applications. Set its status to Archived instead");
  await db.cycle.deleteMany({ where: { roleId: jobId } });
  await db.scoreRelease.deleteMany({ where: { roleId: jobId } });
  for (const a of await db.templateAttachment.findMany({ where: { roleId: jobId }, select: { templateKey: true }, distinct: ["templateKey"] })) {
    await removeTemplateAttachments(jobId, a.templateKey);
  }
  await db.role.delete({ where: { id: jobId } });
  await audit("remove_job", { actor: actorOf(v), detail: job.title });
}

export async function updateJobDetails(v: Viewer, jobId: string, input: z.infer<typeof jobDetails>) {
  must(v, jobId);
  await assertUnlocked(jobId);
  const d = jobDetails.parse(input);
  await db.role.update({ where: { id: jobId }, data: d });
  await audit("update_job", { roleId: jobId, actor: actorOf(v), detail: `${d.title}: details updated` });
}

/** Status, closing date and latest graduation date can change mid-round; every change is logged. */
export async function updateJobStatusAndDates(v: Viewer, jobId: string, input: { status: string; closeDate: string; latestGraduationDate: string }) {
  must(v, jobId);
  if (!(JOB_STATUSES as readonly string[]).includes(input.status)) throw new Error("Choose a status");
  date.parse(input.closeDate);
  if (input.latestGraduationDate) date.parse(input.latestGraduationDate);
  const job = await db.role.findUniqueOrThrow({ where: { id: jobId }, include: { cycles: { orderBy: { createdAt: "desc" }, take: 1 } } });
  const cycle = job.cycles[0];
  const changes: string[] = [];
  if (job.status !== input.status) changes.push(`status ${job.status} → ${input.status}`);
  if (cycle.closeDate !== input.closeDate) changes.push(`closing date ${cycle.closeDate} → ${input.closeDate}`);
  if ((cycle.latestGraduationDate ?? "") !== input.latestGraduationDate) {
    changes.push(`latest graduation date ${cycle.latestGraduationDate || "none"} → ${input.latestGraduationDate || "none"}`);
  }
  if (!changes.length) return;
  await db.role.update({ where: { id: jobId }, data: { status: input.status } });
  await db.cycle.update({ where: { id: cycle.id }, data: { closeDate: input.closeDate, latestGraduationDate: input.latestGraduationDate || null } });
  await audit("update_job", { roleId: jobId, actor: actorOf(v), detail: `${job.title}: ${changes.join("; ")}` });
}

export async function setHiringManager(v: Viewer, jobId: string, userId: string | null) {
  if (!canChooseHiringManager(v)) throw new Error("Only Kat can choose a job's hiring manager");
  const job = await db.role.findUniqueOrThrow({ where: { id: jobId } });
  const u = userId ? await db.user.findUniqueOrThrow({ where: { id: userId } }) : null;
  if (u && !u.active) throw new Error("That person no longer has access");
  await db.role.update({ where: { id: jobId }, data: { hiringManagerId: userId } });
  await audit("hiring_manager", { roleId: jobId, actor: actorOf(v), detail: `${job.title}: ${u ? u.name : "none"}` });
}

export async function updateStages(v: Viewer, jobId: string, stages: Stage[]) {
  must(v, jobId);
  await assertUnlocked(jobId);
  const err = validateStages(stages);
  if (err) throw new Error(err);
  await db.role.update({ where: { id: jobId }, data: { stagesJson: JSON.stringify(stages) } });
  await audit("update_stages", { roleId: jobId, actor: actorOf(v), detail: stages.map((s) => s.name).join(" > ") });
}

export type FixedSettingsInput = {
  kickOffDate: string;
  latestStartOffsetMonths: number;
  minGpa: number;
  gpaScale: number;
  questions: WrittenQuestion[];
};

export async function updateFixedSettings(v: Viewer, jobId: string, input: FixedSettingsInput) {
  must(v, jobId);
  const cycle = await assertUnlocked(jobId);
  date.parse(input.kickOffDate);
  if (cycle.closeDate <= input.kickOffDate) throw new Error("The kick-off date must be before the closing date");
  for (const q of input.questions) {
    if (!q.text.trim() || q.minWords < 1 || q.maxWords < q.minWords) throw new Error("Check the written questions and word limits");
  }
  const s = parseSettings(cycle.settingsJson);
  const settings = {
    ...s,
    latestStartOffsetMonths: input.latestStartOffsetMonths,
    firstDegree: { ...s.firstDegree, minGpa: input.minGpa, gpaScale: input.gpaScale },
  };
  await db.cycle.update({ where: { id: cycle.id }, data: { kickOffDate: input.kickOffDate, settingsJson: JSON.stringify(settings) } });
  await db.role.update({ where: { id: jobId }, data: { questionsJson: JSON.stringify(input.questions) } });
  await audit("update_settings", { roleId: jobId, actor: actorOf(v), detail: "Job settings updated" });
}

/** Criteria names, guidance and score descriptors, per scorer slot. */
export async function updateCriteria(v: Viewer, jobId: string, slot: string, criteria: Criterion[]) {
  must(v, jobId);
  await assertUnlocked(jobId);
  const job = await db.role.findUniqueOrThrow({ where: { id: jobId } });
  const all = parseCriteria(job.criteriaJson);
  if (!all[slot]) throw new Error("Unknown scoring section");
  if (criteria.some((c) => !c.name.trim() || Object.keys(c.descriptors).filter((k) => c.descriptors[k]?.trim()).length !== c.max)) {
    throw new Error("Every criterion needs a name and a descriptor for each score");
  }
  all[slot] = criteria;
  await db.role.update({ where: { id: jobId }, data: { criteriaJson: JSON.stringify(all) } });
  await audit("update_criteria", { roleId: jobId, actor: actorOf(v), detail: slot });
}

// ---- Email templates ----

function checkTemplate(name: string, subject: string, body: string) {
  if (!name.trim() || !subject.trim() || !body.trim()) throw new Error("Give the template a name, subject and body");
  const unknown = unknownPlaceholders({ subject, body });
  if (unknown.length) throw new Error(`Unknown placeholder: ${unknown.map((u) => `{{${u}}}`).join(", ")}`);
}

export async function updateTemplate(roleId: string, key: string, input: { name?: string; subject: string; body: string }, actor: string) {
  const role = await db.role.findUniqueOrThrow({ where: { id: roleId } });
  const t = parseTemplates(role.templatesJson);
  if (!t[key]) throw new Error("No such template");
  const name = isBuiltIn(key) ? t[key].name : (input.name ?? t[key].name);
  checkTemplate(name, input.subject, input.body);
  t[key] = { name, subject: input.subject, body: input.body };
  await db.role.update({ where: { id: roleId }, data: { templatesJson: JSON.stringify(t) } });
  await audit("update_template", { roleId, actor, detail: `${role.title}: ${name}` });
}

export async function createTemplate(roleId: string, input: { name: string; subject: string; body: string }, actor: string) {
  const role = await db.role.findUniqueOrThrow({ where: { id: roleId } });
  checkTemplate(input.name, input.subject, input.body);
  const t = parseTemplates(role.templatesJson);
  const key: TemplateKey = `custom_${randomBytes(4).toString("hex")}`;
  t[key] = { name: input.name.trim(), subject: input.subject, body: input.body };
  await db.role.update({ where: { id: roleId }, data: { templatesJson: JSON.stringify(t) } });
  await audit("create_template", { roleId, actor, detail: `${role.title}: ${input.name}` });
  return key;
}

export async function deleteTemplate(roleId: string, key: string, actor: string) {
  if (isBuiltIn(key)) throw new Error("Built-in templates can be edited but not deleted");
  const role = await db.role.findUniqueOrThrow({ where: { id: roleId } });
  const t = parseTemplates(role.templatesJson);
  const name = t[key]?.name;
  delete t[key];
  await db.role.update({ where: { id: roleId }, data: { templatesJson: JSON.stringify(t) } });
  await removeTemplateAttachments(roleId, key);
  await audit("delete_template", { roleId, actor, detail: `${role.title}: ${name}` });
}
