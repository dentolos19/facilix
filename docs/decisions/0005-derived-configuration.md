# 0005. Derive Configuration From the Deployment

- Status: Accepted
- Date: 2026-12-21

## Context

The OpenRouter attribution, `OPENROUTER_REFERER` and `OPENROUTER_TITLE`, was kept in Infisical even though it is not secret and follows from the deployment: the referer is the URL the app is served at, and the title is the app's name. Each stage needed its own hand-set values, and a preview stage reported itself to OpenRouter as production. [0004](0004-retention-and-hardening.md) already derives `BETTER_AUTH_URL` the same way.

## Decision

`alchemy.run.ts` derives both keys and binds them on the Worker as plain variables under the same names, so the app reads them unchanged.

- **Referer**: Production sets `https://facilix.dennise.me`, and every other stage uses `Worker.URL`, the `workers.dev` address when deployed and the dev server under `alchemy dev`. It shares one value with `BETTER_AUTH_URL`.
- **Title**: Production sets `Facilix`, `alchemy dev` (detected by `ALCHEMY_DEV`) sets `Facilix (Development)`, and every other stage sets `Facilix (Preview)`.

API keys, auth secrets, and model names stay in Infisical.

### Alternatives Considered

- **Keeping them in Infisical**: Each stage would need its own values, and a missing or copied value would misattribute requests.
- **Constants in app code**: The app cannot tell production from a preview stage on its own, while the stack knows the stage and URL.

## Consequences

- A new stage attributes its OpenRouter requests correctly without setup.
- `OPENROUTER_REFERER` and `OPENROUTER_TITLE` are no longer read from Infisical and can be deleted from its `prod` and `dev` environments after the next deploy.

### References

- [Deployment](../guides/deployment.md)
