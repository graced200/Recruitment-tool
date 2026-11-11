import Link from "next/link";
import { notFound } from "next/navigation";
import { requireViewer } from "@/lib/auth/current";
import { screenerView } from "@/lib/screening";
import { formatUkDateTime } from "@/lib/dates";
import ScoreForm from "./ScoreForm";

export const dynamic = "force-dynamic";

export default async function ScreenCandidate({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer();
  const view = await screenerView(v, id);
  // Not assigned, not released, another role, or rejected at pre-screen: indistinguishable from "doesn't exist".
  if (!view) notFound();
  const items = view.score ? (JSON.parse(view.score.itemsJson) as { criterionId: string; value: number | null; comment?: string }[]) : [];

  return (
    <div className="wrap">
      <p className="small"><Link href="/screen">← My screening</Link></p>
      <h1>Candidate {view.ref}</h1>
      <p className="muted">{view.roleTitle} · CV screening</p>

      <div className="grid2" style={{ alignItems: "start" }}>
        <div>
          <div className="card">
            <h2>Redacted CV</h2>
            <pre className="mail" style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 13, maxHeight: 640, overflow: "auto" }}>{view.redactedCv}</pre>
          </div>
          <div className="card">
            <h2>Written answers</h2>
            {view.questions.map((q, i) => (
              <div key={q.id}>
                <h3>{i + 1}. {q.text}</h3>
                <p style={{ whiteSpace: "pre-wrap" }}>{q.answer}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="card" style={{ position: "sticky", top: 16 }}>
          <h2>Your score</h2>
          {view.score?.submittedAt ? (
            <>
              <p>
                Submitted {formatUkDateTime(view.score.submittedAt)}: <strong>{view.score.total} / {view.score.maxTotal}</strong>,
                {" "}{view.score.decision === "interview" ? "interview" : "reject"}.
              </p>
              <p className="small muted">Your score is locked. If something needs changing, ask Kat to reopen it.</p>
              <table>
                <tbody>
                  {view.criteria.map((cr) => {
                    const it = items.find((i) => i.criterionId === cr.id);
                    return <tr key={cr.id}><td>{cr.name}</td><td>{it?.value} / {cr.max}</td><td className="small">{it?.comment}</td></tr>;
                  })}
                </tbody>
              </table>
            </>
          ) : (
            <ScoreForm
              candidateId={id}
              criteria={view.criteria}
              initial={{
                items: Object.fromEntries(items.map((i) => [i.criterionId, { value: i.value, comment: i.comment ?? "" }])),
                overallComment: view.score?.overallComment ?? "",
                decision: view.score?.decision ?? "",
              }}
              reopened={!!view.score?.reopenedAt}
            />
          )}
        </div>
      </div>
    </div>
  );
}
