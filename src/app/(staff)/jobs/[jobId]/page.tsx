import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { parseStages } from "@/lib/stages";

export default async function JobIndex({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const job = await db.role.findUniqueOrThrow({ where: { id: jobId } });
  redirect(`/jobs/${jobId}/${parseStages(job.stagesJson)[0].key}`);
}
