import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

import { getSession } from "#/lib/auth/guard";
import { getSimulationStream, sampleLoopKey } from "#/lib/simulation/cctv";
import { streamObject } from "#/lib/storage";

/** Serves a simulated CCTV feed's loop; the player maps the wall clock onto it. */
export const Route = createFileRoute("/samples/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const session = await getSession(request, env.DATABASE);
        if (!session) return new Response("Unauthorized.", { status: 401 });

        const stream = getSimulationStream(params.id);
        if (!stream) return new Response("Sample not found.", { status: 404 });

        const response = await streamObject(env.BUCKET, sampleLoopKey(stream.name), request, {
          contentType: "video/mp4",
          cacheControl: "private, max-age=86400",
        });
        return response ?? new Response("Sample not uploaded. Run `just samples`.", { status: 404 });
      },
    },
  },
});
