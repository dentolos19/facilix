# 0002. Deploy With Alchemy and Infisical

- Status: Accepted
- Date: 2026-12-20

## Context

Facilix deployed with the beta `cf` CLI from `src/app/cloudflare.config.ts`. A wrapper script applied D1 migrations before each upload, and every key of `src/app/.env` or `.env.production` was uploaded as a Worker secret. Initiate, Space Tekong, Denizen, and Pennywise, the user's other Cloudflare apps, deploy with Alchemy and read their secrets from Infisical. On December 20, 2026, the user asked to align Facilix with them and keep its data where it is, alongside the move to a single project in [0001](0001-single-project-monolith.md).

## Decision

[`alchemy.run.ts`](../../alchemy.run.ts) declares every resource with Alchemy 2.0.0-beta.88, the version the other apps pin:

- **Worker**: `Website.Vite` builds the TanStack Start app from `src/server.ts` with its own Cloudflare Vite plugin, so `vite.config.ts` registers only the app's plugins. The output goes to a new Worker named `facilix-app` (`facilix-app-<stage>` on other stages). The Worker enables `nodejs_compat`, which populates `process.env` from its secrets.
- **Data**: `D1.Database` with `migrations/`, and `R2.Bucket`.
- **Durable Object and Workflow**: the `Observer` class with SQLite storage and the `Processor` workflow, both hosted by the Worker.

The `production` stage adopts the resources deployed before Alchemy under their existing names: the `facilix` D1 database (`8d175dfa-86d8-46a5-8ab9-405e959dc896`), the `facilix` bucket, and the `facilix-processor` workflow. Other stages append their name and use `workers.dev`.

The `facilix` Worker that the `cf` CLI deployed is never adopted. Adopting a live Worker uploads a placeholder script that answers every request with a 503 until the real upload finishes; this broke Space Tekong's first deploy. Renaming a Worker already in state replaces it, which deletes the old one. Production instead cut over on December 20, 2026:

- **New Worker**: `facilix-app` was deployed from a workstation without its custom domain, on its `workers.dev` URL, against the production data, and was checked there with a test facility that was deleted afterward. No monitoring was running on the old Worker, so no segment from it reached the rebound `facilix-processor` workflow, which cannot process segments without a sample. The new `Observer` objects start empty, so monitoring stays off until someone starts it again.
- **Samples**: The prepared samples were uploaded to the production bucket with `just samples --remote`.
- **Domain**: `facilix.dennise.me` moved to `facilix-app` with the Workers domains API and `override_existing_origin`, with no failed requests, since Alchemy refuses a hostname attached to another Worker.
- **Old Worker**: At the user's request, the `facilix` Worker, its `facilix-server` and `facilix-simulator` container applications, and every Facilix image in the container registry were deleted on the day of the cutover.

The `cf` CLI recorded applied migrations in wrangler's `d1_migrations` table. Alchemy keeps its history in `__alchemy_migrations`. On the first deploy it found no `__alchemy_migrations`, so it copied the two `d1_migrations` rows into it, with their original timestamps, after checking each against a local file, and applied nothing else. `d1_migrations` stays as it is, frozen. The schema did not change in this move.

Application secrets live in the Facilix Infisical project (`f5f7d99c-c899-44b1-8a7b-9c54778c1a80`): `prod` for production and `dev` for every other stage. Stages other than production read a local `.env` instead when one exists. The Roboflow workflow IDs, which the browser also reads, are stored as `ROBOFLOW_OBJECT_MODEL` and `ROBOFLOW_VEHICLE_MODEL` and bound as `VITE_`-prefixed variables, which Vite inlines into the bundle.

Deployed state lives in the `facilix-state` Worker, encrypted with `ALCHEMY_PASSWORD`; `alchemy dev` keeps its state on the machine. The deploy workflow logs in to Infisical with GitHub's OIDC token through the shared `github-actions` identity. That identity trusts only `main`, and the workflow deploys only after the Quality Gate passes.

### Alternatives Considered

- **Keep the `cf` CLI.** It works, but Facilix would be the only app on it, and its secrets would stay in dotenv files.
- **Adopt the `facilix` Worker in place.** It serves a 503 placeholder during the deploy, and the Worker still carries the container bindings.
- **Detach the domain, then deploy.** The site is down until the new Worker attaches it.
- **Reset the migration history.** A new baseline would need a manual edit of the production bookkeeping, while Alchemy already converts wrangler's table.

## Consequences

- One file describes the infrastructure, and a stage is one command away for testing.
- Manual workflow runs deploy only `main`, because the Infisical identity trusts no other branch.
- Losing `ALCHEMY_PASSWORD` loses access to the secrets stored in state.
- The stack's adopt policy, which took over the pre-Alchemy resources, was removed afterward by [0004](0004-retention-and-hardening.md).
- To roll back:
  1. Redeploy `9540b25` with the `cf` CLI from `src/app`, with a `.env.production` rebuilt from Infisical `prod`. This recreates the `facilix` Worker and rebuilds its container images, which were deleted.
  2. Move the domain and workflow back to it.

  Writes made after the cutover stay in D1 and R2.

- The GitHub `Production` environment's secrets and variables, which the `cf` CLI deploy used, became unused at the cutover.
- On December 25, 2026, the production Worker was renamed in place from `facilix-app` to `facilix`, because the app's main resources share its plain name. Cloudflare kept the Worker's ID, domains, and data. Mentions of `facilix-app` in earlier text use the old name.

### References

- [Deployment](../guides/deployment.md)
- [Local Development](../guides/development.md)
- [Alchemy Deployment Workflow](../../.github/workflows/deploy.yml)
