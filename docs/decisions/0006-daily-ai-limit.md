# 0006. Limit AI Requests per Account and Day

- Status: Accepted
- Date: 2026-12-24

## Context

Anyone can sign up, and every chat message, media inspection, layout import, and new scene analysis is a paid OpenRouter request. The rate limit bindings only count 10 or 60 seconds, so an account that stayed just below them could send more than 20,000 chat messages a day.

## Decision

An account can make 200 AI requests per UTC day, set by `DAILY_AI_REQUESTS` in [`src/lib/ai-usage.server.ts`](../../src/lib/ai-usage.server.ts).

- **Counter**: The `ai_usage` table holds one row per account with its latest day and count. One upsert checks and counts, so parallel requests cannot pass the limit, and a new day overwrites the row, so nothing needs pruning.
- **What counts**: One per chat message, media inspection, layout import, and scene analysis that the sample cache cannot answer. An answer from the cache is free and does not count.
- **Who pays for scenes**: Nobody asks for a scene analysis, so it counts toward the facility's longest-standing member, who created it. More facilities do not raise the limit.
- **Failures**: A request counts even when the model fails, because it may still be billed. If D1 is down, the request fails like the rest of the app.

### Alternatives Considered

- **A limit per facility**: One account can create any number of facilities.
- **Counting tokens or cost**: It is closer to the bill, but the cost is only known after the request, so parallel requests would pass the limit.
- **A Durable Object per account**: It counts as safely, but adds a class and a namespace for one number.

## Consequences

- A chat message can make up to eight model calls, so the limit bounds the cost of an account without fixing it.
- Someone with several accounts gets the limit for each. Sign-ups are limited per IP.
- When the creator of a facility uses up their requests, new scene analyses stop until 00:00 UTC. Object detection and cached analyses continue.
