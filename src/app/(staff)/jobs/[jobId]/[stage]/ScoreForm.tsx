"use client";

import { useState, useTransition } from "react";
import type { Band, Criterion } from "@/lib/criteria";
import { conflictAction, scoreAction } from "../../actions";

type Initial = {
  items: Record<string, { value: number | null; comment: string }>;
  overallComment: string;
  decision: string;
};

/** Every scoring section: criteria with descriptors, guidance bands, decision, comments, conflict flag. */
export default function ScoreForm({
  jobId, candidateId, criteria, bands, initial, reopened,
}: {
  jobId: string; candidateId: string; criteria: Criterion[]; bands: Band[] | null; initial: Initial; reopened: boolean;
}) {
  const [items, setItems] = useState(initial.items);
  const [overall, setOverall] = useState(initial.overallComment);
  const [decision, setDecision] = useState(initial.decision);
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | null>(null);
  const [pending, start] = useTransition();

  const total = criteria.reduce((a, c) => a + (items[c.id]?.value ?? 0), 0);
  const max = criteria.reduce((a, c) => a + c.max, 0);
  const complete = criteria.every((c) => items[c.id]?.value);
  const set = (id: string, patch: Partial<{ value: number | null; comment: string }>) =>
    setItems((s) => ({ ...s, [id]: { value: s[id]?.value ?? null, comment: s[id]?.comment ?? "", ...patch } }));
  const guidance = bands && complete ? bands.find((b) => total >= b.min)?.label : null;

  function save(submit: boolean) {
    if (submit && !confirm("Submit your score? It locks once submitted, and only Kat can reopen it.")) return;
    start(async () => {
      setMsg(await scoreAction(jobId, candidateId, {
        items: criteria.map((c) => ({ criterionId: c.id, value: items[c.id]?.value ?? null, comment: items[c.id]?.comment })),
        overallComment: overall, decision, submit,
      }));
    });
  }

  function conflict() {
    const note = prompt("Flag a conflict of interest? You'll stop scoring this candidate and Kat will reassign them.\n\nOptional note for Kat:");
    if (note === null) return;
    start(async () => setMsg(await conflictAction(jobId, candidateId, note)));
  }

  let group = "";
  return (
    <div>
      {reopened && <div className="notice" style={{ marginBottom: 12 }}>Kat has reopened this score. Update it and submit again.</div>}
      {criteria.map((c) => {
        const header = c.group && c.group !== group ? (group = c.group) : null;
        const value = items[c.id]?.value ?? null;
        return (
          <div key={c.id}>
            {header && <h3>{header}</h3>}
            <div className="field" style={{ borderTop: "1px solid var(--line)", paddingTop: 10 }}>
              <label>{c.name} <span className="opt">(1–{c.max})</span></label>
              {c.help && <div className="small muted" style={{ marginBottom: 4 }}>{c.help}</div>}
              {Array.from({ length: c.max }, (_, i) => i + 1).map((n) => (
                <label key={n} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontWeight: 400, margin: "4px 0", cursor: "pointer" }}>
                  <input type="radio" name={c.id} checked={value === n} onChange={() => set(c.id, { value: n })} style={{ marginTop: 3 }} />
                  <span><strong>{n}</strong> <span className="small">{c.descriptors[String(n)]}</span></span>
                </label>
              ))}
              <input type="text" placeholder="Comment on this criterion (optional)" value={items[c.id]?.comment ?? ""} onChange={(e) => set(c.id, { comment: e.target.value })} style={{ marginTop: 4 }} />
            </div>
          </div>
        );
      })}
      <div className="spread" style={{ margin: "8px 0 12px", borderTop: "1px solid var(--line)", paddingTop: 10 }}>
        <strong>Total: {total} / {max}</strong>
        <span className="small muted">{complete ? (guidance ? `Guidance band: ${guidance}` : "All criteria scored") : `${criteria.filter((c) => !items[c.id]?.value).length} still to score`}</span>
      </div>
      {bands && (
        <p className="small muted" style={{ marginTop: 0 }}>
          Guidance only: {bands.filter((b) => b.min > 0).map((b) => `${b.label} ${b.min}+`).join(", ")}. You choose the decision.
        </p>
      )}
      <div className="field">
        <label>Your decision</label>
        <div className="choice">
          {[["reject", "Reject"], ["recommend", "Recommend"], ["strong_recommend", "Strong recommend"]].map(([val, label]) => (
            <label key={val}><input type="radio" name="decision" checked={decision === val} onChange={() => setDecision(val)} /> {label}</label>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="overall">Comments</label>
        <textarea id="overall" rows={4} value={overall} onChange={(e) => setOverall(e.target.value)} />
        <div className="note-sar">Comments are stored as written. Candidates can request a copy of everything held on them, including comments.</div>
      </div>
      <div className="row">
        <button className="btn" disabled={pending || !complete || !decision} onClick={() => save(true)}>Submit score</button>
        <button className="btn secondary" disabled={pending} onClick={() => save(false)}>Save draft</button>
        <button className="btn secondary" disabled={pending} onClick={conflict} style={{ marginLeft: "auto" }}>Flag conflict of interest</button>
      </div>
      {msg?.ok && <p className="notice ok">{msg.ok}</p>}
      {msg?.error && <p className="notice">{msg.error}</p>}
    </div>
  );
}
