# Local Development

`just start` runs the Worker, D1, R2, the `Observer` Durable Object, and the workflows on this machine and creates nothing in Cloudflare. It reads secrets from Infisical's `dev` environment. A local `.env` overrides the values it lists. Delete `.alchemy/` to start again with an empty database and bucket.

`src/routeTree.gen.ts` is written by the running server. `bun x tsr generate` writes it without one.

## Secrets

Connect Alchemy to Infisical once.

```sh
bunx alchemy profile edit --add Infisical
```

To try another value, set only that one in `.env`. Without Infisical access, copy [`.env.template`](../../.env.template) to `.env` and fill in your own keys, or ask the owner for them. Production never reads `.env`.

## CCTV Samples

Simulated cameras play loops from R2, and no deployment uploads them. Preparing them needs ffmpeg and the `samples/*.mp4` files from Git LFS.

- **Local**: Run `just samples --local` while `just start` is running.
- **Production**: Run `just samples --remote` with `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the shell. Add `--bucket <name>` for another stage.

To add or change a sample, put the MP4 in `samples/`, list it in [`samples/videos.json`](../../samples/videos.json), and upload it to each bucket again. The script writes the loop's `periodSec` into the catalog, so commit it. See [0003](../decisions/0003-cloudflare-media-services.md).

## Monitoring

While a facility is monitored, the alarm of its `Observer` polls the sensors and records a segment of each camera every 30 seconds. See [`src/lib/monitoring/monitor.ts`](../../src/lib/monitoring/monitor.ts).

The `Processor` workflow caches paid detections and AI analyses in R2 beside each sample, so each chunk is analyzed once for each set of plugin settings. The cache keys come from the Roboflow workflow, the prompt, and its context, so changing the shape of those pays for every analysis again. To force a new one, delete the sample's `detections/`, `summary/`, or `analysis/` files, but never its loop, chunks, or frames.

## Database

- After changing [`schema.ts`](../../src/lib/database/schema.ts), run `bun x drizzle-kit generate --name <change>`. The migration applies on the next `just start` or deployment. Never edit one that has been deployed.
- Declare a unique column as a named `uniqueIndex`, not with `.unique()`, which would rebuild the table. See [0008](../decisions/0008-drizzle-v1.md).
- D1 is SQLite and has no interactive transactions. Send related statements as one `batch`, which applies as a whole.
- A statement takes at most 100 bound parameters. Insert rows in chunks, and match many IDs with `idList` from [`src/lib/database/index.ts`](../../src/lib/database/index.ts).
- Tests run against an in-memory SQLite database with every migration and D1's limits applied.

## Access, Errors, and Limits

- The pages' redirects only decide what to show, so every server function, route, and WebSocket checks the session and membership itself. The `Observer` trusts whoever reaches it, so [`src/lib/observer.server.ts`](../../src/lib/observer.server.ts) checks each WebSocket first.
- The text of an `HttpError` reaches the user. Anything else is logged and replaced with a generic message.
- Call [`src/lib/ai-usage.server.ts`](../../src/lib/ai-usage.server.ts) right before any new request to a paid model. It enforces the daily limit, since the rate limit bindings count at most a minute and let requests through when they fail. See [0006](../decisions/0006-daily-ai-limit.md).
- Rate limit namespace IDs are shared across the Cloudflare account. 1700 to 1799 belong to Facilix.
