import { notFound } from "next/navigation";
import { getRoleWithCurrentCycle } from "@/lib/roles";

export const dynamic = "force-dynamic";

export default async function Submitted({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getRoleWithCurrentCycle(slug);
  if (!ctx) notFound();
  return (
    <>
      <div className="hero">
        <div className="wrap narrow" style={{ padding: 0 }}>
          <div className="accent" />
          <h1>Application received</h1>
          <p className="meta">{ctx.role.title}</p>
        </div>
      </div>
      <div className="wrap narrow">
        <div className="card">
          <p>Thank you for applying. We've sent a confirmation to your email address.</p>
          <p>We'll be in touch once we've reviewed your application.</p>
        </div>
      </div>
    </>
  );
}
