import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";

import { createLogger } from "#/lib/logs";
import { pruneExpired, RETENTION_DAYS } from "#/lib/retention";

/** The most rounds one run takes, so a run always ends. At the batch size this clears a long backlog in a few days. */
const MAX_ROUNDS = 200;

const ROUND_STEP = {
  retries: { limit: 3, delay: "5 seconds" as const, backoff: "exponential" as const },
  timeout: "5 minutes" as const,
};

/**
 * Deletes monitoring history older than `RETENTION_DAYS`, with its R2 objects. A native Workflow schedule in
 * `alchemy.run.ts` starts it daily. Each round is one durable step that deletes at most `PRUNE_BATCH_SIZE`
 * rows per table, so a backlog drains over several steps instead of one long query.
 */
export class Pruner extends WorkflowEntrypoint<Env> {
  #log = createLogger("pruner");

  async run(_event: WorkflowEvent<unknown>, step: WorkflowStep) {
    const total = { sensorReadings: 0, idempotencyKeys: 0, events: 0, segments: 0, assets: 0 };
    let rounds = 0;
    let done = false;
    while (!done && rounds < MAX_ROUNDS) {
      const round = await step.do(`prune-${rounds}`, ROUND_STEP, () => pruneExpired(this.env));
      total.sensorReadings += round.sensorReadings;
      total.idempotencyKeys += round.idempotencyKeys;
      total.events += round.events;
      total.segments += round.segments;
      total.assets += round.assets;
      done = round.done;
      rounds++;
    }
    this.#log.info("pruned expired history", { retentionDays: RETENTION_DAYS, rounds, drained: done, ...total });
    return { rounds, drained: done, ...total };
  }
}
