"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/adminGuard";
import { currentActor } from "@/lib/audit";
import { overridePrescreen, setManualCheck } from "@/lib/applications";
import { cancelEmail } from "@/lib/mail/queue";
import type { Outcome } from "@/lib/prescreen";

export async function overrideAction(candidateId: string, fd: FormData) {
  requireAdmin();
  const outcome = fd.get("outcome") as Outcome;
  if (!["pass", "reject", "review"].includes(outcome)) throw new Error("Choose an outcome");
  await overridePrescreen(candidateId, outcome, String(fd.get("reason") ?? ""));
  revalidatePath(`/admin/candidates/${candidateId}`);
}

export async function cancelEmailAction(candidateId: string, emailId: string) {
  requireAdmin();
  await cancelEmail(emailId, currentActor());
  revalidatePath(`/admin/candidates/${candidateId}`);
}

export async function manualCheckAction(candidateId: string, key: string, fd: FormData) {
  requireAdmin();
  const v = fd.get("value");
  await setManualCheck(candidateId, key, v === "ok" || v === "issue" ? v : null);
  revalidatePath(`/admin/candidates/${candidateId}`);
}
