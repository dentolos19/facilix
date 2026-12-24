# Deployment

A push to `main` deploys production once the [Quality Gate](../../.github/workflows/test.yml) passes. [Alchemy](https://alchemy.run) then builds the app, applies the migrations, and updates every resource declared in [`alchemy.run.ts`](../../alchemy.run.ts). Preview a deployment with `just plan`.

A second push waits for the running deployment, since stopping one halfway can leave it partly applied. A manual run of the workflow works only from `main`, the one branch Infisical trusts.

## Stages

`just environment=staging deploy` creates a separate copy of the app on a `workers.dev` URL, and `just environment=staging destroy` deletes it with its data. A new stage has no camera footage until its [samples](development.md#cctv-samples) are uploaded.

The stack adopts nothing, so a deployment fails when a resource name is already taken. To take over a resource on purpose, pass `--adopt` to `just plan` and `just deploy` once. Never adopt a live Worker, because it answers every request with a 503 until the upload finishes.

Production's database, bucket, and Worker are protected: a plan that would replace or delete them fails before anything changes. To do it on purpose, deploy without `protectProduction` first.

## Credentials

- Set `ALCHEMY_PASSWORD`, `CLOUDFLARE_ACCOUNT_ID`, and `CLOUDFLARE_API_TOKEN` in the shell. The token needs access to Workers Scripts, D1, R2, Workflows, and the zone's Workers routes and custom domains.
- `ALCHEMY_PASSWORD` encrypts the secrets in the deployment state. Losing it loses them. The state is in the `denizen-state` Worker, which every project shares; see [0007](../decisions/0007-shared-state-store.md).
- App secrets are in the `Facilix` Infisical project: `prod` for production and `dev` for every other stage. Connect once with `bunx alchemy profile edit --add Infisical`, or export an `INFISICAL_TOKEN`.
- Add a new secret to the Worker's `env`, to [`.env.template`](../../.env.template), and to both Infisical environments. A value under a `VITE_` name ends up in the browser's code, so never put a secret there.

## Drift

The [Alchemy Drift Check workflow](../../.github/workflows/drift.yml) fails, and GitHub emails the owner, when a resource was changed outside Alchemy (exit code 2) or could not be checked (3). Read the printed plan, then undo the change by hand or run `just deploy`. Passing `--yes` or `--repair` to `just drift` changes production.

## Data

Migrations run before the new version serves traffic, so each one must work with the version already running. Export the database from the D1 dashboard before a risky migration. D1 Time Travel can restore an earlier point.

Files in R2 have no such history. Destroying a stage deletes its bucket, samples included, and its event logs for good.

## Retention

The `Pruner` workflow deletes sensor readings, events, and recordings older than `RETENTION_DAYS` in [`src/lib/retention.ts`](../../src/lib/retention.ts) every day at 00:00 UTC. Lowering that number deletes more on the next run, and only D1 Time Travel can bring rows back, without their files. A large backlog takes several days.

Do not use an R2 lifecycle rule instead. It would expire the shared samples or nothing. See [0004](../decisions/0004-retention-and-hardening.md).
