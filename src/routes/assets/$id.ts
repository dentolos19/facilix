import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";

import { canAccessAsset, getAccess } from "#/lib/auth/guard";
import { createDatabase, schema } from "#/lib/database";
import { isSampleAsset } from "#/lib/simulation/cctv";
import { streamObject } from "#/lib/storage";

export const Route = createFileRoute("/assets/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        return streamAsset(params.id, request);
      },
    },
  },
});

function encodeContentDispositionFilename(filename: string) {
  return encodeURIComponent(filename).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function getAttachmentContentDisposition(filename: string) {
  const fallback = filename.replace(/["\\\r\n]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeContentDispositionFilename(filename)}`;
}

async function streamAsset(id: string, request: Request): Promise<Response> {
  if (!id) {
    return new Response("Missing asset id.", { status: 400 });
  }

  const access = await getAccess(request, env.DATABASE);
  if (!access) {
    return new Response("Unauthorized.", { status: 401 });
  }
  // Shared samples belong to every facility. Another facility's asset looks the same as one that does not exist.
  if (!isSampleAsset(id) && !(await canAccessAsset(access, id, env.DATABASE))) {
    return new Response("Asset not found.", { status: 404 });
  }

  const db = createDatabase(env.DATABASE);
  const [record] = await db.select().from(schema.asset).where(eq(schema.asset.id, id)).limit(1);

  if (!record) {
    return new Response("Asset not found.", { status: 404 });
  }

  const response = await streamObject(env.BUCKET, record.id, request, {
    contentType: record.type || undefined,
  });

  if (!response) {
    return new Response("Asset not found.", { status: 404 });
  }
  if (!response.headers.has("cache-control")) response.headers.set("cache-control", "private, no-cache");

  // Serve as attachment download for browser-initiated requests (e.g. images).
  // For <video> elements the content-disposition header is ignored.
  if (response.status === 200 && request.headers.get("Accept")?.includes("text/html")) {
    response.headers.set("content-disposition", getAttachmentContentDisposition(record.name));
  }

  return response;
}
