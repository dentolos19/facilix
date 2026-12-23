import { describeError } from "#/lib/logs";

export const SECURITY_HEADERS = {
  "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
};

/** An error whose message is safe to show to the client. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Adds the security headers a response does not set itself. A WebSocket upgrade must pass through untouched. */
export function secureResponse(response: Response) {
  if (response.status === 101) return response;
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) if (!headers.has(name)) headers.set(name, value);
  return new Response(response.body, { headers, status: response.status, statusText: response.statusText });
}

/** Logs a failure as one JSON object, without the values a database error holds. */
export function logError(event: string, error: unknown, data: Record<string, unknown> = {}) {
  console.error(JSON.stringify({ event, level: "error", ...data, error: describeError(error) }));
}

export function errorResponse(event: string, error: unknown, message = "An unexpected server error occurred.") {
  if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
  logError(event, error);
  return Response.json({ error: message }, { status: 500 });
}

/** Reads a body without trusting its declared size, so an oversized one is dropped while it arrives. */
export async function readBody(source: Request | Response, maxBytes: number) {
  const tooLarge = () => new HttpError(413, "The content is too large.");
  if (Number(source.headers.get("content-length")) > maxBytes) throw tooLarge();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  if (source.body) {
    for await (const chunk of source.body as ReadableStream<Uint8Array<ArrayBuffer>>) {
      size += chunk.byteLength;
      if (size > maxBytes) throw tooLarge();
      chunks.push(chunk);
    }
  }
  return new Response(new Blob(chunks), { headers: { "content-type": source.headers.get("content-type") ?? "" } });
}
