# Local Development

This guide covers what goes beyond the [README Setup](../../README.md#setup): the local stage, samples, monitoring, the database, and checks. Product behavior is in [`PRODUCT.md`](../../PRODUCT.md).

## Local Stage

- `just start` runs `alchemy dev` from [`alchemy.run.ts`](../../alchemy.run.ts) on port 3000. The Worker, D1, R2, the `Observer` Durable Object, and the `Processor` workflow run on this machine, and the stage's state stays in `.alchemy/`.
- The local stage is named after the user, such as `dev_dennise`. It reads Infisical's `dev` environment, or `.env` when one exists.
- D1 applies every migration in `migrations/` when `just start` begins. Delete `.alchemy/` to start again with an empty database and bucket.

## CCTV Samples

Simulated cameras need their samples in R2. With `just start` running, run `just samples --local`. It needs ffmpeg and the `samples/*.mp4` files from Git LFS. The script turns each sample into a loop whose length is a multiple of 30 s, cuts it into 30 s chunks and 1 fps frames, caches the output in `.tmp/samples/`, writes each loop's `periodSec` into [`samples/videos.json`](../../samples/videos.json), and uploads through a route that exists only in development builds. See [ADR 0003](../decisions/0003-cloudflare-media-services.md).

To add a sample, put the MP4 in `samples/`, add an entry to `samples/videos.json`, and run `just samples --local`. Commit the catalog with its new `periodSec`, then upload it to each deployed bucket with `just samples --remote`.

## Monitoring

Starting monitoring on a facility stores a schedule in its `Observer` Durable Object, whose alarm then polls sensors, posts a heartbeat every 120 s, and records a segment for each camera at every 30 s clock boundary. Stopping it clears the schedule, so an idle facility costs nothing. The logic lives in [`src/lib/monitoring/monitor.ts`](../../src/lib/monitoring/monitor.ts).

- Simulated sensors are a pure function of the device and the time, in [`src/lib/simulation/sensors.ts`](../../src/lib/simulation/sensors.ts).
- A simulated camera's live view maps the clock onto its loop, and its segment for a window is the chunk that was playing, so the recording matches what viewers saw.
- The `Processor` runs Roboflow on the chunk's frames and caches the detections, and any OpenRouter analysis, in R2 under `samples/<id>/`, so each chunk is analyzed once until its plugins change. Delete those cache prefixes to force a new analysis.

## Database

- Define tables in [`src/lib/database/schema.ts`](../../src/lib/database/schema.ts), then run `bun scripts/generate.ts --name <change>`. drizzle-kit keeps its journal in `drizzle/meta`, and the script moves the new SQL file into `migrations/`, which Alchemy applies on the next `just start` or `just deploy`. Never edit or rename a migration that has been deployed.
- D1 is SQLite and has no interactive transactions. Send related statements as one `batch`, which D1 applies atomically.

- A statement takes at most 100 bound parameters. Insert rows in chunks, and match many IDs with `idList` from [`src/lib/database/index.ts`](../../src/lib/database/index.ts).

## Access, Errors, and Limits

- A user sees only the facilities they are a member of; admins see all. The pages' redirects only decide what to show, so every server function, route, and WebSocket checks the session and membership itself. The Worker checks a WebSocket in [`src/lib/observer.server.ts`](../../src/lib/observer.server.ts) before it reaches the `Observer`, which does not check again.
- The text of an `HttpError` reaches the user. Anything else is logged as one JSON object and replaced with a generic message.
- Rate limit bindings in `alchemy.run.ts` cap sign-ins per IP, chat and layout imports per user, and scene analyses per facility. A limiter that fails lets the request through. These bindings count at most a minute, so [`src/lib/ai-usage.server.ts`](../../src/lib/ai-usage.server.ts) also counts every paid AI request in D1 and stops an account at `DAILY_AI_REQUESTS` per UTC day. Call it right before any new request to a paid model. See [0006](../decisions/0006-daily-ai-limit.md). The namespace IDs 1700 to 1799 belong to Facilix, since IDs are shared across the Cloudflare account.

## Bindings and Secrets

Bindings and secrets are declared on the Worker's `env` in `alchemy.run.ts`. Code reads them with `import { env } from "cloudflare:workers"`. [`src/worker-env.ts`](../../src/worker-env.ts) types `Env` from the stack, so there is no generated types file.

## Checks

- `just check` runs lint fixes, formatting, and type checks with Bun. It can rewrite files.
- `just test` runs the suites in `tests/*.test.ts`. They use `bun:sqlite` with the migrations and D1's limits applied, and in-memory stand-ins for R2 and `fetch`, so they need no services.
- `just secure` runs the [security checks](security-checks.md).
- The [Quality Gate](../../.github/workflows/test.yml) runs `just check` and `just test` on pull requests and before every deployment.
