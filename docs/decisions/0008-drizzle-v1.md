# 0008. Drizzle v1

- Status: Accepted
- Date: 2026-12-24

## Context

Facilix stayed on Drizzle 0.45 with a flat `migrations/` directory, and a script moved each generated SQL file there because Alchemy refuses a directory with drizzle-kit's old journal. The other apps already use Drizzle's v1 release candidate and its layout. The user asked on December 24, 2026 to upgrade the projects that did not.

## Decision

Use the same v1 release candidate as the other apps, since v1 has no stable release yet. `drizzle-kit up` moved every migration into its own `migrations/<timestamp>_<name>/` folder with its snapshot, and `bun x drizzle-kit generate` writes new ones there directly.

The SQL is unchanged. Alchemy records a hash of each applied file and carries the record over to a renamed file with the same hash, so production applies nothing again.

Unique columns are declared as named `uniqueIndex`es. Drizzle v1 turns a column's `.unique()` into a constraint inside the table, and its first generated migration dropped and rebuilt `users` and `sessions` to add them. Dropping `users` would delete every row that refers to it, because D1 always enforces foreign keys. The named indexes match the ones the database already has.

Drizzle v1 also removes the old `db.query` API. The two places that used it now use plain `select` queries, and Better Auth receives its tables explicitly.

## Consequences

- The scripts and steps that kept drizzle-kit's files apart from the SQL are gone.
- The version is a release candidate. Move to the stable release together with the other apps.
- Read every generated migration, and never deploy one that drops a table other rows refer to.
