import type { CheckResult } from "@/lib/prescreen";
import { OUTCOME_LABEL, PRESCREEN_STATE_LABEL } from "@/lib/stages";
import { decisionLabel } from "@/lib/criteria";

const LABEL: Record<CheckResult, string> = { pass: "Pass", reject: "Fail", review: "Review", "n/a": "N/A" };

export function ResultPill({ result, label }: { result: CheckResult; label?: string }) {
  return <span className={`pill ${result === "n/a" ? "na" : result}`}>{label ?? LABEL[result]}</span>;
}

export function OutcomePill({ outcome }: { outcome: string }) {
  const cls = outcome === "active" ? "pass" : outcome === "on_hold" ? "review" : outcome === "rejected" ? "reject" : "na";
  return <span className={`pill ${cls}`}>{OUTCOME_LABEL[outcome] ?? outcome}</span>;
}

export function PrescreenPill({ state }: { state: string }) {
  const cls = state === "passed" ? "pass" : state === "rejected" || state === "pending_auto_reject" ? "reject" : "review";
  return <span className={`pill ${cls}`}>{PRESCREEN_STATE_LABEL[state] ?? state}</span>;
}

export function DecisionPill({ decision }: { decision: string | null }) {
  const cls = decision === "strong_recommend" ? "pass" : decision === "recommend" ? "neutral" : decision === "reject" ? "reject" : "na";
  return <span className={`pill ${cls}`}>{decisionLabel(decision)}</span>;
}

export function EmailStatusPill({ status }: { status: string }) {
  const cls = status === "sent" || status === "received" ? "pass" : status === "scheduled" ? "review" : status === "cancelled" ? "na" : "reject";
  return <span className={`pill ${cls}`}>{status[0].toUpperCase() + status.slice(1)}</span>;
}

export function JobStatusPill({ status }: { status: string }) {
  const cls = status === "Open" ? "pass" : status === "Interviewing" ? "neutral" : status === "Closed" ? "na" : "review";
  return <span className={`pill ${cls}`}>{status}</span>;
}
