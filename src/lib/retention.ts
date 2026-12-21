import { isSampleAsset } from "#/lib/simulation/cctv";

/** How long monitoring history is kept, in days. Rows and R2 objects older than this are pruned daily. */
export const RETENTION_DAYS = 30;

/** The most rows one table loses per round, which bounds the work and the subrequests of a workflow step. */
export const PRUNE_BATCH_SIZE = 500;

/** D1 allows 100 bound parameters per statement, so lists of ids are queried in chunks below that. */
const PARAM_CHUNK = 90;

const DAY_MS = 86_400_000;

export type PruneBinding = { DATABASE: D1Database; BUCKET: R2Bucket };

export type PruneRound = {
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

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

const marks = (count: number) => Array.from({ length: count }, () => "?").join(", ");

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

/** Runs `query` over `list` in chunks, with one `IN (...)` list per chunk, and returns the summed `changes`. */
async function deleteIn(db: D1Database, query: (marks: string) => string, list: string[]): Promise<number> {
  let changes = 0;
  for (const chunk of chunks(list, PARAM_CHUNK)) changes += await run(db, query(marks(chunk.length)), ...chunk);
  return changes;
}

async function selectIn(db: D1Database, query: (marks: string) => string, list: string[]): Promise<string[]> {
  const found: string[] = [];
  for (const chunk of chunks(list, PARAM_CHUNK)) found.push(...(await ids(db, query(marks(chunk.length)), ...chunk)));
  return found;
}

/** Of `candidates`, the asset ids that no segment, frame, or event attachment references. Samples are never orphans. */
async function orphanedAssets(db: D1Database, candidates: Set<string>): Promise<string[]> {
  const list = [...candidates].filter((id) => !isSampleAsset(id));
  const referenced = new Set<string>();
  // Each chunk binds its ids three times, once per referencing table.
  for (const chunk of chunks(list, Math.floor(PARAM_CHUNK / 3))) {
    const { results } = await db
      .prepare(
        `SELECT asset_id AS id FROM video_segments WHERE asset_id IN (${marks(chunk.length)})
         UNION SELECT asset_id FROM video_frames WHERE asset_id IN (${marks(chunk.length)})
         UNION SELECT asset_id FROM event_attachments WHERE asset_id IN (${marks(chunk.length)})`,
      )
      .bind(...chunk, ...chunk, ...chunk)
      .all<{ id: string }>();
    for (const row of results) referenced.add(row.id);
  }
  return list.filter((id) => !referenced.has(id));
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
  const candidates = new Set<string>();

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
  for (const id of await selectIn(
    db,
    (list) => `SELECT DISTINCT asset_id AS id FROM event_attachments WHERE event_id IN (${list})`,
    eventIds,
  )) {
    candidates.add(id);
  }
  await deleteIn(db, (list) => `DELETE FROM event_attachments WHERE event_id IN (${list})`, eventIds);
  await deleteIn(db, (list) => `DELETE FROM facility_events WHERE id IN (${list})`, eventIds);

  const segments = await db
    .prepare("SELECT id, asset_id FROM video_segments WHERE created_at < ? LIMIT ?")
    .bind(cutoff, PRUNE_BATCH_SIZE)
    .all<{ id: string; asset_id: string }>();
  const segmentIds = segments.results.map((row) => row.id);
  for (const row of segments.results) candidates.add(row.asset_id);
  for (const id of await selectIn(
    db,
    (list) => `SELECT DISTINCT asset_id AS id FROM video_frames WHERE segment_id IN (${list})`,
    segmentIds,
  )) {
    candidates.add(id);
  }
  await deleteIn(db, (list) => `DELETE FROM video_frames WHERE segment_id IN (${list})`, segmentIds);
  await deleteIn(db, (list) => `DELETE FROM facility_processes WHERE segment_id IN (${list})`, segmentIds);
  await deleteIn(db, (list) => `DELETE FROM video_segments WHERE id IN (${list})`, segmentIds);

  // R2 goes first, so a failure leaves asset rows that `syncAssets` clears, not objects that nothing would delete.
  const orphans = await orphanedAssets(db, candidates);
  for (const batch of chunks(orphans, 1000)) await env.BUCKET.delete(batch);
  await deleteIn(db, (list) => `DELETE FROM assets WHERE id IN (${list})`, orphans);

  return {
    sensorReadings,
    idempotencyKeys,
    events: eventIds.length,
    segments: segmentIds.length,
    assets: orphans.length,
    done:
      sensorReadings < PRUNE_BATCH_SIZE &&
      idempotencyKeys < PRUNE_BATCH_SIZE &&
      eventIds.length < PRUNE_BATCH_SIZE &&
      segmentIds.length < PRUNE_BATCH_SIZE,
  };
}
