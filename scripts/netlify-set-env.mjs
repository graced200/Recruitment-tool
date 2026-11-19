// Copies the test site's settings from .env.netlify into the linked Netlify site,
// without printing any secret values.
import { execFileSync } from "node:child_process";
import path from "node:path";

const env = JSON.parse(execFileSync(process.execPath, ["scripts/netlify-env.mjs", "--json"], { encoding: "utf8" }));
const cli = path.join(path.dirname(process.execPath), "node_modules", "netlify-cli", "bin", "run.js");
for (const [key, value] of Object.entries(env)) {
  execFileSync(process.execPath, [cli, "env:set", key, value, "--force"], { stdio: ["ignore", "ignore", "inherit"] });
  console.log(`set ${key}`);
}
