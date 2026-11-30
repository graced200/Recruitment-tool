import { db } from "@/lib/db";

const CANDIDATE_TABLES = ["auditLog", "emailLog", "mockMailbox", "score", "assignment", "stageHistory", "document", "candidate", "person", "equalOpportunities"] as const;
const ALL_TABLES = [...CANDIDATE_TABLES, "storedFile", "scoreRelease", "templateAttachment", "content", "cycle", "role", "user"] as const;

async function wipe(tables: readonly string[]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const t of tables) await (db as any)[t].deleteMany();
}

/** Empty the whole test database (each test file starts from nothing). */
export const resetDb = () => wipe(ALL_TABLES);
/** Remove candidates and everything attached, keeping jobs and staff. */
export const resetCandidates = () => wipe(CANDIDATE_TABLES);
