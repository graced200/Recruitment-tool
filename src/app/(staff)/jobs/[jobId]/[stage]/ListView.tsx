import Link from "next/link";
import { db } from "@/lib/db";
import { isJobManager, showName, type Viewer } from "@/lib/access";
import { formatUkDateTime } from "@/lib/dates";
import { candidateLabel, nextStage, type Stage } from "@/lib/stages";
import { ActionForm } from "../../../ActionForm";
import { OutcomePill } from "../../../ui";
import { offerAction, outcomeAction, progressAction, rejectAction } from "../../actions";

/** Offer and other simple stages: a list, with Progress / Reject for Kat and the hiring manager. */
export default async function ListView({ v, job, stages, stage }: { v: Viewer; job: { id: string }; stages: Stage[]; stage: Stage }) {
  const manager = isJobManager(v, job.id);
  const cands = await db.candidate.findMany({
    where: { roleId: job.id, stage: stage.key, outcome: { in: ["active", "on_hold"] }, anonymisedAt: null },
    orderBy: { stageEnteredAt: "asc" },
  });
  const next = nextStage(stages, stage.key);
  return (
    <div className="card" style={{ padding: 0 }}>
      {stage.kind === "offer" && <p className="small muted" style={{ padding: "12px 16px 0" }}>Offers are made outside the tool (offer letters go through SafeHR). This is a simple list for now.</p>}
      {cands.length === 0 ? <p className="muted" style={{ padding: 16 }}>Nobody at this stage.</p> : (
        <table>
          <thead><tr><th>Candidate</th><th>Since</th><th>Status</th>{manager && <th style={{ width: 420 }}></th>}</tr></thead>
          <tbody>
            {cands.map((c) => (
              <tr key={c.id}>
                <td>{manager ? <Link href={`/hr/candidates/${c.id}`}>{c.firstName} {c.lastName}</Link> : showName(v, job.id, stages, c.stage) ? `${c.firstName} ${c.lastName}` : candidateLabel(c.number)}</td>
                <td className="small">{formatUkDateTime(c.stageEnteredAt)}</td>
                <td><OutcomePill outcome={c.outcome} /></td>
                {manager && (
                  <td>
                    {stage.kind === "offer" ? (
                      <ActionForm action={offerAction.bind(null, job.id, c.id)} submit="Save" secondary confirm="Are you sure? Moving to SafeHR deletes the candidate from this tool.">
                        <div className="row" style={{ marginBottom: 6 }}>
                          <select name="what" defaultValue="">
                            <option value="">Offer outcome…</option>
                            <option value="declined">Offer declined</option>
                            <option value="safehr">Exported and moved to SafeHR (deletes here)</option>
                          </select>
                          <a className="small" href={`/hr/candidates/${c.id}/export`}>Export first</a>
                        </div>
                      </ActionForm>
                    ) : (
                      <div className="row">
                        {next && c.outcome === "active" && <ActionForm action={progressAction.bind(null, job.id, c.id)} submit={`To ${next.name}`} secondary />}
                        {c.outcome === "active" && (
                          <ActionForm action={rejectAction.bind(null, job.id, c.id)} submit="Reject" secondary confirm="Reject this candidate?">
                            <input name="reason" type="text" placeholder="Reason" style={{ maxWidth: 160, marginBottom: 6 }} />
                          </ActionForm>
                        )}
                        <ActionForm action={outcomeAction.bind(null, job.id, c.id)} submit="Set" secondary>
                          <select name="outcome" defaultValue="" style={{ marginBottom: 6 }}>
                            <option value="">Status…</option>
                            <option value="withdrawn">Withdrawn</option>
                            {c.outcome === "active" ? <option value="on_hold">On hold</option> : <option value="active">Resume</option>}
                          </select>
                        </ActionForm>
                      </div>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
