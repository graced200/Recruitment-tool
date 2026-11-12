import { requireHrInformation } from "@/lib/auth/current";
import { CONTENT_DEFAULTS, getContent } from "@/lib/content";
import { ActionForm } from "../../ActionForm";
import { contentAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function Content() {
  await requireHrInformation();
  const entries = await Promise.all(Object.entries(CONTENT_DEFAULTS).map(async ([key, d]) => ({ key, label: d.label, value: await getContent(key) })));
  return (
    <>
      <p className="muted">Shown on every application form before the candidate submits. Paste the final wording here when it&apos;s agreed: no code change needed.</p>
      {entries.map((e) => (
        <div className="card" key={e.key}>
          <h2>{e.label}</h2>
          <ActionForm action={contentAction.bind(null, e.key)} submit="Save">
            <div className="field"><textarea name="value" rows={e.key === "privacyNotice" ? 18 : 5} defaultValue={e.value} /></div>
          </ActionForm>
        </div>
      ))}
    </>
  );
}
