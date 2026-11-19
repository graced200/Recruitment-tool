"use server";

import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { GATE_COOKIE, gateToken } from "@/lib/gate";

export async function enterGate(fd: FormData) {
  const password = process.env.SITE_PASSWORD ?? "";
  const given = String(fd.get("password") ?? "");
  const rawNext = String(fd.get("next") ?? "/");
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";
  const a = Buffer.from(given);
  const b = Buffer.from(password);
  if (!password || a.length !== b.length || !timingSafeEqual(a, b)) {
    redirect(`/gate?wrong=1&next=${encodeURIComponent(next)}`);
  }
  (await cookies()).set(GATE_COOKIE, await gateToken(password, process.env.SESSION_SECRET ?? ""), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 30 * 24 * 3600,
  });
  redirect(next);
}
