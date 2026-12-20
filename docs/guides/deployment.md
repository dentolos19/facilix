# Deployment

[Alchemy](https://alchemy.run) deploys every Cloudflare resource from [`alchemy.run.ts`](../../alchemy.run.ts): the `facilix-app` Worker on `facilix.dennise.me`, built from the TanStack Start app by `Website.Vite`, the D1 database, the R2 bucket, the `Observer` Durable Object, and the `Processor` workflow. It builds the app, applies the migrations in `migrations/` to D1, and creates or updates everything in one step. See [ADR 0002](../decisions/0002-alchemy-and-infisical.md).

| Command                           | Action                                                               |
| --------------------------------- | -------------------------------------------------------------------- |
| `just plan`                       | Preview the changes `just deploy` would make, with the same options. |
| `just deploy`                     | Deploy the `production` stage with Infisical's `prod` secrets.       |
| `just environment=staging deploy` | Deploy a separate `staging` stage with Infisical's `dev` secrets.    |
| `just environment=<name> destroy` | Delete every resource of a stage. Without `environment`, it refuses. |
| `just samples --remote`           | Prepare the CCTV samples and upload them to the `facilix` bucket.    |

## Stages

`environment` selects the stage. An empty environment or `production` deploys the `production` stage; any other name deploys its own stage. `workerName` in `alchemy.run.ts` is the only hard-coded name, and every resource name derives from it.

| Resource       | Production               | Other Stages, Such as `staging`  |
| -------------- | ------------------------ | -------------------------------- |
| Worker         | `facilix-app`            | `facilix-app-staging`            |
| D1 Database    | `facilix`                | `facilix-staging`                |
| R2 Bucket      | `facilix`                | `facilix-staging`                |
| Workflow       | `facilix-processor`      | `facilix-processor-staging`      |
| Durable Object | `Observer` on the Worker | `Observer` on the stage's Worker |
| Domain         | `facilix.dennise.me`     | The stage's `workers.dev` URL    |

The `production` stage adopts the database, bucket, and workflow deployed before Alchemy under these names, keeping their data. The App is a new Worker, `facilix-app`, which replaced the `facilix` Worker that the `cf` CLI deployed; never give it the name of a live Worker, since the stack would adopt it.

Deployed stages keep their state in Cloudflare, in the `facilix-state` Worker, so CI and every machine with the Cloudflare credentials share it. Secrets stored in state are encrypted with `ALCHEMY_PASSWORD`; keep it in a password manager, since losing it loses access to them. The deployment token needs access to Workers Scripts, D1, R2, Workflows, and the Workers routes and custom domains of the `dennise.me` zone.

## Secrets

Application secrets live in the `Facilix` project in [Infisical](https://infisical.com): the `production` stage reads the `prod` environment, and every other stage reads `dev` unless a local `.env` exists. `production` never reads `.env`. The keys are listed in [`.env.template`](../../.env.template). Add any new key to the Worker's `env` in `alchemy.run.ts`, to `.env.template`, and to both Infisical environments.

- `BETTER_AUTH_URL` is the stage's public URL. Set it in a stage's secrets before signing in on that stage, since the `dev` value points at `http://localhost:3000`.
- `VISION_OBJECT_MODEL` and `VISION_VEHICLE_MODEL` are Roboflow workflow IDs that the browser also reads, so the Worker receives them as `VITE_VISION_OBJECT_MODEL` and `VITE_VISION_VEHICLE_MODEL`, which Vite inlines into the bundle. They are not secret.

Supply `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and `ALCHEMY_PASSWORD` through the process environment. Locally, connect a machine identity once with `bunx alchemy profile edit --add Infisical`, or export an `INFISICAL_TOKEN`.

## CCTV Samples

Simulated cameras play loops prepared from `samples/` and stored in R2 under `samples/`. See [ADR 0003](../decisions/0003-cloudflare-media-services.md). Deployments do not upload them: run `just samples --remote` once per bucket, and again after adding or changing a sample. It needs ffmpeg, Git LFS, and `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the shell, and skips objects already uploaded from this machine. Use `--bucket <name>` for another stage's bucket.

## Automatic Deployment

A push to `main` runs the [Alchemy Deployment workflow](../../.github/workflows/deploy.yml) after the [Quality Gate](../../.github/workflows/test.yml) passes. It uses the GitHub `Production` environment, sets the deployment credentials from repository secrets, logs into Infisical with its OIDC token through the machine identity in `INFISICAL_IDENTITY_ID`, and runs `just deploy --yes`, since a push to `main` approves the plan printed in the log. A manual run deploys the selected branch, but the Infisical identity trusts only `main`, so a manual run from another branch fails before deploying.

## Data

- Migrations run on every deploy, before the new Worker version serves traffic, so keep each migration compatible with the running version.
- Alchemy records applied migrations in `__alchemy_migrations`. The `d1_migrations` table holds the history written by the `cf` CLI; Alchemy copies it once on the first deploy and never writes to it again. See [ADR 0002](../decisions/0002-alchemy-and-infisical.md).
- Before a risky migration, export the stage's database from the D1 dashboard, and use D1 Time Travel to restore it to an earlier point when a release corrupts data.
- R2 and Durable Object data are not versioned. Destroying a stage deletes its bucket, samples included, and its event logs.
