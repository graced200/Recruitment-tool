import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/auth/current";
import { parseStages, stageByKey } from "@/lib/stages";
import AllView from "./AllView";
import PrescreenView from "./PrescreenView";
import ScoredView from "./ScoredView";
import ListView from "./ListView";

export const dynamic = "force-dynamic";

export default async function StagePage({
  params, searchParams,
}: {
  params: Promise<{ jobId: string; stage: string }>;
  searchParams: Promise<{ c?: string; view?: string; pv?: string }>;
}) {
  const { jobId, stage: stageKey } = await params;
  const sp = await searchParams;
  const v = await requireViewer();
  const job = await db.role.findUnique({ where: { id: jobId } });
  if (!job) notFound();
  const stages = parseStages(job.stagesJson);
  const stage = stageByKey(stages, stageKey);
  if (!stage) notFound();

  switch (stage.kind) {
    case "all":
      return <AllView v={v} job={job} stages={stages} />;
    case "prescreen":
      return <PrescreenView v={v} job={job} stages={stages} stage={stage} view={sp.pv} />;
    case "cv_screening":
    case "round1":
    case "round2":
      return <ScoredView v={v} job={job} stages={stages} stage={stage} selectedId={sp.c} showRankings={sp.view === "rankings"} />;
    default:
      return <ListView v={v} job={job} stages={stages} stage={stage} />;
  }
}
