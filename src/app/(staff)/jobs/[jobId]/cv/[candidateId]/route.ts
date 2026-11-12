import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { readDecrypted } from "@/lib/storage";
import { actorName, getViewer } from "@/lib/auth/current";
import { canOpenApplication, identityRevealed, isJobManager } from "@/lib/access";
import { parseStages, stageByKey } from "@/lib/stages";

// The original CV: Kat and the hiring manager, and from Round 1 onwards the assigned interviewers.
// (Before that, screeners see only the redacted copy.)
export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string; candidateId: string }> }) {
  const { jobId, candidateId } = await params;
  const v = await getViewer();
  const c = await db.candidate.findUnique({ where: { id: candidateId }, include: { assignments: true, role: true } });
  if (!v || !c || c.roleId !== jobId) return new NextResponse("Not found", { status: 404 });
  const stages = parseStages(c.role.stagesJson);
  const kind = stageByKey(stages, c.stage)?.kind ?? "custom";
  const allowed = isJobManager(v, jobId) || (identityRevealed(stages, c.stage) && canOpenApplication(v, c, kind));
  if (!allowed) return new NextResponse("Not found", { status: 404 });
  const doc = await db.document.findFirst({ where: { candidateId, kind: "cv_original" } });
  if (!doc) return new NextResponse("Not found", { status: 404 });
  const data = await readDecrypted(doc.storageKey);
  await audit("view_cv", { candidateId, roleId: jobId, actor: actorName(v), detail: "Downloaded the CV" });
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `attachment; filename="${doc.fileName.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}
