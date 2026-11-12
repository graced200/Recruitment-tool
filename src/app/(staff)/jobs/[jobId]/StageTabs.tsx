"use client";

import Link from "next/link";
import { useParams } from "next/navigation";

export default function StageTabs({ jobId, stages }: { jobId: string; stages: { key: string; name: string; count: number }[] }) {
  const { stage } = useParams<{ stage?: string }>();
  return (
    <nav className="tabs" style={{ marginTop: 16 }}>
      {stages.map((s, i) => (
        <Link key={s.key} href={`/jobs/${jobId}/${s.key}`} className={s.key === stage ? "on" : ""}>
          {i > 0 && <span className="muted" style={{ marginRight: 6 }}>›</span>}
          {s.name} ({s.count})
        </Link>
      ))}
    </nav>
  );
}
