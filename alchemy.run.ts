import { existsSync } from "node:fs";

import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Infisical from "@alchemy.run/infisical";
import * as Alchemy from "alchemy";
import * as Secrets from "alchemy/Secrets";
import { Stack } from "alchemy/Stack";
import { passphraseEncryption } from "alchemy/State/PassphraseEncryption";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import type { Observer } from "./src/lib/bindings/observer.ts";

const workerName = "facilix";
const productionStage = "production";
const infisicalProject = "f5f7d99c-c899-44b1-8a7b-9c54778c1a80";
const domain = "facilix.dennise.me";

/**
 * Derives every resource name from `workerName`: the app Worker is `facilix-app`, the workflow `facilix-processor`,
 * and the database and bucket `facilix`. Production keeps the data resources deployed before Alchemy, so adopting
 * them keeps their data, and every other stage appends its own name, so `facilix-app` becomes `facilix-app-staging`.
 * Names only allow lowercase letters, digits, and hyphens, so `dev_dennise` becomes `dev-dennise`.
 */
const names = Effect.gen(function* () {
  const { stage } = yield* Stack;
  const suffix = stage === productionStage ? "" : `-${stage.toLowerCase().replace(/[^a-z0-9-]+/g, "-")}`;
  return (resource?: string) => `${workerName}${resource ? `-${resource}` : ""}${suffix}`;
});

const secret = (key: string) => Config.Redacted(key);

export const Database = Effect.gen(function* () {
  const name = yield* names;
  return yield* Cloudflare.D1.Database("Database", { name: name(), migrations: "./migrations" });
});

export const Bucket = Effect.gen(function* () {
  const name = yield* names;
  return yield* Cloudflare.R2.Bucket("Bucket", { name: name() });
});

export const App = Cloudflare.Website.Vite(
  "App",
  Effect.gen(function* () {
    const { stage } = yield* Stack;
    const name = yield* names;
    const production = stage === productionStage;
    return {
      // A new Worker that replaced the `facilix` Worker deployed before Alchemy. Keep this name unused by any other
      // live Worker, since the stack's adopt policy would take it over. See decision 0002.
      name: name("app"),
      main: "./src/server.ts",
      compatibility: { date: "2026-10-01", flags: ["nodejs_compat"] },
      // Production is served only on its custom domain; other stages use their workers.dev URL.
      domain: production ? domain : undefined,
      workersDev: !production,
      dev: { port: 3000 },
      observability: {
        logs: { enabled: true, invocationLogs: true },
        traces: { enabled: true },
        issues: { enabled: true },
      },
      env: {
        BETTER_AUTH_SECRET: secret("BETTER_AUTH_SECRET"),
        BETTER_AUTH_URL: secret("BETTER_AUTH_URL"),
        OPENROUTER_API_KEY: secret("OPENROUTER_API_KEY"),
        OPENROUTER_MODEL: secret("OPENROUTER_MODEL"),
        OPENROUTER_REFERER: secret("OPENROUTER_REFERER"),
        OPENROUTER_TITLE: secret("OPENROUTER_TITLE"),
        ROBOFLOW_API_KEY: secret("ROBOFLOW_API_KEY"),
        // Roboflow workflow IDs, which the browser also reads. Only `VITE_` keys are inlined into the bundle.
        VITE_VISION_OBJECT_MODEL: secret("VISION_OBJECT_MODEL"),
        VITE_VISION_VEHICLE_MODEL: secret("VISION_VEHICLE_MODEL"),

        DATABASE: yield* Database,
        BUCKET: yield* Bucket,
        OBSERVER: Cloudflare.DurableObject<Observer>("Observer", { className: "Observer", storage: "sqlite" }),
        PROCESSOR: Cloudflare.Workflow("Processor", { workflowName: name("processor"), className: "Processor" }),
      },
    };
  }),
);

export type AppEnv = Cloudflare.InferEnv<typeof App>;

export default Alchemy.Stack(
  "Facilix",
  {
    providers: Cloudflare.providers(),
    // The app's secrets come from Infisical: `prod` for production and `dev` for every other stage. Other stages
    // use a local `.env` instead when one exists, so someone without Infisical access can still run the app;
    // production never reads it. The shell comes first, so it only fills in what the source lacks, such as the
    // deployment credentials.
    secrets: ({ stage }) =>
      stage !== productionStage && existsSync(".env")
        ? [Secrets.ProcessEnv(), Secrets.DotEnv()]
        : [
            Secrets.ProcessEnv(),
            Infisical.Secrets({
              project: infisicalProject,
              environment: stage === productionStage ? "prod" : "dev",
            }),
          ],
    // `alchemy dev` keeps its state on this machine; deployed stages share one store in Cloudflare, a Durable
    // Object Worker named after the app, with secrets in state encrypted by `ALCHEMY_PASSWORD`.
    state:
      process.env.ALCHEMY_DEV === "true"
        ? Alchemy.localState()
        : Cloudflare.state({ workerName: `${workerName}-state` }).pipe(
            Layer.provide(Layer.orDie(passphraseEncryption({ passphrase: Config.Redacted("ALCHEMY_PASSWORD") }))),
          ),
  },
  Effect.gen(function* () {
    const app = yield* App;
    return { url: app.url };
  }).pipe(
    // Takes over the database, bucket, and workflow deployed before Alchemy, keeping their data, instead of failing
    // on the conflict. The App's name matches no live Worker, so it is always created.
    Alchemy.AdoptPolicy.adopt(true),
  ),
);
