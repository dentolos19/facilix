import { chat } from "@tanstack/ai";
import { createOpenRouterText } from "@tanstack/ai-openrouter";
import { env } from "cloudflare:workers";
import { z } from "zod";

import { toBase64 } from "#/lib/base64";
import { createLogger } from "#/lib/logs";

const log = createLogger("openrouter");

const BASE_URL = "https://openrouter.ai/api/v1";
const OPENROUTER_TIMEOUT_MS = 45_000;

type ChatModel = Parameters<typeof createOpenRouterText>[0];

function requireApiKey(): string {
  if (!env.OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY is not configured. Set it in the deployment environment.");
  }
  return env.OPENROUTER_API_KEY;
}

/** TanStack AI adapter configured with the same OpenRouter model and credentials. */
export function createChatAdapter() {
  return createOpenRouterText(env.OPENROUTER_MODEL as ChatModel, requireApiKey(), {
    appTitle: env.OPENROUTER_TITLE,
    httpReferer: env.OPENROUTER_REFERER,
  });
}

/** The minimal content-part shapes we send to OpenRouter. */
type TextPart = { type: "text"; text: string };
type ImagePart = { type: "image_url"; image_url: { url: string } };
type VideoPart = { type: "video_url"; video_url: { url: string } };
type ContentPart = TextPart | ImagePart | VideoPart;

type ChatRequest = {
  model: string;
  messages: { role: "user"; content: ContentPart[] }[];
  max_tokens: number;
  temperature: number;
  provider?: { only: string[]; allow_fallbacks: false };
  response_format?: { type: "json_object" };
  stream: false;
};

type ChatResponse = {
  choices?: { finish_reason?: string | null; message?: { content?: string | null } }[];
  error?: { message?: string; code?: number };
};

const FacilityLayoutOutputSchema = z.object({
  facilityName: z.string(),
  items: z.array(
    z.object({
      id: z.string(),
      type: z.enum(["Zone", "CCTV", "Sensor", "Signal"]),
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number(),
      zoneId: z.string().nullable(),
      name: z.string(),
      status: z.string(),
      notes: z.string(),
      props: z.object({}).passthrough(),
    }),
  ),
});

function toDataUrl(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${toBase64(bytes)}`;
}

/** Sends one completion request. OpenRouter's error text goes to the logs only, because callers store what is thrown. */
async function requestCompletion(
  parts: ContentPart[],
  options: { maxTokens: number; json?: boolean },
): Promise<{ content: string | null; finishReason?: string | null }> {
  const model = env.OPENROUTER_MODEL;
  const request: ChatRequest = {
    model,
    messages: [{ role: "user", content: parts }],
    max_tokens: options.maxTokens,
    temperature: 0.2,
    ...(options.json ? { response_format: { type: "json_object" } } : {}),
    ...(model.startsWith("qwen/") ? { provider: { only: ["alibaba"], allow_fallbacks: false } } : {}),
    stream: false,
  };

  const startedAt = Date.now();
  const signal = AbortSignal.timeout(OPENROUTER_TIMEOUT_MS);
  const send = async () => {
    try {
      return await fetch(`${BASE_URL}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${requireApiKey()}`,
          "Content-Type": "application/json",
          "HTTP-Referer": env.OPENROUTER_REFERER,
          "X-OpenRouter-Title": env.OPENROUTER_TITLE,
        },
        body: JSON.stringify(request),
        signal,
      });
    } catch (error) {
      throw new Error(`OpenRouter request failed after ${Date.now() - startedAt} ms.`, { cause: error });
    }
  };

  let response = await send();
  if (response.status === 400 && options.json) {
    log.warn("openrouter_json_mode_rejected", { model, response: (await response.text()).slice(0, 200) });
    delete request.response_format;
    response = await send();
  }

  if (!response.ok) {
    const { status } = response;
    log.error("openrouter_request_failed", { model, status, response: (await response.text()).slice(0, 200) });
    throw new Error(`OpenRouter returned HTTP ${status}.`);
  }

  const payload = (await response.json()) as ChatResponse;
  if (payload.error?.message) {
    const { code, message } = payload.error;
    log.error("openrouter_request_failed", { model, code, response: message.slice(0, 200) });
    throw new Error(`OpenRouter returned error ${code ?? "unknown"}.`);
  }

  const choice = payload.choices?.[0];
  const content = typeof choice?.message?.content === "string" ? choice.message.content.trim() : null;
  log.info("openrouter_request_completed", {
    model,
    outputLength: content?.length ?? 0,
    durationMs: Date.now() - startedAt,
  });
  return { content: content || null, finishReason: choice?.finish_reason };
}

/** Asks the model about an image or a video. Gives `null` when it answers nothing. */
export async function describeMedia(
  bytes: Uint8Array,
  mimeType: string,
  prompt: string,
  options: { maxTokens: number },
): Promise<string | null> {
  const url = toDataUrl(bytes, mimeType);
  const { content } = await requestCompletion(
    [
      { type: "text", text: prompt },
      mimeType.startsWith("video/")
        ? { type: "video_url", video_url: { url } }
        : { type: "image_url", image_url: { url } },
    ],
    options,
  );
  return content;
}

/**
 * Convert a floor plan, site plan, sketch, or facility photo into the JSON
 * consumed by the facility canvas. The caller validates and normalizes the
 * model response before it reaches editor state.
 */
export async function generateFacilityLayoutFromImage(
  bytes: Uint8Array,
  mimeType: string,
  target: { width: number; height: number },
): Promise<z.infer<typeof FacilityLayoutOutputSchema>> {
  const prompt = `Analyze this facility image and build a practical 2D facility layout for a ${target.width} by ${target.height} pixel canvas.

Identify labeled or visually distinct rooms and operational areas as Zone rectangles. Add CCTV, Sensor, or Signal items only when the image clearly shows or labels those devices.

Return ONLY valid JSON with this exact top-level shape:
{
  "facilityName": "Name inferred from the image, or Imported facility",
  "items": [
    {
      "id": "zone-1",
      "type": "Zone",
      "x": 20,
      "y": 20,
      "width": 300,
      "height": 180,
      "zoneId": null,
      "name": "Loading Bay",
      "status": "—",
      "notes": "Optional short explanation",
      "props": { "iconColor": "#3b82f6", "zoneType": "loading-bay" }
    },
    {
      "id": "camera-1",
      "type": "CCTV",
      "x": 80,
      "y": 70,
      "width": 36,
      "height": 36,
      "zoneId": "zone-1",
      "name": "Loading Bay Camera",
      "status": "unknown",
      "notes": "",
      "props": {}
    }
  ]
}

Rules:
- type must be exactly Zone, CCTV, Sensor, or Signal.
- For every Zone, set props.zoneType to one of these values based on visible labels or room purpose: "generic", "office", "car-park", "factory-floor", "warehouse", "loading-bay", "storage", "lobby", "meeting-room", "break-room", "server-room", "laboratory". Default to "generic" if purpose is unclear.
- Keep every item within the target canvas.
- Use the image's relative geometry and adjacency; do not stack zones on top of each other unless the image does.
- Use unique string IDs. Set each device's zoneId to the containing Zone ID when applicable.
- Prefer a useful simplified layout over invented detail.
  - Do not include markdown or commentary.`;

  return chat({
    adapter: createChatAdapter(),
    messages: [
      {
        role: "user",
        content: [
          { type: "text", content: prompt },
          { type: "image", source: { type: "url", value: toDataUrl(bytes, mimeType) } },
        ],
      },
    ],
    modelOptions: {
      maxCompletionTokens: 5000,
      temperature: 0.2,
    },
    outputSchema: FacilityLayoutOutputSchema,
  });
}

// ─── Scene alert analysis ────────────────────────────────────────────────

export interface SceneEvidence {
  label: string;
  confidence: number;
  box?: { xmin: number; ymin: number; xmax: number; ymax: number };
}

interface SceneAlertMatch {
  description: string;
  matched: boolean;
  confidence?: number;
  evidence?: SceneEvidence[];
}

interface SceneAlertAnalysis {
  summary: string;
  matches: SceneAlertMatch[];
}

/**
 * Checks a video against descriptions of what should raise an alert. `guidance` holds the plugins' own instructions, and
 * `context` what the vision model found. Gives `null` when the answer cannot be read.
 */
export async function analyzeSceneAlerts(
  bytes: Uint8Array,
  mimeType: string,
  descriptions: string[],
  context: string,
  guidance: string,
): Promise<SceneAlertAnalysis | null> {
  const descriptionList = descriptions.map((d, i) => `${i + 1}. "${d}"`).join("\n");

  const systemPrompt = `You are a CCTV scene analysis assistant. Analyze the video and evaluate whether each described scenario is present.

For each description, determine:
- Whether the scene MATCHES the description (true/false)
- A confidence score (0-1)
- Evidence: list any objects/people/activities that support or contradict the match, with bounding box coordinates if visible

Respond ONLY with valid JSON in this exact format:
{
  "summary": "Brief overall scene description",
  "matches": [
    {
      "description": "<the description being evaluated>",
      "matched": true/false,
      "confidence": 0.0-1.0,
      "evidence": [
        { "label": "object label", "confidence": 0.0-1.0, "box": { "xmin": N, "ymin": N, "xmax": N, "ymax": N } }
      ]
    }
  ]
}

Rules:
- Evaluate each description independently
- bounding boxes should be in pixel coordinates relative to the video frame
- confidence should reflect how certain you are about the match
- evidence should list specific visual elements that support your judgment`;

  const userPrompt = `${guidance}

Evaluate the following scenarios against this CCTV video:

${descriptionList}${context}`;

  const result = await requestJson(
    [
      { type: "text", text: systemPrompt },
      { type: "text", text: userPrompt },
      { type: "video_url", video_url: { url: toDataUrl(bytes, mimeType) } },
    ],
    { maxTokens: 1500 },
  );

  return parseSceneAlertAnalysis(result);
}

function parseSceneAlertAnalysis(result: string | null): SceneAlertAnalysis | null {
  if (!result) return null;
  try {
    const parsed = JSON.parse(result) as SceneAlertAnalysis;
    if (typeof parsed.summary !== "string" || !Array.isArray(parsed.matches)) return null;
    return parsed;
  } catch {
    log.error("scene_analysis_unparsable", { outputLength: result.length });
    return null;
  }
}

function parseJsonObject(value: string): string | null {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? value : null;
  } catch {
    return null;
  }
}

function findJsonObjectEnd(value: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < value.length; index += 1) {
    const character = value[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
    } else if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }

  return -1;
}

/** Extract the first valid JSON object, even when a model adds surrounding prose. */
function extractJsonObject(value: string): string | null {
  const direct = parseJsonObject(value);
  if (direct) return direct;

  for (let start = value.indexOf("{"); start >= 0; start = value.indexOf("{", start + 1)) {
    const end = findJsonObjectEnd(value, start);
    if (end < 0) return null;

    const extracted = parseJsonObject(value.slice(start, end + 1));
    if (extracted) return extracted;
  }

  return null;
}

/** Calls OpenRouter expecting a JSON object. */
async function requestJson(parts: ContentPart[], options: { maxTokens: number }): Promise<string | null> {
  const { content, finishReason } = await requestCompletion(parts, { ...options, json: true });
  const extracted = content ? extractJsonObject(content) : null;
  if (!extracted) log.warn("openrouter_json_missing", { finishReason, outputLength: content?.length ?? 0 });
  return extracted;
}
