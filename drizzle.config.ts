import { defineConfig } from "drizzle-kit";

// drizzle-kit keeps its journal and snapshots in `drizzle/meta`, and `scripts/generate.ts` moves each new SQL file
// into `migrations/`, which Alchemy applies. See decision 0002.
export default defineConfig({
  dialect: "sqlite",
  out: "drizzle",
  schema: "src/lib/database/schema.ts",
});
