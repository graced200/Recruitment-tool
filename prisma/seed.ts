import { db } from "../src/lib/db";
import { seedDemoPipeline } from "../src/lib/seedData";

async function main() {
  if ((await db.role.count()) > 0) {
    console.log("Database already has data; run `npm run db:reset` to start again.");
    return;
  }
  await seedDemoPipeline();
  const byStage = await db.candidate.groupBy({ by: ["stage", "prescreenState"], _count: true });
  for (const r of byStage) console.log(`${r.stage} / ${r.prescreenState}: ${r._count}`);
}

main().finally(() => db.$disconnect());
