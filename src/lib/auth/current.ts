import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "../db";
import { canSeeCandidates, canSeeHrInformation, canSeeReports, isJobManager, type Viewer } from "../access";
import { SESSION_COOKIE, verifySession } from "./session";

export async function loadViewer(userId: string): Promise<Viewer | null> {
  const u = await db.user.findUnique({ where: { id: userId }, include: { managedJobs: { select: { id: true } } } });
  if (!u || !u.active) return null;
  return { id: u.id, name: u.name, email: u.email, isAdmin: u.isAdmin, canScreen: u.canScreen, managedJobIds: u.managedJobs.map((j) => j.id) };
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

export async function requireHrInformation(): Promise<Viewer> {
  const v = await requireViewer();
  if (!canSeeHrInformation(v)) notFound();
  return v;
}

export async function requireReports(): Promise<Viewer> {
  const v = await requireViewer();
  if (!canSeeReports(v)) notFound();
  return v;
}

export async function requireCandidates(): Promise<Viewer> {
  const v = await requireViewer();
  if (!canSeeCandidates(v)) notFound();
  return v;
}

export async function requireKat(): Promise<Viewer> {
  const v = await requireViewer();
  if (!v.isAdmin) notFound();
  return v;
}

/** Kat, or this job's hiring manager. */
export async function requireJobManager(jobId: string): Promise<Viewer> {
  const v = await requireViewer();
  if (!isJobManager(v, jobId)) notFound();
  return v;
}

/** Kat, or the hiring manager of this candidate's job. */
export async function requireCandidateManager(candidateId: string): Promise<Viewer> {
  const c = await db.candidate.findUnique({ where: { id: candidateId }, select: { roleId: true } });
  if (!c) notFound();
  return requireJobManager(c.roleId);
}

/** How a person appears in logs. */
export const actorName = (v: Viewer) => `${v.name} <${v.email}>`;
