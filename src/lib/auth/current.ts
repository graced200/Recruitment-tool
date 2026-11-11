import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "../db";
import { canUseAdminArea, isRoleManager, type Viewer } from "../access";
import { SESSION_COOKIE, verifySession } from "./session";

export async function loadViewer(userId: string): Promise<Viewer | null> {
  const u = await db.user.findUnique({ where: { id: userId }, include: { ownedRoles: true } });
  if (!u || !u.active) return null;
  return { id: u.id, name: u.name, email: u.email, isAdmin: u.isAdmin, ownedRoleIds: u.ownedRoles.map((o) => o.roleId) };
}

export async function getViewer(): Promise<Viewer | null> {
  const userId = verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  return userId ? loadViewer(userId) : null;
}

/** Signed-in staff only; anyone else goes to the sign-in page. */
export async function requireViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect("/signin");
  return v;
}

export async function requireAdminArea(): Promise<Viewer> {
  const v = await requireViewer();
  if (!canUseAdminArea(v)) notFound();
  return v;
}

export async function requireKat(): Promise<Viewer> {
  const v = await requireViewer();
  if (!v.isAdmin) notFound();
  return v;
}

/** Kat, or the owner of this particular role. */
export async function requireRoleManager(roleId: string): Promise<Viewer> {
  const v = await requireViewer();
  if (!isRoleManager(v, roleId)) notFound();
  return v;
}

/** Kat, or the owner of this candidate's role. */
export async function requireCandidateManager(candidateId: string): Promise<Viewer> {
  const c = await db.candidate.findUnique({ where: { id: candidateId }, select: { roleId: true } });
  if (!c) notFound();
  return requireRoleManager(c.roleId);
}

/** How a person appears in logs. */
export const actorName = (v: Viewer) => `${v.name} <${v.email}>`;
