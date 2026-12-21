import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { env } from "cloudflare:workers";

import { isSampleAsset } from "#/lib/simulation/cctv";

export { Observer } from "#/lib/bindings/observer";
export { Processor } from "#/lib/bindings/processor";
export { Pruner } from "#/lib/bindings/pruner";

export default createServerEntry({
  async fetch(request) {
    const url = new URL(request.url);

    // Intercept Observer DO requests (WebSocket upgrades + plain GET)
    // path: /api/facility/:id/observer/ws
    const observerMatch = url.pathname.match(/^\/api\/facility\/([^/]+)\/observer\/ws$/);
    if (observerMatch) {
      const [, facilityId] = observerMatch;
      const stub = env.OBSERVER.getByName(facilityId);
      return stub.fetch(request);
    }

    // Development only: `just samples --local` uploads sample objects into the
    // local R2 bucket, which has no S3 endpoint under `alchemy dev`.
    if (import.meta.env.DEV && url.pathname.startsWith("/api/dev/objects/") && request.method === "PUT") {
      const key = decodeURIComponent(url.pathname.slice("/api/dev/objects/".length));
      if (!isSampleAsset(key) || key.includes("..")) return new Response("Forbidden.", { status: 403 });
      await env.BUCKET.put(key, request.body, {
        httpMetadata: { contentType: request.headers.get("content-type") ?? "application/octet-stream" },
      });
      return new Response(null, { status: 204 });
    }

    return handler.fetch(request);
  },
});
