"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actorName, requireKat, requireRoleManager } from "@/lib/auth/current";
import { createRole, createTemplate, deleteTemplate, updateCycleSettings, updateRoleDetails, updateTemplate } from "@/lib/roleAdmin";
import { db } from "@/lib/db";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const n = (fd: FormData, k: string) => Number(fd.get(k));

export type ActionResult = { error?: string; ok?: string } | null;

async function attempt(fn: () => Promise<unknown>, ok: string): Promise<ActionResult> {
  try {
    await fn();
    return { ok };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export async function createRoleAction(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireKat();
  let id = "";
  const r = await attempt(async () => {
    const role = await createRole(
      {
        slug: s(fd, "slug"), title: s(fd, "title"), location: s(fd, "location"), salaryText: s(fd, "salaryText"),
        kickOffDate: s(fd, "kickOffDate"), closeDate: s(fd, "closeDate"),
      },
      actorName(v),
    );
    id = role.id;
  }, "Created");
  if (r?.error) return r;
  redirect(`/admin/roles/${id}`);
}

export async function updateDetailsAction(roleId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireRoleManager(roleId);
  const r = await attempt(
    () => updateRoleDetails(roleId, { title: s(fd, "title"), location: s(fd, "location"), salaryText: s(fd, "salaryText") }, actorName(v)),
    "Role details saved",
  );
  revalidatePath(`/admin/roles/${roleId}`);
  return r;
}

export async function updateCycleAction(roleId: string, cycleId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireRoleManager(roleId);
  const cycle = await db.cycle.findUnique({ where: { id: cycleId } });
  if (cycle?.roleId !== roleId) return { error: "Cycle not found" };
  const ids = fd.getAll("qid").map(String);
  const r = await attempt(
    () =>
      updateCycleSettings(
        cycleId,
        {
          kickOffDate: s(fd, "kickOffDate"),
          closeDate: s(fd, "closeDate"),
          latestStartOffsetMonths: n(fd, "latestStartOffsetMonths"),
          minGpa: n(fd, "minGpa"),
          gpaScale: n(fd, "gpaScale"),
          rejectionEmailDelayHours: n(fd, "rejectionEmailDelayHours"),
          questions: ids.map((id) => ({ id, text: s(fd, `q_${id}_text`), minWords: n(fd, `q_${id}_min`), maxWords: n(fd, `q_${id}_max`) })),
        },
        actorName(v),
      ),
    "Cycle settings saved",
  );
  revalidatePath(`/admin/roles/${roleId}`);
  return r;
}

export async function updateTemplateAction(roleId: string, key: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireRoleManager(roleId);
  const r = await attempt(
    () => updateTemplate(roleId, key, { name: fd.get("name") === null ? undefined : s(fd, "name"), subject: s(fd, "subject"), body: s(fd, "body") }, actorName(v)),
    "Template saved",
  );
  revalidatePath(`/admin/roles/${roleId}`);
  return r;
}

export async function createTemplateAction(roleId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireRoleManager(roleId);
  const r = await attempt(() => createTemplate(roleId, { name: s(fd, "name"), subject: s(fd, "subject"), body: s(fd, "body") }, actorName(v)), "Template created");
  revalidatePath(`/admin/roles/${roleId}`);
  return r;
}

export async function deleteTemplateAction(roleId: string, key: string) {
  const v = await requireRoleManager(roleId);
  await deleteTemplate(roleId, key, actorName(v));
  revalidatePath(`/admin/roles/${roleId}`);
}
