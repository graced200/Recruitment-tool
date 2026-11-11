// Kat invites staff into the tool and decides who owns which role.
import { db } from "./db";
import { audit } from "./audit";

export async function inviteUser(input: { name: string; email: string }, actor: string) {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name) throw new Error("Enter a name");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter a valid email address");
  if (await db.user.findUnique({ where: { email } })) throw new Error("That person has already been invited");
  const u = await db.user.create({ data: { name, email } });
  await audit("invite_user", { actor, detail: `${name} <${email}>` });
  return u;
}

export async function setActive(userId: string, active: boolean, actor: string) {
  const u = await db.user.update({ where: { id: userId }, data: { active } });
  await audit(active ? "restore_user" : "remove_user", { actor, detail: u.email });
}

export async function setAdmin(userId: string, isAdmin: boolean, actor: string) {
  if (!isAdmin && (await db.user.count({ where: { isAdmin: true, active: true } })) <= 1) {
    throw new Error("There must always be at least one admin");
  }
  const u = await db.user.update({ where: { id: userId }, data: { isAdmin } });
  await audit(isAdmin ? "grant_admin" : "revoke_admin", { actor, detail: u.email });
}

export async function setRoleOwner(roleId: string, userId: string, owner: boolean, actor: string) {
  const [u, r] = await Promise.all([db.user.findUniqueOrThrow({ where: { id: userId } }), db.role.findUniqueOrThrow({ where: { id: roleId } })]);
  if (owner) await db.roleOwner.upsert({ where: { roleId_userId: { roleId, userId } }, create: { roleId, userId }, update: {} });
  else await db.roleOwner.deleteMany({ where: { roleId, userId } });
  await audit(owner ? "add_role_owner" : "remove_role_owner", { actor, detail: `${u.email} for ${r.title}` });
}
