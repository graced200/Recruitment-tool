// Candidate profiles (Candidates tab): one profile per person, grouping their applications
// across jobs, so a reapplication or a second application shows up in one place.
//
// - Applications with the same email address (ignoring case) join the same profile automatically.
// - Kat can merge two profiles (same person, different email) or move an application to its own profile.
// - The profile itself holds no personal details. Each application keeps its own 6-month deletion;
//   a deleted application is unlinked from the profile, and an empty profile is removed.
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { canSeeCandidates, type Viewer } from "./access";

type Tx = Prisma.TransactionClient;

export const emailKey = (email: string) => email.trim().toLowerCase();

/** The profile a new application with this email belongs to: an existing one, or a new one. */
export async function personForEmail(tx: Tx, email: string): Promise<string> {
  const key = emailKey(email);
  if (key) {
    const match = await tx.candidate.findFirst({
      where: { emailKey: key, anonymisedAt: null, personId: { not: null } },
      orderBy: { submittedAt: "desc" },
      select: { personId: true },
    });
    if (match?.personId) return match.personId;
  }
  return (await tx.person.create({ data: {} })).id;
}

/** Link any held applications that have no profile yet (e.g. data from before profiles existed). */
export async function linkUnlinkedApplications(): Promise<number> {
  const loose = await db.candidate.findMany({
    where: { personId: null, anonymisedAt: null },
    orderBy: { submittedAt: "asc" },
    select: { id: true, email: true },
  });
  for (const c of loose) {
    await db.$transaction(async (tx) => {
      const personId = await personForEmail(tx, c.email);
      await tx.candidate.update({ where: { id: c.id }, data: { personId, emailKey: emailKey(c.email) } });
    });
  }
  return loose.length;
}

/** Remove a profile once it has no applications left. */
export async function removeIfEmpty(personId: string | null | undefined) {
  if (!personId) return;
  const left = await db.candidate.count({ where: { personId } });
  if (left === 0) await db.person.deleteMany({ where: { id: personId } });
}

const actorOf = (v: Viewer) => `${v.name} <${v.email}>`;

function assertAllowed(v: Viewer) {
  if (!canSeeCandidates(v)) throw new Error("Only an admin can change candidate profiles");
}

/** Kat: the two profiles are the same person. Moves every application from `fromId` into `intoId`. */
export async function mergePeople(v: Viewer, intoId: string, fromId: string) {
  assertAllowed(v);
  if (intoId === fromId) throw new Error("Choose a different profile to merge");
  const [into, from] = await Promise.all([
    db.person.findUnique({ where: { id: intoId } }),
    db.person.findUnique({ where: { id: fromId }, include: { applications: { select: { id: true, roleId: true } } } }),
  ]);
  if (!into || !from) throw new Error("That profile no longer exists");
  await db.$transaction([
    db.candidate.updateMany({ where: { personId: fromId }, data: { personId: intoId } }),
    db.person.delete({ where: { id: fromId } }),
  ]);
  for (const a of from.applications) {
    await audit("profile_merge", { candidateId: a.id, roleId: a.roleId, actor: actorOf(v), detail: "Application moved into another candidate profile (same person)" });
  }
}

/** Kat: this application isn't the same person. Moves it to a profile of its own. Returns the new profile's id. */
export async function splitApplication(v: Viewer, candidateId: string): Promise<string> {
  assertAllowed(v);
  const c = await db.candidate.findUnique({ where: { id: candidateId }, select: { personId: true, roleId: true, anonymisedAt: true } });
  if (!c || c.anonymisedAt) throw new Error("That application no longer exists");
  if (c.personId && (await db.candidate.count({ where: { personId: c.personId } })) < 2) {
    throw new Error("This is the profile's only application");
  }
  const person = await db.person.create({ data: {} });
  await db.candidate.update({ where: { id: candidateId }, data: { personId: person.id } });
  await audit("profile_split", { candidateId, roleId: c.roleId, actor: actorOf(v), detail: "Application moved to its own candidate profile (not the same person)" });
  return person.id;
}

export type ProfileSummary = {
  personId: string;
  name: string;
  email: string;
  latestAt: Date;
  applications: { id: string; roleTitle: string; outcome: string; stage: string; submittedAt: Date }[];
};

/** Every held profile, newest application first, optionally filtered by name or email (ignoring case). */
export async function listProfiles(query = ""): Promise<ProfileSummary[]> {
  await linkUnlinkedApplications();
  const rows = await db.candidate.findMany({
    where: { anonymisedAt: null, personId: { not: null } },
    orderBy: { submittedAt: "desc" },
    select: { id: true, personId: true, firstName: true, lastName: true, email: true, outcome: true, stage: true, submittedAt: true, role: { select: { title: true } } },
  });
  const byPerson = new Map<string, ProfileSummary>();
  for (const r of rows) {
    const p = byPerson.get(r.personId!) ?? {
      personId: r.personId!, name: `${r.firstName} ${r.lastName}`, email: r.email, latestAt: r.submittedAt, applications: [],
    };
    p.applications.push({ id: r.id, roleTitle: r.role.title, outcome: r.outcome, stage: r.stage, submittedAt: r.submittedAt });
    byPerson.set(r.personId!, p);
  }
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...byPerson.values()];
  // Match on any name or email used across the person's applications.
  const haystacks = new Map<string, string>();
  for (const r of rows) {
    haystacks.set(r.personId!, `${haystacks.get(r.personId!) ?? ""} ${r.firstName} ${r.lastName} ${r.email}`.toLowerCase());
  }
  return [...byPerson.values()].filter((p) => terms.every((t) => haystacks.get(p.personId)!.includes(t)));
}
