"use server";

import { revalidatePath } from "next/cache";
import { actorName, requireCandidateManager, requireKat } from "@/lib/auth/current";
import { overridePrescreen, setManualCheck } from "@/lib/applications";
import { cancelEmail, sendNow } from "@/lib/mail/queue";
import type { Outcome } from "@/lib/prescreen";
import { db } from "@/lib/db";
import {
  assignScreener, overrideScreeningDecision, redactEverywhere, releaseToScreener, reopenScore, saveRedaction,
} from "@/lib/screening";
import { isBuiltIn } from "@/lib/mail/templates";

export type Result = { error?: string; ok?: string } | null;

const path = (id: string) => `/admin/candidates/${id}`;

async function attempt(id: string, fn: () => Promise<unknown>, ok: string): Promise<Result> {
  try {
    await fn();
    revalidatePath(path(id));
    return { ok };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export async function overrideAction(candidateId: string, _p: Result, fd: FormData): Promise<Result> {
  const v = await requireCandidateManager(candidateId);
  const outcome = fd.get("outcome") as Outcome;
  if (!["pass", "reject", "review"].includes(outcome)) return { error: "Choose an outcome" };
  return attempt(candidateId, () => overridePrescreen(candidateId, outcome, String(fd.get("reason") ?? ""), actorName(v)), "Override saved");
}

export async function cancelEmailAction(candidateId: string, emailId: string) {
  const v = await requireCandidateManager(candidateId);
  const e = await db.emailLog.findUnique({ where: { id: emailId } });
  if (e?.candidateId !== candidateId) return;
  await cancelEmail(emailId, actorName(v));
  revalidatePath(path(candidateId));
}

export async function manualCheckAction(candidateId: string, key: string, fd: FormData) {
  const v = await requireCandidateManager(candidateId);
  const val = fd.get("value");
  await setManualCheck(candidateId, key, val === "ok" || val === "issue" ? val : null, actorName(v));
  revalidatePath(path(candidateId));
}

export async function saveRedactionAction(candidateId: string, _p: Result, fd: FormData): Promise<Result> {
  const v = await requireCandidateManager(candidateId);
  const answers: Record<string, string> = {};
  for (const [k, val] of fd.entries()) if (k.startsWith("answer_")) answers[k.slice(7)] = String(val);
  return attempt(candidateId, () => saveRedaction(candidateId, String(fd.get("cv") ?? ""), answers, actorName(v)), "Redacted copy saved");
}

export async function redactPhraseAction(candidateId: string, _p: Result, fd: FormData): Promise<Result> {
  const v = await requireCandidateManager(candidateId);
  const phrase = String(fd.get("phrase") ?? "").trim();
  if (!phrase) return { error: "Type a word or phrase to redact" };
  return attempt(candidateId, () => redactEverywhere(candidateId, [phrase], actorName(v)), `Redacted "${phrase}"`);
}

export async function redactAnswersAction(candidateId: string) {
  const v = await requireCandidateManager(candidateId);
  await redactEverywhere(candidateId, [], actorName(v));
  revalidatePath(path(candidateId));
}

export async function assignScreenerAction(candidateId: string, _p: Result, fd: FormData): Promise<Result> {
  const v = await requireCandidateManager(candidateId);
  const userId = String(fd.get("userId") ?? "");
  if (!userId) return { error: "Choose a screener" };
  return attempt(candidateId, () => assignScreener(candidateId, userId, actorName(v)), "Screener assigned");
}

export async function releaseAction(candidateId: string, _p: Result): Promise<Result> {
  const v = await requireCandidateManager(candidateId);
  return attempt(candidateId, () => releaseToScreener(candidateId, actorName(v)), "Released to the screener");
}

export async function overrideScreeningAction(candidateId: string, _p: Result, fd: FormData): Promise<Result> {
  const v = await requireCandidateManager(candidateId);
  const decision = fd.get("decision");
  if (decision !== "interview" && decision !== "reject") return { error: "Choose interview or reject" };
  return attempt(candidateId, () => overrideScreeningDecision(v, candidateId, decision, String(fd.get("reason") ?? "")), "Decision overridden");
}

export async function reopenScoreAction(candidateId: string, scoreId: string, _p: Result, fd: FormData): Promise<Result> {
  const v = await requireKat();
  const s = await db.score.findUnique({ where: { id: scoreId } });
  if (s?.candidateId !== candidateId) return { error: "Score not found" };
  return attempt(candidateId, () => reopenScore(v, scoreId, String(fd.get("reason") ?? "")), "Score reopened");
}

export async function sendTemplateAction(candidateId: string, _p: Result, fd: FormData): Promise<Result> {
  await requireCandidateManager(candidateId);
  const template = String(fd.get("template") ?? "");
  if (!template.startsWith("custom_") || isBuiltIn(template)) return { error: "Choose one of your templates" };
  return attempt(candidateId, async () => {
    const e = await sendNow({ candidateId, template: template as `custom_${string}` });
    if (e.status !== "sent") throw new Error(`Email ${e.status}${e.error ? `: ${e.error}` : ""}`);
  }, "Email sent");
}
