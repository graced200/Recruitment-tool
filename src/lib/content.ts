// Editable text held in the database, so final wording can be dropped in without a code change.
import { db } from "./db";
import { audit } from "./audit";

export const CONTENT_DEFAULTS: Record<string, { label: string; value: string }> = {
  privacyNotice: {
    label: "Candidate privacy notice",
    value: `PLACEHOLDER: the final candidate privacy notice is being drafted with Kat.

STL Partners is the controller of the personal data you give us in this application. [Privacy Officer contact details.]

What we collect and why: your contact details, education, eligibility, CV and written answers, so we can assess your application. Our legal basis is our legitimate interests as an employer.

Automated checks: some eligibility checks (for example right to work and degree grade) are automated. A member of our team reviews every automated rejection before it is confirmed, and you can ask for a person to review any decision.

Who sees it: only the STL staff involved in recruiting for this role, and our hosting provider. Your data is stored in the UK and is not transferred outside the UK.

How long we keep it: if you are unsuccessful, we delete your data 6 months after the decision.

Your rights: you can ask for a copy of everything we hold about you, including assessors' comments, and ask us to correct or delete it.`,
  },
  eoStatement: {
    label: "Equal opportunities statement",
    value:
      "These questions are optional and you can answer \"Prefer not to say\". We use your answers only to monitor equal opportunities. They are stored separately from your application and are never seen by anyone screening, interviewing or managing recruitment for this role.",
  },
};

export async function getContent(key: string): Promise<string> {
  const row = await db.content.findUnique({ where: { key } });
  return row?.value ?? CONTENT_DEFAULTS[key]?.value ?? "";
}

export async function setContent(key: string, value: string, actor: string) {
  if (!CONTENT_DEFAULTS[key]) throw new Error("Unknown content");
  await db.content.upsert({ where: { key }, create: { key, value, updatedBy: actor }, update: { value, updatedBy: actor } });
  await audit("update_content", { actor, detail: CONTENT_DEFAULTS[key].label });
}
