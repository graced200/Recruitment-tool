"use server";

import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth/current";
import {
  confirmAutoRejections, decideHeld, manualCheck, progressCandidate, recordRound2, rejectCandidate, setCandidateOutcome,
} from "@/lib/pipeline";
import {
  assignSlot, flagConflict, redactEverywhere, releaseScores, releaseToScreener, reopenScore, saveRedaction, saveScore, type ScoreItem,
} from "@/lib/screening";
import { confirmMovedToSafeHR, offerDeclined } from "@/lib/retention";
import { ukLocalToInstant } from "@/lib/dates";
import { scheduleInterview } from "@/lib/interviews";
import type { ActionResult } from "../ActionForm";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

async function run(jobId: string, fn: () => Promise<unknown>, ok: string): Promise<ActionResult> {
  try {
    await fn();
    revalidatePath(`/jobs/${jobId}`, "layout");
    return { ok };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export async function batchConfirmAction(jobId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const confirm: string[] = [];
  const overturn: string[] = [];
  for (const [k, val] of fd.entries()) {
    if (!k.startsWith("d_")) continue;
    if (val === "confirm") confirm.push(k.slice(2));
    if (val === "overturn") overturn.push(k.slice(2));
  }
  if (!confirm.length && !overturn.length) return { error: "Choose confirm or overturn for at least one candidate" };
  let msg = "";
  const r = await run(jobId, async () => {
    const out = await confirmAutoRejections(v, jobId, confirm, overturn);
    msg = `${out.confirmed} rejection${out.confirmed === 1 ? "" : "s"} confirmed and emailed; ${out.overturned} overturned`;
  }, "");
  return r?.error ? r : { ok: msg };
}

export async function heldAction(jobId: string, candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const decision = s(fd, "decision");
  if (decision !== "pass" && decision !== "reject") return { error: "Choose pass or reject" };
  return run(jobId, () => decideHeld(v, candidateId, decision, s(fd, "reason")), decision === "pass" ? "Moved to manual check" : "Rejected and emailed");
}

export async function manualCheckAction(jobId: string, candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const checks: Record<string, "ok" | "issue"> = {};
  for (const [k, val] of fd.entries()) if (k.startsWith("chk_") && (val === "ok" || val === "issue")) checks[k.slice(4)] = val;
  const decision = s(fd, "decision");
  if (decision !== "pass" && decision !== "reject") return { error: "Choose pass or reject" };
  return run(jobId, () => manualCheck(v, candidateId, { checks, decision, reason: s(fd, "reason") }), decision === "pass" ? "Passed: moved to the next stage" : "Rejected and emailed");
}

export async function progressAction(jobId: string, candidateId: string, _p: ActionResult): Promise<ActionResult> {
  const v = await requireViewer();
  return run(jobId, () => progressCandidate(v, candidateId), "Moved to the next stage");
}

export async function rejectAction(jobId: string, candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  return run(jobId, () => rejectCandidate(v, candidateId, s(fd, "reason"), { feedback: s(fd, "feedback") }), "Rejected; email sent");
}

export async function outcomeAction(jobId: string, candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const o = s(fd, "outcome");
  if (o !== "withdrawn" && o !== "on_hold" && o !== "active") return { error: "Choose a status" };
  return run(jobId, () => setCandidateOutcome(v, candidateId, o, s(fd, "reason")), "Status updated");
}

export async function assignAction(jobId: string, candidateId: string, slot: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  return run(jobId, () => assignSlot(v, candidateId, slot, fd.getAll("userId").map(String)), "Saved");
}

export async function releaseRedactedAction(jobId: string, candidateId: string, _p: ActionResult): Promise<ActionResult> {
  const v = await requireViewer();
  return run(jobId, () => releaseToScreener(v, candidateId), "Released to the screener");
}

export async function saveRedactionAction(jobId: string, candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const answers: Record<string, string> = {};
  for (const [k, val] of fd.entries()) if (k.startsWith("answer_")) answers[k.slice(7)] = String(val);
  return run(jobId, () => saveRedaction(v, candidateId, s(fd, "cv"), answers), "Redacted copy saved");
}

export async function redactPhraseAction(jobId: string, candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const phrase = s(fd, "phrase").trim();
  return run(jobId, () => redactEverywhere(v, candidateId, phrase ? [phrase] : []), phrase ? `Redacted "${phrase}"` : "Redacted identifying details in the answers");
}

export async function round2DateAction(jobId: string, candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const d = s(fd, "date");
  const t = s(fd, "time") || "09:00";
  return run(jobId, () => recordRound2(v, candidateId, d ? ukLocalToInstant(d, t) : null), "Round 2 date saved");
}

export async function releaseScoresAction(jobId: string, stageKey: string, _p: ActionResult): Promise<ActionResult> {
  const v = await requireViewer();
  return run(jobId, () => releaseScores(v, jobId, stageKey), "Scores released to everyone");
}

export async function reopenAction(jobId: string, scoreId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  return run(jobId, () => reopenScore(v, scoreId, s(fd, "reason")), "Score reopened");
}

export async function offerAction(jobId: string, candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const what = s(fd, "what");
  if (what === "declined") return run(jobId, () => offerDeclined(v, candidateId), "Recorded: offer declined");
  if (what === "safehr") return run(jobId, () => confirmMovedToSafeHR(v, candidateId), "Moved to SafeHR; deleted from this tool");
  return { error: "Choose an action" };
}

export async function scoreAction(
  jobId: string,
  candidateId: string,
  input: { items: ScoreItem[]; overallComment: string; decision: string; submit: boolean },
): Promise<ActionResult> {
  const v = await requireViewer();
  return run(jobId, () => saveScore(v, candidateId, input), input.submit ? "Submitted" : "Draft saved");
}

export async function conflictAction(jobId: string, candidateId: string, note: string): Promise<ActionResult> {
  const v = await requireViewer();
  return run(jobId, () => flagConflict(v, candidateId, note), "Conflict flagged. Kat has been told and will reassign this candidate");
}

export async function scheduleInterviewAction(jobId: string, candidateId: string, _p: ActionResult, fd: FormData): Promise<ActionResult> {
  const v = await requireViewer();
  const slot = s(fd, "slot");
  if (!slot) return { error: "Choose a time when everyone is free" };
  let summary = "";
  const r = await run(jobId, async () => {
    const e = await scheduleInterview(v, candidateId, {
      templateKey: s(fd, "template"),
      start: new Date(slot),
      durationMin: Number(s(fd, "dur")),
      location: s(fd, "location"),
      inviteeIds: fd.getAll("with").map(String),
      bookOverClashes: s(fd, "bookOverClashes") === "yes",
      subject: fd.get("subject") === null ? undefined : s(fd, "subject"),
      body: fd.get("body") === null ? undefined : String(fd.get("body")),
    });
    summary = `Invite sent to the candidate and calendar invites to the interviewers (${e.toAddress})`;
  }, "");
  return r?.error ? r : { ok: summary };
}
