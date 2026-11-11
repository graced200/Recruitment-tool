import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { readDecrypted } from "@/lib/storage";

// Original CV: Kat and the role owner only. Phase 5 swaps this for signed, expiring links.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (process.env.ALLOW_UNAUTHENTICATED_ADMIN !== "true" || process.env.APP_ENV === "live") {
    return new NextResponse("Not found", { status: 404 });
  }
  const { id } = await params;
  const doc = await db.document.findFirst({ where: { candidateId: id, kind: "cv_original" } });
  if (!doc) return new NextResponse("Not found", { status: 404 });
  const data = await readDecrypted(doc.storageKey);
  await audit("view_cv", { candidateId: id, detail: "Downloaded original CV" });
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `attachment; filename="${doc.fileName.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}
