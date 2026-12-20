import { spawnSync } from "node:child_process";
import { readdirSync, renameSync } from "node:fs";

// drizzle-kit 0.31 writes its journal to `<out>/meta`, and Alchemy refuses a migrations directory holding one, so
// drizzle-kit generates into `drizzle/` and each new SQL file moves to `migrations/`. See decision 0002.
const child = spawnSync(process.execPath, ["x", "drizzle-kit", "generate", ...process.argv.slice(2)], {
  stdio: "inherit",
});
if (child.error) throw child.error;
if (child.status !== 0) process.exit(child.status ?? 1);

for (const file of readdirSync("drizzle")) {
  if (file.endsWith(".sql")) renameSync(`drizzle/${file}`, `migrations/${file}`);
}
