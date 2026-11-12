"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { submitAction } from "./actions";
import type { WrittenQuestion } from "@/lib/settings";
import { countWords } from "@/lib/wordcount";
import {
  CV_ACCEPT, CV_MAX_BYTES, EO_QUESTIONS, FIRST_DEGREE_GRADES, MASTERS_GRADES, SOURCE_OPTIONS,
} from "@/lib/formOptions";

type Props = { slug: string; questions: WrittenQuestion[]; universities: string[]; privacyNotice: string; eoStatement: string };

function nextMonths(n: number): { value: string; label: string }[] {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    return {
      value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
    };
  });
}

export default function ApplicationForm({ slug, questions, universities, privacyNotice, eoStatement }: Props) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const [v, setV] = useState<Record<string, string>>({});
  const set = (k: string) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const local: Record<string, string> = {};
    questions.forEach((q, i) => {
      const n = countWords(v[`answer_${q.id}`] ?? "");
      if (n < q.minWords || n > q.maxWords) local[`answers.${q.id}`] = `Question ${i + 1} must be ${q.minWords}–${q.maxWords} words`;
    });
    const file = fd.get("cv");
    if (file instanceof File && file.size > CV_MAX_BYTES) local.cv = "Your CV must be 5MB or smaller";
    if (Object.keys(local).length) {
      setErrors(local);
      scrollToFirstError();
      return;
    }
    startTransition(async () => {
      const res = await submitAction(slug, null, fd);
      if (res?.errors) {
        setErrors(res.errors);
        scrollToFirstError();
      }
    });
  }

  const err = (k: string) => (errors[k] ? <div className="err">{errors[k]}</div> : null);

  return (
    <form onSubmit={onSubmit} noValidate>
      {errors.form && <div className="notice" style={{ marginBottom: 16 }}>{errors.form}</div>}
      {Object.keys(errors).length > 0 && !errors.form && (
        <div className="notice" style={{ marginBottom: 16 }}>Please check the highlighted fields.</div>
      )}

      <section className="card">
        <h2>About you</h2>
        <div className="grid2">
          <F e={errors} k="firstName" label="First name"><input id="firstName" name="firstName" type="text" autoComplete="given-name" value={v.firstName ?? ""} onChange={set("firstName")} /></F>
          <F e={errors} k="lastName" label="Last name"><input id="lastName" name="lastName" type="text" autoComplete="family-name" value={v.lastName ?? ""} onChange={set("lastName")} /></F>
          <F e={errors} k="email" label="Email"><input id="email" name="email" type="email" autoComplete="email" value={v.email ?? ""} onChange={set("email")} /></F>
          <F e={errors} k="phone" label="Phone"><input id="phone" name="phone" type="tel" autoComplete="tel" value={v.phone ?? ""} onChange={set("phone")} /></F>
        </div>
        <F e={errors} k="linkedIn" label="LinkedIn profile" optional><input id="linkedIn" name="linkedIn" type="url" value={v.linkedIn ?? ""} onChange={set("linkedIn")} /></F>
        <F e={errors} k="source" label="How did you hear about the role?">
          <select id="source" name="source" value={v.source ?? ""} onChange={set("source")}>
            <option value="">Choose…</option>
            {SOURCE_OPTIONS.map((s) => <option key={s}>{s}</option>)}
          </select>
        </F>
        {v.source === "Other" && (
          <F e={errors} k="sourceOther" label="Where did you hear about it?"><input id="sourceOther" name="sourceOther" type="text" value={v.sourceOther ?? ""} onChange={set("sourceOther")} /></F>
        )}
      </section>

      <section className="card">
        <h2>Eligibility</h2>
        <F e={errors} k="rightToWork" label="Do you have the right to work in the UK?"><YesNo name="rightToWork" value={v.rightToWork} onChange={set("rightToWork")} /></F>
        {v.rightToWork === "yes" && (
          <F e={errors} k="needsSponsorship" label="Will you need visa sponsorship, now or in the future?"><YesNo name="needsSponsorship" value={v.needsSponsorship} onChange={set("needsSponsorship")} /></F>
        )}
        <F e={errors} k="startMonth" label="When could you start?">
          <select id="startMonth" name="startMonth" value={v.startMonth ?? ""} onChange={set("startMonth")}>
            <option value="">Choose a month…</option>
            {nextMonths(24).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </F>
        <F e={errors} k="graduationMonth" label="When did you graduate, or when do you expect to? (first degree, or masters if later)">
          <input id="graduationMonth" name="graduationMonth" type="month" value={v.graduationMonth ?? ""} onChange={set("graduationMonth")} style={{ maxWidth: 220 }} />
        </F>
      </section>

      <datalist id="universities">{universities.map((u) => <option key={u} value={u} />)}</datalist>

      <section className="card">
        <h2>First degree</h2>
        <F e={errors} k="fdUniversity" label="University">
          <input id="fdUniversity" name="fdUniversity" type="text" list="universities" autoComplete="off" value={v.fdUniversity ?? ""} onChange={set("fdUniversity")} />
          <div className="small muted">Start typing to pick from the list, or type your university if it isn't there.</div>
        </F>
        <div className="grid2">
          <F e={errors} k="fdCountry" label="Country"><input id="fdCountry" name="fdCountry" type="text" value={v.fdCountry ?? ""} onChange={set("fdCountry")} /></F>
          <F e={errors} k="fdSubject" label="Subject"><input id="fdSubject" name="fdSubject" type="text" value={v.fdSubject ?? ""} onChange={set("fdSubject")} /></F>
          <F e={errors} k="fdGrade" label="Grade">
            <select id="fdGrade" name="fdGrade" value={v.fdGrade ?? ""} onChange={set("fdGrade")}>
              <option value="">Choose…</option>
              {FIRST_DEGREE_GRADES.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select>
          </F>
          <F e={errors} k="fdStatus" label="Achieved or predicted?">
            <div className="choice">
              {["achieved", "predicted"].map((x) => (
                <label key={x}><input type="radio" name="fdStatus" value={x} checked={v.fdStatus === x} onChange={set("fdStatus")} /> {x[0].toUpperCase() + x.slice(1)}</label>
              ))}
            </div>
          </F>
        </div>
        {v.fdGrade === "GPA" && (
          <div className="grid2">
            <F e={errors} k="fdGpaScore" label="GPA"><input id="fdGpaScore" name="fdGpaScore" type="number" step="0.01" min="0" value={v.fdGpaScore ?? ""} onChange={set("fdGpaScore")} /></F>
            <F e={errors} k="fdGpaScale" label="Out of"><input id="fdGpaScale" name="fdGpaScale" type="number" step="0.1" min="0" placeholder="4.0" value={v.fdGpaScale ?? ""} onChange={set("fdGpaScale")} /></F>
          </div>
        )}
        {v.fdGrade === "International" && (
          <F e={errors} k="fdInternationalGrade" label="Your grade"><input id="fdInternationalGrade" name="fdInternationalGrade" type="text" placeholder="For example 15.2/20" value={v.fdInternationalGrade ?? ""} onChange={set("fdInternationalGrade")} /></F>
        )}
      </section>

      <section className="card">
        <h2>Masters</h2>
        <F e={errors} k="hasMasters" label="Do you have, or are you studying for, a masters?"><YesNo name="hasMasters" value={v.hasMasters} onChange={set("hasMasters")} /></F>
        {v.hasMasters === "yes" && (
          <>
            <F e={errors} k="mUniversity" label="University"><input id="mUniversity" name="mUniversity" type="text" list="universities" autoComplete="off" value={v.mUniversity ?? ""} onChange={set("mUniversity")} /></F>
            <div className="grid2">
              <F e={errors} k="mSubject" label="Subject"><input id="mSubject" name="mSubject" type="text" value={v.mSubject ?? ""} onChange={set("mSubject")} /></F>
              <F e={errors} k="mGrade" label="Grade">
                <select id="mGrade" name="mGrade" value={v.mGrade ?? ""} onChange={set("mGrade")}>
                  <option value="">Choose…</option>
                  {MASTERS_GRADES.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
                </select>
              </F>
              <F e={errors} k="mPredicted" label="Achieved or predicted?">
                <div className="choice">
                  {["achieved", "predicted"].map((x) => (
                    <label key={x}><input type="radio" name="mPredicted" value={x} checked={v.mPredicted === x} onChange={set("mPredicted")} /> {x[0].toUpperCase() + x.slice(1)}</label>
                  ))}
                </div>
              </F>
            </div>
            {v.mGrade === "International" && (
              <F e={errors} k="mInternationalGrade" label="Your grade"><input id="mInternationalGrade" name="mInternationalGrade" type="text" value={v.mInternationalGrade ?? ""} onChange={set("mInternationalGrade")} /></F>
            )}
          </>
        )}
      </section>

      <section className="card">
        <h2>CV</h2>
        <F e={errors} k="cv" label="Upload your CV">
          <input id="cv" name="cv" type="file" accept={CV_ACCEPT} />
          <div className="small muted">PDF or Word, up to 5MB and no more than 2 pages.</div>
        </F>
      </section>

      <section className="card">
        <h2>Written questions</h2>
        {questions.map((q, i) => {
          const k = `answer_${q.id}`;
          const n = countWords(v[k] ?? "");
          const ok = n >= q.minWords && n <= q.maxWords;
          return (
            <F e={errors} key={q.id} k={`answers.${q.id}`} label={`${i + 1}. ${q.text} (${q.minWords}–${q.maxWords} words)`}>
              <textarea id={`answers.${q.id}`} name={k} rows={10} value={v[k] ?? ""} onChange={set(k)} />
              <div className={`count ${n === 0 ? "" : ok ? "good" : "bad"}`}>
                {n} words {n > 0 && !ok && (n < q.minWords ? `· ${q.minWords - n} more needed` : `· ${n - q.maxWords} over the limit`)}
              </div>
            </F>
          );
        })}
      </section>

      <section className="card">
        <h2>Adjustments <span className="opt" style={{ fontSize: 15 }}>(optional)</span></h2>
        <F e={errors} k="adjustments" label="Is there anything we can do to make the process work better for you?" optional>
          <textarea id="adjustments" name="adjustments" rows={3} value={v.adjustments ?? ""} onChange={set("adjustments")} />
        </F>
      </section>

      <section className="card">
        <h2>Equal opportunities <span className="opt" style={{ fontSize: 15 }}>(optional)</span></h2>
        <p className="small muted" style={{ whiteSpace: "pre-wrap" }}>{eoStatement}</p>
        <div className={`field check`}>
          <label>
            <input type="checkbox" name="eoConsent" checked={v.eoConsent === "on"} onChange={(e) => setV((s) => ({ ...s, eoConsent: e.target.checked ? "on" : "" }))} />{" "}
            I consent to STL Partners using my answers below for equal opportunities monitoring only.
          </label>
          <div className="small muted">Without this consent, any answers below are not saved.</div>
        </div>
        <div className="grid2" style={v.eoConsent === "on" ? undefined : { opacity: 0.5 }}>
          {EO_QUESTIONS.map((q) => (
            <F e={errors} key={q.id} k={`eo.${q.id}`} label={q.label} optional>
              <select id={`eo.${q.id}`} name={`eo_${q.id}`} value={v[`eo_${q.id}`] ?? ""} onChange={set(`eo_${q.id}`)}>
                <option value="">—</option>
                {q.options.map((o) => <option key={o}>{o}</option>)}
              </select>
            </F>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Privacy notice and declarations</h2>
        <div className="mail small" style={{ whiteSpace: "pre-wrap", maxHeight: 260, overflow: "auto", background: "var(--bg)", padding: 12, borderRadius: 6, marginBottom: 12 }}>{privacyNotice}</div>
        <div className={`field check${errors.declAccurate ? " has-err" : ""}`} data-err={errors.declAccurate ? "1" : undefined}>
          <label><input type="checkbox" name="declAccurate" /> The information I have given is accurate and complete.</label>
          {err("declAccurate")}
        </div>
        <div className={`field check${errors.declPrivacy ? " has-err" : ""}`} data-err={errors.declPrivacy ? "1" : undefined}>
          <label>
            <input type="checkbox" name="declPrivacy" /> I have read the candidate privacy notice above and agree to STL Partners processing my application data as it describes.
          </label>
          {err("declPrivacy")}
        </div>
        <button className="btn" type="submit" disabled={pending}>{pending ? "Submitting…" : "Submit application"}</button>
      </section>
    </form>
  );
}

// Defined outside the form component so inputs keep focus between keystrokes.
function F({ e, k, label, optional, children }: { e: Record<string, string>; k: string; label: string; optional?: boolean; children: ReactNode }) {
  return (
    <div className={`field${e[k] ? " has-err" : ""}`} data-err={e[k] ? "1" : undefined}>
      <label htmlFor={k}>
        {label} {optional && <span className="opt">(optional)</span>}
      </label>
      {children}
      {e[k] && <div className="err">{e[k]}</div>}
    </div>
  );
}

function YesNo({ name, value, onChange }: { name: string; value?: string; onChange: (e: { target: { value: string } }) => void }) {
  return (
    <div className="choice">
      {["yes", "no"].map((x) => (
        <label key={x}>
          <input type="radio" name={name} value={x} checked={value === x} onChange={onChange} /> {x === "yes" ? "Yes" : "No"}
        </label>
      ))}
    </div>
  );
}

function scrollToFirstError() {
  requestAnimationFrame(() => {
    const el = document.querySelector("[data-err], .notice");
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}
