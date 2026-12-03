"use client";

import { useState } from "react";

export type InviteOption = { key: string; name: string; subject: string; body: string; files: string[] };

/**
 * The invite template picker plus the invite's wording, which the organiser can change for this
 * candidate before sending. The saved template itself is changed only from the job's Email templates.
 */
export function InviteWording({ options, initial, templatesPage, defaultLocation }: {
  options: InviteOption[]; initial: string; templatesPage: string; defaultLocation: string;
}) {
  const [key, setKey] = useState(initial);
  const current = options.find((o) => o.key === key) ?? options[0];
  const [subject, setSubject] = useState(current.subject);
  const [body, setBody] = useState(current.body);
  const edited = subject !== current.subject || body !== current.body;

  const choose = (k: string) => {
    if (edited && !window.confirm("Switch template? The changes you've made to this invite will be lost.")) return;
    const o = options.find((x) => x.key === k)!;
    setKey(k);
    setSubject(o.subject);
    setBody(o.body);
  };

  return (
    <div style={{ marginTop: 12 }}>
      <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
        <div className="field"><label>Invite template</label>
          <select name="template" value={key} onChange={(e) => choose(e.target.value)}>
            {options.map((o) => <option key={o.key} value={o.key}>{o.name}</option>)}
          </select>
        </div>
        <div className="field" style={{ flex: 1, minWidth: 240 }}><label>Location</label>
          <input name="location" type="text" defaultValue={defaultLocation} />
        </div>
      </div>

      <div style={{ border: "1px solid var(--line)", borderRadius: 6, padding: 12, marginBottom: 8 }}>
        <div className="spread" style={{ marginBottom: 6 }}>
          <strong>The invite email</strong>
          <span className="small">
            {edited && <><span className="pill review">Edited for this candidate</span>{" "}
              <button type="button" className="linklike" onClick={() => { setSubject(current.subject); setBody(current.body); }}>Undo changes</button> · </>}
            <a href={`${templatesPage}?template=${key}#template-${key}`} target="_blank" rel="noreferrer">Edit the saved template ↗</a>
          </span>
        </div>
        <p className="small muted" style={{ marginTop: 0 }}>
          Change anything you need before sending. Changes here apply to this candidate&apos;s invite only; to change it for
          everyone, edit the saved template. Words in double curly brackets are filled in when it sends: {"{{interviewDate}}"} and
          {" {{interviewTime}}"} from the time you pick, {"{{location}}"} from the Location box.
        </p>
        <div className="field"><label>Subject</label>
          <input name="subject" type="text" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div className="field" style={{ marginBottom: 4 }}><label>Message</label>
          <textarea name="body" rows={16} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          {current.files.length ? <>Attached: {current.files.join(", ")} (from the saved template).</> : <>No files attached. Attach files to the saved template.</>}
        </p>
      </div>
    </div>
  );
}
