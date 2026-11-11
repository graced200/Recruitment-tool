import { execSync } from "node:child_process";

export default function setup() {
  // Fresh test database for each run. Made-up candidates only.
  execSync("npx prisma db push --force-reset --skip-generate", {
    stdio: "ignore",
    env: { ...process.env, DATABASE_URL: "file:./test.db" },
  });
}
