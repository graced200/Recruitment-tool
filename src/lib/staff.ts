// Kat invites staff into the tool and chooses who may screen CVs.
import { db } from "./db";
import { audit } from "./audit";
import { canSeeHrInformation, type Viewer } from "./access";

const actorOf = (v: Viewer) => `${v.name} <${v.email}>`;

export async function inviteUser(v: Viewer, input: { name: string; email: string }) {
  if (!v.isAdmin) throw new Error("Only Kat can invite people");
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name) throw new Error("Enter a name");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter a valid email address");
  if (await db.user.findUnique({ where: { email } })) throw new Error("That person has already been invited");
  const u = await db.user.create({ data: { name, email } });
  await audit("invite_user", { actor: actorOf(v), detail: `${name} <${email}>` });
  return u;
}

export async function setActive(v: Viewer, userId: string, active: boolean) {
  if (!v.isAdmin) throw new Error("Only Kat can remove access");
  if (userId === v.id) throw new Error("You can't remove your own access");
  const u = await db.user.update({ where: { id: userId }, data: { active } });
  await audit(active ? "restore_user" : "remove_user", { actor: actorOf(v), detail: u.email });
}

/** Permission to screen CVs. Kat and hiring managers can grant it. */
export async function setCanScreen(v: Viewer, userId: string, canScreen: boolean) {
  if (!canSeeHrInformation(v)) throw new Error("Only Kat or a hiring manager can change screening permission");
  const u = await db.user.update({ where: { id: userId }, data: { canScreen } });
  await audit(canScreen ? "grant_screening" : "revoke_screening", { actor: actorOf(v), detail: u.email });
}

/** Personal settings (the Settings tab). */
export type PersonalSettings = { notifyOnAssignment: boolean };

export function parsePersonalSettings(json: string): PersonalSettings {
  return { notifyOnAssignment: true, ...(JSON.parse(json || "{}") as Partial<PersonalSettings>) };
}

export async function savePersonalSettings(userId: string, s: PersonalSettings) {
  await db.user.update({ where: { id: userId }, data: { settingsJson: JSON.stringify(s) } });
}
