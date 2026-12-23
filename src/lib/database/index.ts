import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import * as schema from "./schema";

export { schema };

export function createDatabase(binding: D1Database) {
  return drizzle(binding, { schema });
}

/** A list of IDs as one JSON parameter for `inArray`, which keeps large lists below D1's limit of 100 parameters. */
export function idList(ids: Iterable<string>) {
  return sql`(select value from json_each(${JSON.stringify([...new Set(ids)])}))`;
}
