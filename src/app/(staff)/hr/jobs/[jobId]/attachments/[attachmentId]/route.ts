import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readDecrypted } from "@/lib/storage";
import { getViewer } from "@/lib/auth/current";
import { isJobManager } from "@/lib/access";

// A file attached to one of the job's email templates: Kat and the job's hiring manager.
export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string; attachmentId: string }> }) {
  const { jobId, attachmentId } = await params;
  const v = await getViewer();
  const a = await db.templateAttachment.findUnique({ where: { id: attachmentId } });
  if (!v || !a || a.roleId !== jobId || !isJobManager(v, jobId)) return new NextResponse("Not found", { status: 404 });
  const data = await readDecrypted(a.storageKey);
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": a.mimeType,
      "Content-Disposition": `attachment; filename="${a.fileName.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}
