"use server";

import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth/current";
import { saveScore, type ScoreItem } from "@/lib/screening";

export type ScoreInput = { items: ScoreItem[]; overallComment: string; decision: string; submit: boolean };

export async function saveScoreAction(candidateId: string, input: ScoreInput): Promise<{ error?: string; ok?: string }> {
  const v = await requireViewer();
  try {
    await saveScore(v, candidateId, "cv_screening", input);
    revalidatePath(`/screen/${candidateId}`);
    revalidatePath("/screen");
    return { ok: input.submit ? "Submitted" : "Draft saved" };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
