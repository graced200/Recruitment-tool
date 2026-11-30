"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCandidates } from "@/lib/auth/current";
import { mergePeople, splitApplication } from "@/lib/people";
import type { ActionResult } from "../ActionForm";

export async function mergeAction(intoId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireCandidates();
  const fromId = String(fd.get("fromId") ?? "");
  if (!fromId) return { error: "Choose the profile to merge in" };
  try {
    await mergePeople(v, intoId, fromId);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath("/candidates");
  revalidatePath(`/candidates/${intoId}`);
  return { ok: "Merged" };
}

export async function splitAction(candidateId: string, _p: ActionResult): Promise<ActionResult> {
  const v = await requireCandidates();
  let newId = "";
  try {
    newId = await splitApplication(v, candidateId);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath("/candidates");
  redirect(`/candidates/${newId}`);
}
