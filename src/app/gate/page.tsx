import { enterGate } from "./actions";

export const dynamic = "force-dynamic";

export default async function Gate({ searchParams }: { searchParams: Promise<{ next?: string; wrong?: string }> }) {
  const { next = "/", wrong } = await searchParams;
  return (
    <>
      <div className="hero">
        <div className="wrap narrow" style={{ padding: 0 }}>
          <div className="accent" />
          <h1>STL recruitment tool: test site</h1>
          <p className="meta">For testing with made-up candidates only. Please don&apos;t enter real personal details.</p>
        </div>
      </div>
      <div className="wrap narrow">
        <form action={enterGate} className="card">
          <input type="hidden" name="next" value={next} />
          <div className="field">
            <label htmlFor="password">Test site password</label>
            <input id="password" name="password" type="password" autoFocus style={{ maxWidth: 320 }} />
            {wrong && <div className="err">That password isn&apos;t right.</div>}
          </div>
          <button className="btn">Continue</button>
        </form>
      </div>
    </>
  );
}
