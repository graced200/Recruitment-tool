import type { CheckResult } from "@/lib/prescreen";

const LABEL: Record<CheckResult, string> = { pass: "Pass", reject: "Auto-reject", review: "Review", "n/a": "N/A" };

export function ResultPill({ result, label }: { result: CheckResult; label?: string }) {
  return <span className={`pill ${result === "n/a" ? "na" : result}`}>{label ?? LABEL[result]}</span>;
}

export function StatusPill({ status, stage }: { status: string; stage?: string | null }) {
  const cls =
    status === "Rejected" || status.startsWith("Withdrawn") ? "reject"
    : status === "Held for review" ? "review"
    : status === "Pre-screen passed" || status === "Offer made" ? "pass"
    : "neutral";
  return <span className={`pill ${cls}`}>{status}{stage ? ` (${stage})` : ""}</span>;
}

export function EmailStatusPill({ status }: { status: string }) {
  const cls = status === "sent" ? "pass" : status === "scheduled" ? "review" : status === "cancelled" ? "na" : "reject";
  return <span className={`pill ${cls}`}>{status[0].toUpperCase() + status.slice(1)}</span>;
}
