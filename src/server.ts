import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { env } from "cloudflare:workers";

import { secureResponse } from "#/lib/http.server";
import { connectObserver } from "#/lib/observer.server";
import { limitAuthRequest } from "#/lib/rate-limit.server";
import { isSampleAsset } from "#/lib/simulation/cctv";

export { Observer } from "#/lib/bindings/observer";
export { Processor } from "#/lib/bindings/processor";
export { Pruner } from "#/lib/bindings/pruner";

export default createServerEntry({
  async fetch(request) {
    // Development only: `just samples --local` uploads sample objects into the local R2 bucket, which has no S3
    // endpoint under `alchemy dev`. The production build drops this block.
    if (import.meta.env.DEV && request.method === "PUT") {
      const response = await uploadSample(request);
      if (response) return response;
    }

    return secureResponse(
      (await connectObserver(request, env)) ??
        (await limitAuthRequest(request, env.AUTH_LIMIT)) ??
        (await handler.fetch(request)),
    );
  },
});

async function uploadSample(request: Request) {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith("/api/dev/objects/")) return;
  const key = decodeURIComponent(pathname.slice("/api/dev/objects/".length));
  if (!isSampleAsset(key) || key.includes("..")) return new Response("Forbidden.", { status: 403 });
  await env.BUCKET.put(key, request.body, {
    httpMetadata: { contentType: request.headers.get("content-type") ?? "application/octet-stream" },
  });
  return new Response(null, { status: 204 });
}
