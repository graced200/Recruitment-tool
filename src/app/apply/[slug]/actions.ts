"use server";

import { redirect } from "next/navigation";
import { submitApplication } from "@/lib/applications";
import { getRoleWithCurrentCycle } from "@/lib/roles";
import { formDataToObject } from "@/lib/validation";

export type FormState = { errors: Record<string, string> } | null;

export async function submitAction(slug: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const ctx = await getRoleWithCurrentCycle(slug);
  if (!ctx) return { errors: { form: "This role isn't open for applications" } };

  const file = fd.get("cv");
  const cv =
    file instanceof File && file.size > 0
      ? { fileName: file.name, data: Buffer.from(await file.arrayBuffer()) }
      : null;

  const result = await submitApplication(slug, formDataToObject(fd, ctx.questions), cv);
  if (!result.ok) return { errors: result.errors };
  redirect(`/apply/${slug}/submitted`);
}
