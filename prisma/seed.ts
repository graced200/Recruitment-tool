import { db } from "../src/lib/db";
import { seedDemoCandidates, seedGraduateConsultantRole, seedStaff } from "../src/lib/seedData";

async function main() {
  if ((await db.role.count()) > 0) {
    console.log("Database already has data; run `npm run db:reset` to start again.");
    return;
  }
  const role = await seedGraduateConsultantRole();
  await seedStaff(role.id);
  const r = await seedDemoCandidates();
  for (const [k, v] of Object.entries(r)) console.log(`${k}: ${v.ok ? v.outcome : JSON.stringify(v.errors)}`);
}

main().finally(() => db.$disconnect());
