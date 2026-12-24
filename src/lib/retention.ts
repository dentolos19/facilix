import { isSampleAsset } from "#/lib/simulation/cctv";

/** How long monitoring history is kept, in days. Rows and R2 objects older than this are pruned daily. */
export const RETENTION_DAYS = 30;

/** The most rows one table loses per round, which bounds the work and the subrequests of a workflow step. */
export const PRUNE_BATCH_SIZE = 500;

const DAY_MS = 86_400_000;

type PruneBinding = { DATABASE: D1Database; BUCKET: R2Bucket };

type PruneRound = {
  sensorReadings: number;
  idempotencyKeys: number;
  events: number;
  segments: number;
  /** Assets and R2 objects deleted because nothing references them anymore. */
  assets: number;
  /** True when no table reached the batch size, so nothing older than the window is left. */
  done: boolean;
};

export function retentionCutoff(now: number): number {
  return now - RETENTION_DAYS * DAY_MS;
}

/** The values of a JSON list bound as one parameter, because D1 allows 100 parameters per statement. */
const LISTED = "(SELECT value FROM json_each(?1))";

async function ids(db: D1Database, query: string, ...params: unknown[]): Promise<string[]> {
  const { results } = await db
    .prepare(query)
    .bind(...params)
    .all<{ id: string }>();
  return results.map((row) => row.id);
}

async function run(db: D1Database, query: string, ...params: unknown[]): Promise<number> {
  const result = await db
    .prepare(query)
    .bind(...params)
    .run();
  return result.meta.changes ?? 0;
}

/**
 * Deletes the assets, and their R2 objects, that no segment, frame, or event attachment references. Shared samples
 * belong to every facility, so they always stay. Returns how many assets went.
 */
export async function deleteUnusedAssets(env: PruneBinding, candidates: Iterable<string>): Promise<number> {
  const db = env.DATABASE;
  const list = [...new Set(candidates)].filter((id) => !isSampleAsset(id));
  const referenced = new Set(
    await ids(
      db,
      `SELECT asset_id AS id FROM video_segments WHERE asset_id IN ${LISTED}
       UNION SELECT asset_id FROM video_frames WHERE asset_id IN ${LISTED}
       UNION SELECT asset_id FROM event_attachments WHERE asset_id IN ${LISTED}`,
      JSON.stringify(list),
    ),
  );
  const unused = list.filter((id) => !referenced.has(id));
  // R2 goes first, so a failure leaves small asset rows behind, not objects that nothing would delete. It deletes at
  // most 1,000 objects per call.
  for (let i = 0; i < unused.length; i += 1000) await env.BUCKET.delete(unused.slice(i, i + 1000));
  await run(db, `DELETE FROM assets WHERE id IN ${LISTED}`, JSON.stringify(unused));
  return unused.length;
}

/**
 * Deletes one bounded round of history older than the retention window and returns what it removed. Call it until
 * `done`. It only touches growing history: sensor readings, idempotency keys, events with their attachments, and video
 * segments with their frames and processes. Users, facilities, zones, devices, and settings are never deleted, and
 * neither are the shared `samples/` objects. An asset and its R2 object go only once nothing references them.
 */
export async function pruneExpired(env: PruneBinding, now: number = Date.now()): Promise<PruneRound> {
  const cutoff = retentionCutoff(now);
  const db = env.DATABASE;

  const sensorReadings = await run(
    db,
    "DELETE FROM sensor_readings WHERE id IN (SELECT id FROM sensor_readings WHERE timestamp < ? LIMIT ?)",
    cutoff,
    PRUNE_BATCH_SIZE,
  );
  const idempotencyKeys = await run(
    db,
    "DELETE FROM idempotency_keys WHERE id IN (SELECT id FROM idempotency_keys WHERE created_at < ? LIMIT ?)",
    cutoff,
    PRUNE_BATCH_SIZE,
  );

  const eventIds = await ids(
    db,
    "SELECT id FROM facility_events WHERE created_at < ? LIMIT ?",
    cutoff,
    PRUNE_BATCH_SIZE,
  );
  const events = JSON.stringify(eventIds);
  const eventAssets = await ids(
    db,
    `SELECT DISTINCT asset_id AS id FROM event_attachments WHERE event_id IN ${LISTED}`,
    events,
  );
  await run(db, `DELETE FROM event_attachments WHERE event_id IN ${LISTED}`, events);
  await run(db, `DELETE FROM facility_events WHERE id IN ${LISTED}`, events);

  const { results: segmentRows } = await db
    .prepare("SELECT id, asset_id AS assetId FROM video_segments WHERE created_at < ? LIMIT ?")
    .bind(cutoff, PRUNE_BATCH_SIZE)
    .all<{ id: string; assetId: string }>();
  const segments = JSON.stringify(segmentRows.map((row) => row.id));
  const frameAssets = await ids(
    db,
    `SELECT DISTINCT asset_id AS id FROM video_frames WHERE segment_id IN ${LISTED}`,
    segments,
  );
  await run(db, `DELETE FROM video_frames WHERE segment_id IN ${LISTED}`, segments);
  await run(db, `DELETE FROM facility_processes WHERE segment_id IN ${LISTED}`, segments);
  await run(db, `DELETE FROM video_segments WHERE id IN ${LISTED}`, segments);

  const assets = await deleteUnusedAssets(env, [
    ...eventAssets,
    ...segmentRows.map((row) => row.assetId),
    ...frameAssets,
  ]);

  return {
    sensorReadings,
    idempotencyKeys,
    events: eventIds.length,
    segments: segmentRows.length,
    assets,
    done:
      sensorReadings < PRUNE_BATCH_SIZE &&
      idempotencyKeys < PRUNE_BATCH_SIZE &&
      eventIds.length < PRUNE_BATCH_SIZE &&
      segmentRows.length < PRUNE_BATCH_SIZE,
  };
}
