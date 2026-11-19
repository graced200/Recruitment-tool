// Reads .env.netlify and prints shell-safe exports, deriving the two Neon URLs Prisma needs:
// DATABASE_URL (pooled, for the app) and DIRECT_URL (direct, for schema changes).
import { readFileSync } from "node:fs";
const env = {};
for (const line of readFileSync(".env.netlify", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)="(.*)"$/);
  if (m) env[m[1]] = m[2];
}
const clean = (u) => { const url = new URL(u); url.searchParams.delete("channel_binding"); url.searchParams.set("sslmode", "require"); return url.toString(); };
env.DATABASE_URL = clean(env.DATABASE_URL);
const direct = new URL(env.DATABASE_URL); direct.hostname = direct.hostname.replace("-pooler", ""); env.DIRECT_URL = direct.toString();
if (process.argv[2] === "--json") console.log(JSON.stringify(env));
else for (const [k, v] of Object.entries(env)) console.log(`export ${k}='${v.replace(/'/g, "'\''")}'`);
