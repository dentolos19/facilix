# 0004. Prune History and Harden Deployment

- Status: Accepted
- Date: 2026-12-21

## Context

An audit of the new Alchemy stack on December 20, 2026 found that sensor readings, events, and video segments grow forever, that the stack still adopted anything it found as a leftover of the cutover, and that a second push could cancel a deploy while it applied. The user decided to keep 30 days of history.

## Decision

- **Retention**: A `Pruner` workflow, started by a native schedule at 16:00 UTC (00:00 Singapore time), deletes sensor readings, idempotency keys, events with their attachments, and video segments with their frames and processes older than `RETENTION_DAYS` in [`src/lib/retention.ts`](../../src/lib/retention.ts). It also deletes the assets and R2 objects that nothing references afterward, and never the shared `samples/` objects or any reference data. Each durable step deletes at most 500 rows per table, so a backlog drains over several steps. Migration `0002` indexes the pruned timestamp columns, so a run reads the old rows only.
- **No R2 lifecycle rule**: Alchemy's R2 bucket supports `lifecycleRules`, but a rule matches only a key prefix. Asset objects are bare UUIDs beside `samples/`, so a rule would expire the samples or nothing, and it would leave `assets` rows pointing at deleted objects.
- **No adopt policy**: The production database, bucket, and workflow are in state, so the stack's `adopt(true)` is removed. A name that collides with a live resource now fails the deploy.
- **Protection**: In production, the database, the bucket, and the Worker with its Durable Object and workflows use `RemovalPolicy.protect`, so a plan that would replace or delete one fails.
- **Better Auth URL**: Production sets `https://facilix.dennise.me` in code, and every other stage binds `Worker.URL`, so a test stage signs in without a hand-set secret. `BETTER_AUTH_URL` is no longer read from Infisical.
- **CI**: The deploy workflow queues a second push instead of cancelling a deploy, and a weekly drift check reports changes made outside Alchemy without repairing them.

### Alternatives Considered

- **A Worker cron trigger**: It needs a `scheduled` handler in the TanStack Start entry, while a Workflow gives durable steps and retries for the same price.
- **Pruning by R2 lifecycle**: See above.
- **Keeping `adopt(true)`**: It would take over any live Worker or resource that shares a name.

## Consequences

- Data older than 30 days is deleted for good; shortening the window deletes more on the next run, and D1 Time Travel is the only way back.
- Event evidence and recordings older than 30 days no longer play, and the dashboard shows only what is left.
- Destroying production, or any edit that would replace the database, bucket, or Worker, fails until the protection is dropped from the resource in `alchemy.run.ts`.
- `BETTER_AUTH_URL` can be deleted from both Infisical environments.

### References

- [Deployment](../guides/deployment.md)
- [Alchemy Drift Check Workflow](../../.github/workflows/drift.yml)
