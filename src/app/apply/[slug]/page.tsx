import { notFound } from "next/navigation";
import { getRoleWithCurrentCycle, isFormOpen } from "@/lib/roles";
import { formatUkDateTime } from "@/lib/dates";
import ApplicationForm from "./ApplicationForm";
import { getContent } from "@/lib/content";

export const dynamic = "force-dynamic";

export default async function ApplyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getRoleWithCurrentCycle(slug);
  if (!ctx) notFound();
  const open = isFormOpen(ctx);

  return (
    <>
      <div className="hero">
        <div className="wrap narrow" style={{ padding: 0 }}>
          <div className="accent" />
          <h1>{ctx.role.title}</h1>
          <p className="meta">
            {ctx.role.location} · {ctx.role.salaryText}
            <br />
            Applications close {formatUkDateTime(ctx.closesAt)} (UK time)
          </p>
        </div>
      </div>
      <div className="wrap narrow">
        {open ? (
          <ApplicationForm
            slug={slug}
            questions={ctx.questions}
            universities={ctx.universities.map((u) => u.name)}
            privacyNotice={await getContent("privacyNotice")}
            eoStatement={await getContent("eoStatement")}
          />
        ) : (
          <div className="card">
            <h2>Applications have closed</h2>
            <p>Thank you for your interest. Applications for this role are no longer being accepted.</p>
          </div>
        )}
      </div>
    </>
  );
}
