"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth/current";
import {
  createJob, createTemplate, deleteTemplate, removeJob, setHiringManager, updateCriteria, updateFixedSettings,
  updateJobDetails, updateJobStatusAndDates, updateStages, updateTemplate,
} from "@/lib/roleAdmin";
import { inviteUser, setActive, setCanScreen } from "@/lib/staff";
import { setContent } from "@/lib/content";
import { correctCandidate, eraseOnRequest, setLegalHold } from "@/lib/retention";
import { cancelEmail, processDueEmails, sendNow } from "@/lib/mail/queue";
import { discardEmail, fileEmail, logEmail, receiveEmail } from "@/lib/mail/inbox";
import { addAttachment, removeAttachment } from "@/lib/mail/attachments";
import { ukLocalToInstant } from "@/lib/dates";
import { isJobManager } from "@/lib/access";
import { db } from "@/lib/db";
import { parseCriteria } from "@/lib/criteria";
import type { Stage, StageKind } from "@/lib/stages";
import type { ActionResult } from "../ActionForm";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const n = (fd: FormData, k: string) => Number(fd.get(k));
const actorOf = (v: { name: string; email: string }) => `${v.name} <${v.email}>`;

async function run(paths: string[], fn: () => Promise<unknown>, ok: string): Promise<ActionResult> {
  try {
    await fn();
    for (const p of paths) revalidatePath(p);
    return { ok };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

// ---- Jobs ----

export async function createJobAction(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  let id = "";
  const r = await run(["/hr", "/jobs"], async () => {
    id = (await createJob(v, {
      slug: s(fd, "slug"), title: s(fd, "title"), location: s(fd, "location"), salaryText: s(fd, "salaryText"),
      kickOffDate: s(fd, "kickOffDate"), closeDate: s(fd, "closeDate"), latestGraduationDate: s(fd, "latestGraduationDate"),
    })).id;
  }, "Created");
  if (r?.error) return r;
  redirect(`/hr/jobs/${id}`);
}

export async function removeJobAction(jobId: string, _p: ActionResult): Promise<ActionResult> {
  const v = await requireViewer();
  const r = await run(["/hr", "/jobs"], () => removeJob(v, jobId), "Removed");
  if (r?.error) return r;
  redirect("/hr");
}

export async function statusDatesAction(jobId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  return run([`/hr/jobs/${jobId}`, "/jobs"], () => updateJobStatusAndDates(v, jobId, {
    status: s(fd, "status"), closeDate: s(fd, "closeDate"), latestGraduationDate: s(fd, "latestGraduationDate"),
  }), "Saved and logged");
}

export async function hiringManagerAction(jobId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  return run([`/hr/jobs/${jobId}`], () => setHiringManager(v, jobId, s(fd, "userId") || null), "Hiring manager saved");
}

export async function detailsAction(jobId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  return run([`/hr/jobs/${jobId}`], () => updateJobDetails(v, jobId, { title: s(fd, "title"), location: s(fd, "location"), salaryText: s(fd, "salaryText") }), "Saved");
}

export async function stagesAction(jobId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const keys = fd.getAll("key").map(String);
  const names = fd.getAll("name").map(String);
  const kinds = fd.getAll("kind").map(String) as StageKind[];
  const order = fd.getAll("order").map(Number);
  const stages: Stage[] = keys
    .map((k, i) => ({ key: k || `step_${i}_${Date.now().toString(36)}`, name: names[i].trim(), kind: kinds[i], o: order[i] }))
    .filter((x) => x.name || x.kind !== "custom")
    .filter((x) => !fd.getAll("remove").includes(x.key))
    .sort((a, b) => a.o - b.o)
    .map(({ key, name, kind }) => ({ key: kind === "custom" ? key : kind, name, kind }));
  return run([`/hr/jobs/${jobId}`], () => updateStages(v, jobId, stages), "Stages saved");
}

export async function fixedSettingsAction(jobId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const ids = fd.getAll("qid").map(String);
  return run([`/hr/jobs/${jobId}`], () => updateFixedSettings(v, jobId, {
    kickOffDate: s(fd, "kickOffDate"),
    latestStartOffsetMonths: n(fd, "latestStartOffsetMonths"),
    minGpa: n(fd, "minGpa"),
    gpaScale: n(fd, "gpaScale"),
    questions: ids.map((id) => ({ id, text: s(fd, `q_${id}_text`), minWords: n(fd, `q_${id}_min`), maxWords: n(fd, `q_${id}_max`) })),
  }), "Saved");
}

export async function criteriaAction(jobId: string, slot: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const job = await db.role.findUniqueOrThrow({ where: { id: jobId } });
  const current = parseCriteria(job.criteriaJson)[slot] ?? [];
  const updated = current.map((c) => ({
    ...c,
    name: s(fd, `${c.id}_name`),
    help: s(fd, `${c.id}_help`) || undefined,
    descriptors: Object.fromEntries(Array.from({ length: c.max }, (_, i) => [String(i + 1), s(fd, `${c.id}_d${i + 1}`)])),
  }));
  return run([`/hr/jobs/${jobId}`], () => updateCriteria(v, jobId, slot, updated), "Criteria saved");
}

export async function templateAction(jobId: string, key: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  if (!isJobManager(v, jobId)) return { error: "Not allowed" };
  return run([`/hr/jobs/${jobId}`], () => updateTemplate(jobId, key, { name: fd.get("name") === null ? undefined : s(fd, "name"), subject: s(fd, "subject"), body: s(fd, "body") }, actorOf(v)), "Template saved");
}

export async function createTemplateAction(jobId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  if (!isJobManager(v, jobId)) return { error: "Not allowed" };
  return run([`/hr/jobs/${jobId}`], () => createTemplate(jobId, { name: s(fd, "name"), subject: s(fd, "subject"), body: s(fd, "body") }, actorOf(v)), "Template created");
}

export async function deleteTemplateAction(jobId: string, key: string, _p: ActionResult): Promise<ActionResult> {
  const v = await requireViewer();
  if (!isJobManager(v, jobId)) return { error: "Not allowed" };
  return run([`/hr/jobs/${jobId}`], () => deleteTemplate(jobId, key, actorOf(v)), "Deleted");
}

// ---- People ----

export async function inviteAction(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  return run(["/hr/people"], () => inviteUser(v, { name: s(fd, "name"), email: s(fd, "email") }), "Invited. They sign in with their STL Microsoft 365 account");
}

export async function canScreenAction(userId: string, value: boolean, _p: ActionResult): Promise<ActionResult> {
  const v = await requireViewer();
  return run(["/hr/people"], () => setCanScreen(v, userId, value), "Saved");
}

export async function activeAction(userId: string, value: boolean, _p: ActionResult): Promise<ActionResult> {
  const v = await requireViewer();
  return run(["/hr/people"], () => setActive(v, userId, value), "Saved");
}

// ---- Content ----

export async function contentAction(key: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  if (!v.isAdmin && !v.managedJobIds.length) return { error: "Not allowed" };
  return run(["/hr/content"], () => setContent(key, s(fd, "value"), actorOf(v)), "Saved. The application form shows this text now");
}

// ---- Candidate record ----

async function candidateJob(candidateId: string) {
  return (await db.candidate.findUniqueOrThrow({ where: { id: candidateId }, select: { roleId: true } })).roleId;
}

export async function legalHoldAction(candidateId: string, hold: boolean, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  return run([`/hr/candidates/${candidateId}`], () => setLegalHold(v, candidateId, hold, s(fd, "reason")), hold ? "Legal hold placed: deletion paused" : "Legal hold removed");
}

export async function correctAction(candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  return run([`/hr/candidates/${candidateId}`], () => correctCandidate(v, candidateId, { firstName: s(fd, "firstName"), lastName: s(fd, "lastName"), email: s(fd, "email"), phone: s(fd, "phone") }), "Corrected");
}

export async function eraseAction(candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  if (s(fd, "confirm") !== "DELETE") return { error: "Type DELETE to confirm" };
  return run([`/hr/candidates/${candidateId}`], () => eraseOnRequest(v, candidateId, s(fd, "reason")), "Deleted. The record is now anonymised");
}

export async function cancelEmailAction(candidateId: string, emailId: string, _p: ActionResult): Promise<ActionResult> {
  const v = await requireViewer();
  if (!isJobManager(v, await candidateJob(candidateId))) return { error: "Not allowed" };
  return run([`/hr/candidates/${candidateId}`], () => cancelEmail(emailId, actorOf(v)), "Cancelled");
}

export async function sendTemplateAction(candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  if (!isJobManager(v, await candidateJob(candidateId))) return { error: "Not allowed" };
  const template = s(fd, "template");
  if (!template.startsWith("custom_")) return { error: "Choose one of your templates" };
  return run([`/hr/candidates/${candidateId}`], async () => {
    const e = await sendNow({ candidateId, template: template as `custom_${string}` });
    if (e.status !== "sent") throw new Error(`Email ${e.status}${e.error ? `: ${e.error}` : ""}`);
  }, "Email sent");
}

export async function runWorkerAction(_p: ActionResult): Promise<ActionResult> {
  const v = await requireViewer();
  if (!v.isAdmin) return { error: "Not allowed" };
  return run(["/hr/outbox"], () => processDueEmails(), "Done");
}

// ---- Received and logged emails ----

export async function logEmailAction(candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const direction = s(fd, "direction") === "in" ? "in" : "out";
  if (!s(fd, "date") || !s(fd, "time")) return { error: "Give the date and time" };
  return run([`/hr/candidates/${candidateId}`, "/candidates"], () => logEmail(v, candidateId, {
    direction, at: ukLocalToInstant(s(fd, "date"), s(fd, "time")), subject: s(fd, "subject"), body: s(fd, "body"), stlAddress: s(fd, "stlAddress"),
  }), "Email logged");
}

export async function receiveEmailAction(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  if (!v.isAdmin) return { error: "Not allowed" };
  let filed = false;
  const r = await run(["/hr/inbox", "/candidates"], async () => {
    filed = !!(await receiveEmail({ from: s(fd, "from"), subject: s(fd, "subject"), body: s(fd, "body") })).candidateId;
  }, "");
  return r?.error ? r : { ok: filed ? "Received and filed with the candidate" : "Received: no application uses that address, so it's waiting below to be filed" };
}

export async function fileEmailAction(emailId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  if (!s(fd, "candidateId")) return { error: "Choose an application" };
  return run(["/hr/inbox", "/candidates"], () => fileEmail(v, emailId, s(fd, "candidateId")), "Filed");
}

export async function discardEmailAction(emailId: string, _p: ActionResult): Promise<ActionResult> {
  const v = await requireViewer();
  return run(["/hr/inbox"], () => discardEmail(v, emailId), "Discarded");
}

// ---- Template attachments ----

export async function addAttachmentAction(jobId: string, key: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file" };
  return run([`/hr/jobs/${jobId}`], async () => {
    await addAttachment(v, jobId, key, { fileName: file.name, data: Buffer.from(await file.arrayBuffer()) });
  }, `Attached ${file.name}`);
}

export async function removeAttachmentAction(jobId: string, attachmentId: string, _p: ActionResult): Promise<ActionResult> {
  const v = await requireViewer();
  return run([`/hr/jobs/${jobId}`], () => removeAttachment(v, attachmentId), "File removed");
}
