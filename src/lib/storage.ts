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
