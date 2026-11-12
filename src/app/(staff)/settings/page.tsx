import { db } from "@/lib/db";
import { requireViewer } from "@/lib/auth/current";
import { parsePersonalSettings } from "@/lib/staff";
import { ActionForm } from "../ActionForm";
import { savePersonalSettingsAction } from "./actions";

export const dynamic = "force-dynamic";

// Personal settings only. Admin settings live in HR information.
export default async function Settings() {
  const v = await requireViewer();
  const u = await db.user.findUniqueOrThrow({ where: { id: v.id } });
  const s = parsePersonalSettings(u.settingsJson);
  return (
    <div className="wrap narrow">
      <h1>Settings</h1>
      <div className="card">
        <h2>Your account</h2>
        <dl className="kv">
          <dt>Name</dt><dd>{u.name}</dd>
          <dt>Email</dt><dd>{u.email}</dd>
          <dt>Sign-in</dt><dd>STL Microsoft 365 account</dd>
        </dl>
      </div>
      <div className="card">
        <h2>Notifications</h2>
        <ActionForm action={savePersonalSettingsAction} submit="Save">
          <div className="field check">
            <label><input type="checkbox" name="notifyOnAssignment" defaultChecked={s.notifyOnAssignment} /> Email me when I&apos;m assigned a candidate to screen or interview</label>
          </div>
          <p className="small muted">Reminders about candidates you still need to score are always sent, once a day, until they&apos;re scored.</p>
        </ActionForm>
      </div>
    </div>
  );
}
