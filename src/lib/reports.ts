// Pipeline reports per job (Kat and the job's hiring manager) and the equal opportunities
// section (Kat only). Built from stage history, so totals survive anonymisation.
import { db } from "./db";
import { EO_QUESTIONS } from "./formOptions";
import { parseStages, pipelineStages } from "./stages";

export type PipelineReport = {
  stages: { key: string; name: string; reached: number; current: number; passRate: number | null; avgDays: number | null }[];
  outcomes: Record<string, number>;
  prescreenReasons: { reason: string; count: number }[];
  total: number;
};

const DAY = 24 * 3600_000;

export async function pipelineReport(jobId: string, now = new Date()): Promise<PipelineReport> {
  const job = await db.role.findUniqueOrThrow({ where: { id: jobId } });
  const stages = pipelineStages(parseStages(job.stagesJson));
  const cands = await db.candidate.findMany({ where: { roleId: jobId }, include: { history: true } });

  const rows = stages.map((s, i) => {
    const reached = cands.filter((c) => c.history.some((h) => h.stage === s.key)).length;
    const current = cands.filter((c) => c.stage === s.key && (c.outcome === "active" || c.outcome === "on_hold")).length;
    const nextKey = stages[i + 1]?.key;
    const reachedNext = nextKey ? cands.filter((c) => c.history.some((h) => h.stage === nextKey)).length : null;
    const durations = cands.flatMap((c) => c.history.filter((h) => h.stage === s.key).map((h) => ((h.leftAt ?? now).getTime() - h.enteredAt.getTime()) / DAY));
    return {
      key: s.key, name: s.name, reached, current,
      passRate: reachedNext !== null && reached > 0 ? reachedNext / reached : null,
      avgDays: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    };
  });

  const outcomes: Record<string, number> = {};
  for (const c of cands) outcomes[c.outcome] = (outcomes[c.outcome] ?? 0) + 1;

  const reasons: Record<string, number> = {};
  for (const c of cands) {
    if (c.anonymisedAt) continue;
    for (const ch of JSON.parse(c.prescreenChecks || "[]") as { label: string; result: string }[]) {
      if (ch.result === "reject") reasons[ch.label] = (reasons[ch.label] ?? 0) + 1;
    }
  }
  return {
    stages: rows,
    outcomes,
    prescreenReasons: Object.entries(reasons).map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
    total: cands.length,
  };
}

/** Headline counts anyone can see in All and Pre-screening. */
export async function headlineCounts(jobId: string) {
  const r = await pipelineReport(jobId);
  const pre = await db.candidate.groupBy({ by: ["prescreenState"], where: { roleId: jobId }, _count: true });
  const n = (s: string) => pre.find((p) => p.prescreenState === s)?._count ?? 0;
  return {
    applied: r.total,
    passed: n("passed"),
    rejected: n("rejected"),
    inProgress: n("pending_auto_reject") + n("held") + n("awaiting_manual"),
    reasons: r.prescreenReasons,
  };
}

/** Equal opportunities breakdown by stage reached (Kat only). Groups under 5 are suppressed. */
export async function eoReport(jobId: string) {
  const job = await db.role.findUniqueOrThrow({ where: { id: jobId } });
  const stages = pipelineStages(parseStages(job.stagesJson));
  const cands = await db.candidate.findMany({ where: { roleId: jobId, eoRef: { not: null } }, include: { history: true } });
  const eos = await db.equalOpportunities.findMany({ where: { ref: { in: cands.map((c) => c.eoRef!) } } });
  const answers = new Map(eos.map((e) => [e.ref, JSON.parse(e.answersJson) as Record<string, string>]));
  const totalApplicants = await db.candidate.count({ where: { roleId: jobId } });
  return {
    responded: cands.length,
    totalApplicants,
    questions: EO_QUESTIONS.map((q) => ({
      id: q.id,
      label: q.label,
      rows: q.options.map((opt) => ({
        option: opt,
        byStage: stages.map((s) => {
          const n = cands.filter((c) => answers.get(c.eoRef!)?.[q.id] === opt && c.history.some((h) => h.stage === s.key)).length;
          return { stage: s.name, count: n };
        }),
      })),
    })),
    stageNames: stages.map((s) => s.name),
    suppressBelow: 5,
  };
}
