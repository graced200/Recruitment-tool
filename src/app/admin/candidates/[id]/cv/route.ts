import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { readDecrypted } from "@/lib/storage";
import { actorName, getViewer } from "@/lib/auth/current";
import { canSeeOriginalCv } from "@/lib/access";

// Original CV: Kat and the role owner only. Phase 5 swaps this for signed, expiring links.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await getViewer();
  const c = await db.candidate.findUnique({ where: { id }, include: { assignments: true } });
  if (!v || !c || !canSeeOriginalCv(v, c)) return new NextResponse("Not found", { status: 404 });
  const doc = await db.document.findFirst({ where: { candidateId: id, kind: "cv_original" } });
  if (!doc) return new NextResponse("Not found", { status: 404 });
  const data = await readDecrypted(doc.storageKey);
  await audit("view_cv", { candidateId: id, actor: actorName(v), detail: "Downloaded original CV" });
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `attachment; filename="${doc.fileName.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}
