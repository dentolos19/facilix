import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { asset } from "#/lib/database/schema";
import { isSampleAsset } from "#/lib/simulation/cctv";

export { asset } from "#/lib/database/schema";

function hex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function createStorage({ bucket, db: binding }: { bucket: R2Bucket; db: D1Database }) {
  const db = drizzle(binding);

  return {
    async createFile(data: ArrayBuffer, metadata: { name: string; type: string }) {
      const id = crypto.randomUUID();
      const hash = hex(await crypto.subtle.digest("SHA-256", data));
      const now = new Date();

      await bucket.put(id, data, {
        httpMetadata: { contentType: metadata.type },
        customMetadata: { name: metadata.name },
        sha256: hash,
      });

      const row = {
        id,
        name: metadata.name,
        type: metadata.type,
        size: data.byteLength,
        hash,
        createdAt: now,
        updatedAt: now,
      };

      await db.insert(asset).values(row);

      return row;
    },

    getFile(key: string): Promise<R2ObjectBody | null> {
      return bucket.get(key);
    },

    getFileStream(key: string): Promise<ReadableStream | null> {
      return bucket.get(key).then((object) => object?.body ?? null);
    },

    async deleteFile(key: string): Promise<void> {
      await bucket.delete(key);
      await db.delete(asset).where(eq(asset.id, key));
    },

    async syncAssets() {
      const bucketIds = new Set<string>();
      const created: Array<{ id: string; name: string }> = [];

      // Paginate through all objects in the bucket
      let cursor: string | undefined;
      do {
        const listed = await bucket.list({
          include: ["httpMetadata", "customMetadata"],
          cursor,
        });
        for (const obj of listed.objects) {
          if (isSampleAsset(obj.key)) continue;
          bucketIds.add(obj.key);
        }
        cursor = listed.truncated ? listed.cursor : undefined;
      } while (cursor);

      // Get all existing asset rows
      const rows = await db.select({ id: asset.id }).from(asset);
      const assetIds = new Set(rows.map((r) => r.id));

      // Remove orphan asset rows (in DB but not in bucket). Shared sample chunks are never orphans.
      const orphanIds = rows.filter((r) => !isSampleAsset(r.id) && !bucketIds.has(r.id)).map((r) => r.id);
      if (orphanIds.length > 0) {
        await db.delete(asset).where(inArray(asset.id, orphanIds));
      }

      // Create asset rows for bucket objects missing from DB
      cursor = undefined;
      do {
        const listed = await bucket.list({
          include: ["httpMetadata", "customMetadata"],
          cursor,
        });
        for (const obj of listed.objects) {
          if (isSampleAsset(obj.key) || assetIds.has(obj.key)) continue;

          const now = new Date();

          created.push({
            id: obj.key,
            name: obj.customMetadata?.name ?? obj.key,
          });

          await db.insert(asset).values({
            id: obj.key,
            name: obj.customMetadata?.name ?? obj.key,
            type: obj.httpMetadata?.contentType ?? "application/octet-stream",
            size: obj.size,
            hash: "",
            createdAt: now,
            updatedAt: now,
          });
        }
        cursor = listed.truncated ? listed.cursor : undefined;
      } while (cursor);

      return { removed: orphanIds.length, created: created.length };
    },
  };
}

export type Storage = ReturnType<typeof createStorage>;

export function parseRangeHeader(range: string | null, totalSize: number): { offset: number; length: number } | null {
  if (!range || !range.startsWith("bytes=")) return null;
  const spec = range.slice(6).split(",")[0]?.trim();
  if (!spec) return null;
  const [startStr, endStr] = spec.split("-");

  // Suffix range, such as "bytes=-500" for the last 500 bytes.
  if (!startStr) {
    const suffix = Number.parseInt(endStr ?? "", 10);
    if (Number.isNaN(suffix) || suffix <= 0) return null;
    const length = Math.min(suffix, totalSize);
    return { offset: totalSize - length, length };
  }

  const start = Number.parseInt(startStr, 10);
  if (Number.isNaN(start) || start < 0 || start >= totalSize) return null;

  const requestedEnd = endStr ? Number.parseInt(endStr, 10) : totalSize - 1;
  if (Number.isNaN(requestedEnd) || requestedEnd < start) return null;
  const end = Math.min(requestedEnd, totalSize - 1);

  return { offset: start, length: end - start + 1 };
}

/**
 * Streams an R2 object with HTTP Range support, so `<video>` can seek.
 * Returns `null` when the object does not exist.
 */
export async function streamObject(
  bucket: R2Bucket,
  key: string,
  request: Request,
  options: { contentType?: string; cacheControl?: string } = {},
): Promise<Response | null> {
  const head = await bucket.head(key);
  if (!head) return null;

  const range = parseRangeHeader(request.headers.get("range"), head.size);
  const object = await bucket.get(key, range ? { range } : undefined);
  if (!object) return null;

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("accept-ranges", "bytes");
  if (options.contentType) headers.set("content-type", options.contentType);
  else if (!headers.has("content-type")) headers.set("content-type", "application/octet-stream");
  if (options.cacheControl) headers.set("cache-control", options.cacheControl);

  if (range) {
    headers.set("content-length", String(range.length));
    headers.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`);
    return new Response(object.body, { status: 206, headers });
  }

  headers.set("content-length", String(object.size));
  return new Response(object.body, { status: 200, headers });
}
