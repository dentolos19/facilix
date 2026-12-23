# Agent Instructions

Facilix is a smart facility monitoring and operations platform for a food factory, combining a facility map editor, CCTV intelligence plugins, sensor monitoring, and incident alerts in one dashboard. It runs as the `facilix-app` Cloudflare Worker at [facilix.dennise.me](https://facilix.dennise.me), deployed with Alchemy.

## Commands

- `just setup`: Install dependencies and generate the route tree.
- `just install`: Install dependencies from the frozen lockfile and generate the route tree.
- `just start`: Run the app through `alchemy dev` on port 3000, with local D1, R2, Durable Objects, and workflows, applying migrations first.
- `just check`: Lint, format, and type check with Bun.
- `just test`: Run the Bun tests in `tests/`, which need no services.
- `just secure`: Scan for leaked secrets, vulnerable dependencies, unsafe workflows, and risky code. See [Security Checks](docs/guides/security-checks.md).
- `just plan`: Preview what `just deploy` would create, adopt, or change.
- `just drift`: Report resources that changed outside Alchemy, without repairing them.
- `just deploy`: Create or update every resource, apply migrations, and deploy with Alchemy, using secrets from Infisical. Set `environment=<name>` to deploy another stage.
- `just samples`: Prepare the sample videos with ffmpeg and upload them to R2, with `--local` for `just start` or `--remote` for production. See [Local Development](docs/guides/development.md).
- `just destroy`: Delete every resource of a stage. Refuses to run without an explicit `environment`.

## Stack

TanStack Start with React 19 on Cloudflare Workers (D1, R2, Durable Objects, and Workflows), deployed with Alchemy and Infisical, with Drizzle, Better Auth, OpenRouter, Roboflow, shadcn/ui, Tailwind CSS 4, and Bun. There are no containers: monitoring runs in the `Observer` Durable Object, and simulated cameras and sensors run in the Worker. See [0001](docs/decisions/0001-single-project-monolith.md).

## Rules

- Declare Worker bindings and secrets in [`alchemy.run.ts`](alchemy.run.ts), list each secret in `.env.template`, and add it to the `dev` and `prod` environments of the Facilix Infisical project. Keep production resource names unchanged, since they match the resources deployed before Alchemy, and never give the App the name of a live Worker. Monitoring history is deleted after `RETENTION_DAYS` in [`src/lib/retention.ts`](src/lib/retention.ts); never prune reference data. See [0002](docs/decisions/0002-alchemy-and-infisical.md).
- Define the database schema in [`src/lib/database/schema.ts`](src/lib/database/schema.ts), generate migrations into `migrations/` with `bun scripts/generate.ts --name <name>`, and never edit or rename one that has been deployed.
- Check membership on the server for every facility, device, and asset, with the helpers in [`src/lib/functions/access.ts`](src/lib/functions/access.ts), and give every server function the `handleErrors` middleware. See [Access, Errors, and Limits](docs/guides/development.md#access-errors-and-limits).
- Keep the sample catalog in [`samples/videos.json`](samples/videos.json) and its videos in Git LFS. After changing a sample, run `just samples` again for each bucket. Never delete assets under `samples/` in R2, since every facility shares them. See [0003](docs/decisions/0003-cloudflare-media-services.md).

## Documentation

- [Product Specifications](PRODUCT.md)
- [Design System](DESIGN.md)
- [Documentation Guidelines](docs/README.md)
- [Local Development](docs/guides/development.md)
- [Deployment](docs/guides/deployment.md)
- [Security Checks](docs/guides/security-checks.md)
