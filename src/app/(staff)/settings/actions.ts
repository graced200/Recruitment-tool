"use server";

import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth/current";
import { savePersonalSettings } from "@/lib/staff";
import type { ActionResult } from "../ActionForm";

export async function savePersonalSettingsAction(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  await savePersonalSettings(v.id, { notifyOnAssignment: fd.get("notifyOnAssignment") === "on" });
  revalidatePath("/settings");
  return { ok: "Saved" };
}
