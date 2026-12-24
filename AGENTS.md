# Agent Instructions

Facilix is a smart facility monitoring platform for a food factory, combining a facility map editor, CCTV intelligence plugins, sensor monitoring, and incident alerts in one dashboard. It runs as a Cloudflare Worker with D1, R2, a Durable Object, and Workflows.

## Commands

- `just check`: Lint, format, and type check with Bun. It can rewrite files.
- `just test`: Run every test against an in-memory SQLite database. It needs no services.
- `bun test tests/<topic>.test.ts`: Run one test file.
- `just secure`: Scan for leaked secrets, vulnerable dependencies, unsafe workflows, and risky code. It needs Docker and uv.
- `just drift`: Report changes made outside Alchemy to the production resources. Never repairs.
- `just samples`: Prepare the sample videos. Uploads them only with `--local` or `--remote`. See [CCTV Samples](docs/guides/development.md#cctv-samples).
- `just destroy`: Delete every resource of a stage. Refuses to run without an explicit `environment`.

## Rules

- Declare Worker bindings and secrets in [`alchemy.run.ts`](alchemy.run.ts), list each secret in `.env.template`, and add it to the `dev` and `prod` environments of the Facilix Infisical project. Never rename a production resource, and never give the app the name of a live Worker. See [0002](docs/decisions/0002-alchemy-and-infisical.md).
- Define the database schema in [`src/lib/database/schema.ts`](src/lib/database/schema.ts) and generate migrations with `bun scripts/generate.ts --name <change>`, not with drizzle-kit itself. See [Database](docs/guides/development.md#database).
- Check membership on the server for every facility, device, and asset, with the helpers in [`src/lib/functions/access.ts`](src/lib/functions/access.ts), and give every server function the `handleErrors` middleware. See [Access, Errors, and Limits](docs/guides/development.md#access-errors-and-limits).
- Never delete the videos and frames under `samples/` in R2, since every facility shares them. See [0003](docs/decisions/0003-cloudflare-media-services.md).
- Pushing to `main` deploys production. See [Deployment](docs/guides/deployment.md).

## Documentation

- [Product Specifications](PRODUCT.md)
- [Design System](DESIGN.md)
- [Documentation Guidelines](docs/README.md)
- [Local Development](docs/guides/development.md)
- [Deployment](docs/guides/deployment.md)
- [Security Checks](docs/guides/security-checks.md)
