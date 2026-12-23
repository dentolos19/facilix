import { Database } from "bun:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Param = string | number | bigint | boolean | null | Uint8Array;

/** An in-memory D1 database over `bun:sqlite`, with the app's migrations applied. */
export function createTestD1(): { d1: D1Database; sqlite: Database } {
  const sqlite = new Database(":memory:");
  const dir = join(import.meta.dir, "..", "..", "migrations");
  for (const file of readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    sqlite.exec(readFileSync(join(dir, file), "utf8"));
  }
  // D1 always enforces foreign keys.
  sqlite.exec("PRAGMA foreign_keys = ON");

  const prepare = (query: string) => {
    let params: Param[] = [];
    const statement = {
      bind(...values: Param[]) {
        if (values.length > 100) throw new Error("D1_ERROR: too many SQL variables");
        params = values;
        return statement;
      },
      async all() {
        return { results: sqlite.query(query).all(...params), success: true, meta: {} };
      },
      async raw() {
        return sqlite.query(query).values(...params);
      },
      async first(column?: string) {
        const row = sqlite.query(query).get(...params) as Record<string, unknown> | null;
        return column ? (row?.[column] ?? null) : row;
      },
      async run() {
        const result = sqlite.query(query).run(...params);
        return { results: [], success: true, meta: { changes: result.changes, last_row_id: result.lastInsertRowid } };
      },
    };
    return statement;
  };

  const d1 = {
    prepare,
    batch: async (statements: Array<{ all(): Promise<unknown> }>) => {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.all());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    exec: async (query: string) => {
      sqlite.exec(query);
      return { count: 0, duration: 0 };
    },
  };
  return { d1: d1 as unknown as D1Database, sqlite };
}

/** A minimal in-memory R2 bucket for `head`, `get`, `put` and `delete`. */
export function createTestBucket(objects: Record<string, Uint8Array | string> = {}) {
  const store = new Map<string, Uint8Array>(
    Object.entries(objects).map(([key, value]) => [
      key,
      typeof value === "string" ? new TextEncoder().encode(value) : value,
    ]),
  );
  const toObject = (key: string, bytes: Uint8Array) => ({
    key,
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.slice().buffer,
    json: async () => JSON.parse(new TextDecoder().decode(bytes)),
    text: async () => new TextDecoder().decode(bytes),
  });
  const bucket = {
    store,
    async head(key: string) {
      const bytes = store.get(key);
      return bytes ? toObject(key, bytes) : null;
    },
    async get(key: string) {
      const bytes = store.get(key);
      return bytes ? toObject(key, bytes) : null;
    },
    async put(key: string, value: string | Uint8Array) {
      store.set(key, typeof value === "string" ? new TextEncoder().encode(value) : value);
    },
    async delete(keys: string | string[]) {
      for (const key of Array.isArray(keys) ? keys : [keys]) store.delete(key);
    },
  };
  return bucket as typeof bucket & R2Bucket;
}
