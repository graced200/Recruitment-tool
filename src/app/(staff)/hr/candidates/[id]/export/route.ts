import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth/current";
import { exportCandidate } from "@/lib/exportCandidate";

// Subject access export: a JSON file of everything held on the candidate, for Kat to review before sending.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await getViewer();
  if (!v) return new NextResponse("Not found", { status: 404 });
  try {
    const data = await exportCandidate(v, id);
    const name = data.candidate.name.replace(/[^\w]+/g, "-").toLowerCase();
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="candidate-export-${name}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
