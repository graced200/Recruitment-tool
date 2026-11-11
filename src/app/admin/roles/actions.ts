"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/adminGuard";
import { createRole, updateCycleSettings, updateRoleDetails, updateTemplate } from "@/lib/roleAdmin";
import type { TemplateKey } from "@/lib/mail/templates";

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
  requireAdmin();
  let id = "";
  const r = await attempt(async () => {
    const role = await createRole({
      slug: s(fd, "slug"), title: s(fd, "title"), location: s(fd, "location"), salaryText: s(fd, "salaryText"),
      roleOwner: s(fd, "roleOwner"), kickOffDate: s(fd, "kickOffDate"), closeDate: s(fd, "closeDate"),
    });
    id = role.id;
  }, "Created");
  if (r?.error) return r;
  redirect(`/admin/roles/${id}`);
}

export async function updateDetailsAction(roleId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  requireAdmin();
  const r = await attempt(
    () => updateRoleDetails(roleId, { title: s(fd, "title"), location: s(fd, "location"), salaryText: s(fd, "salaryText"), roleOwner: s(fd, "roleOwner") }),
    "Role details saved",
  );
  revalidatePath(`/admin/roles/${roleId}`);
  return r;
}

export async function updateCycleAction(roleId: string, cycleId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  requireAdmin();
  const ids = fd.getAll("qid").map(String);
  const r = await attempt(
    () =>
      updateCycleSettings(cycleId, {
        kickOffDate: s(fd, "kickOffDate"),
        closeDate: s(fd, "closeDate"),
        latestStartOffsetMonths: n(fd, "latestStartOffsetMonths"),
        minGpa: n(fd, "minGpa"),
        gpaScale: n(fd, "gpaScale"),
        rejectionEmailDelayHours: n(fd, "rejectionEmailDelayHours"),
        questions: ids.map((id) => ({ id, text: s(fd, `q_${id}_text`), minWords: n(fd, `q_${id}_min`), maxWords: n(fd, `q_${id}_max`) })),
      }),
    "Cycle settings saved",
  );
  revalidatePath(`/admin/roles/${roleId}`);
  return r;
}

export async function updateTemplateAction(roleId: string, key: TemplateKey, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  requireAdmin();
  const r = await attempt(() => updateTemplate(roleId, key, s(fd, "subject"), s(fd, "body")), "Template saved");
  revalidatePath(`/admin/roles/${roleId}`);
  return r;
}
