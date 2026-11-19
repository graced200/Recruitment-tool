import { NextResponse, type NextRequest } from "next/server";
import { GATE_COOKIE, gateToken } from "@/lib/gate";

// Site-wide test password. When SITE_PASSWORD is set (the Netlify test site), nobody can see any
// page, including the application form and staff sign-in, without it. Unset locally.

export async function middleware(req: NextRequest) {
  const password = process.env.SITE_PASSWORD;
  if (!password) return NextResponse.next();
  const expected = await gateToken(password, process.env.SESSION_SECRET ?? "");
  if (req.cookies.get(GATE_COOKIE)?.value === expected) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = "/gate";
  url.search = `?next=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except the gate page itself and Next's static assets.
  matcher: ["/((?!gate|_next/static|_next/image|favicon.ico).*)"],
};
