import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

import { generateFacilityLayoutFromImage } from "#/lib/ai";
import { DAILY_AI_MESSAGE, spendAiRequest } from "#/lib/ai-usage.server";
import { getAccess } from "#/lib/auth/guard";
import { errorResponse, HttpError, readBody } from "#/lib/http.server";
import { parseGeneratedFacilityLayout } from "#/lib/layouts";
import { withinLimit } from "#/lib/rate-limit.server";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
// The form adds its boundaries and the canvas size to the image.
const MAX_REQUEST_BYTES = MAX_IMAGE_BYTES + 64 * 1024;
const SUPPORTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function dimension(value: FormDataEntryValue | null, fallback: number): number {
  if (typeof value !== "string") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const Route = createFileRoute("/api/layouts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const access = await getAccess(request, env.DATABASE);
          if (!access) throw new HttpError(401, "Sign in to continue.");
          if (!(await withinLimit(env.LAYOUT_LIMIT, access.userId))) {
            throw new HttpError(429, "Too many imports. Wait a minute and try again.");
          }

          const formData = await readForm(request);
          const image = formData.get("image");
          if (!(image instanceof File)) throw new HttpError(400, "Choose an image to import.");
          if (!SUPPORTED_IMAGE_TYPES.has(image.type)) throw new HttpError(415, "Use a JPEG, PNG, or WebP image.");
          if (image.size === 0 || image.size > MAX_IMAGE_BYTES) {
            throw new HttpError(413, "The image must be smaller than 8 MB.");
          }

          const canvas = {
            width: dimension(formData.get("canvasWidth"), 1000),
            height: dimension(formData.get("canvasHeight"), 700),
          };
          if (!(await spendAiRequest(env.DATABASE, access.userId))) throw new HttpError(429, DAILY_AI_MESSAGE);
          const result = await generateFacilityLayoutFromImage(
            new Uint8Array(await image.arrayBuffer()),
            image.type,
            canvas,
          );
          return Response.json(parseLayout(result, canvas));
        } catch (error) {
          return errorResponse(
            "layout_generation_failed",
            error,
            "Unable to read a layout from this image. Try again.",
          );
        }
      },
    },
  },
});

async function readForm(request: Request) {
  const body = await readBody(request, MAX_REQUEST_BYTES);
  return body.formData().catch(() => {
    throw new HttpError(400, "Choose an image to import.");
  });
}

function parseLayout(result: unknown, canvas: { width: number; height: number }) {
  try {
    return parseGeneratedFacilityLayout(result, canvas);
  } catch (error) {
    // The parser's messages describe the image, so they are safe to show.
    throw new HttpError(422, error instanceof Error ? error.message : "The image did not produce a layout.");
  }
}
