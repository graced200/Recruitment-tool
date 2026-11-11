"use server";

import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { mockSignInAllowed, SESSION_COOKIE, SESSION_HOURS, signSession } from "@/lib/auth/session";

export async function mockSignIn(userId: string) {
  if (!mockSignInAllowed()) notFound();
  const u = await db.user.findUnique({ where: { id: userId } });
  if (!u || !u.active) notFound();
  await db.user.update({ where: { id: userId }, data: { lastSignInAt: new Date() } });
  (await cookies()).set(SESSION_COOKIE, signSession(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
  redirect("/signin");
}

export async function signOut() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/signin");
}
