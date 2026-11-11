"use server";

import { revalidatePath } from "next/cache";
import { actorName, requireKat } from "@/lib/auth/current";
import { inviteUser, setActive, setAdmin, setRoleOwner } from "@/lib/staff";

type Result = { error?: string; ok?: string } | null;

export async function inviteAction(_p: Result, fd: FormData): Promise<Result> {
  const v = await requireKat();
  try {
    const u = await inviteUser({ name: String(fd.get("name") ?? ""), email: String(fd.get("email") ?? "") }, actorName(v));
    revalidatePath("/admin/staff");
    return { ok: `Invited ${u.name}. They can sign in with their STL Microsoft 365 account.` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export async function toggleActiveAction(userId: string, active: boolean) {
  const v = await requireKat();
  if (userId === v.id) return;
  await setActive(userId, active, actorName(v));
  revalidatePath("/admin/staff");
}

export async function toggleAdminAction(userId: string, isAdmin: boolean) {
  const v = await requireKat();
  await setAdmin(userId, isAdmin, actorName(v));
  revalidatePath("/admin/staff");
}

export async function toggleOwnerAction(roleId: string, userId: string, owner: boolean) {
  const v = await requireKat();
  await setRoleOwner(roleId, userId, owner, actorName(v));
  revalidatePath("/admin/staff");
}
