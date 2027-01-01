import { existsSync } from "node:fs";

import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Infisical from "@alchemy.run/infisical";
import * as Alchemy from "alchemy";
import * as Secrets from "alchemy/Secrets";
import { Stack } from "alchemy/Stack";
import { passphraseEncryption } from "alchemy/State/PassphraseEncryption";
import * as Config from "effect/Config";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import type { Observer } from "./src/lib/bindings/observer.ts";

const workerName = "facilix";
const productionStage = "production";
const infisicalProject = "f5f7d99c-c899-44b1-8a7b-9c54778c1a80";
const domain = "facilix.dennise.me";
const title = "Facilix";

/**
 * Derives every resource name from `workerName`: the app Worker, database, and bucket are `facilix`, and the workflows
 * `facilix-processor` and `facilix-pruner`. Every other stage appends its own name, so `facilix` becomes
 * `facilix-staging`. Names only allow lowercase letters, digits, and hyphens, so `dev_dennise` becomes `dev-dennise`.
 */
const names = Effect.gen(function* () {
  const { stage } = yield* Stack;
  const suffix = stage === productionStage ? "" : `-${stage.toLowerCase().replace(/[^a-z0-9-]+/g, "-")}`;
  return (resource?: string) => `${workerName}${resource ? `-${resource}` : ""}${suffix}`;
});

const secret = (key: string) => Config.Redacted(key);

/** Resources that hold data or state are protected in production, so a replacing edit or a destroy fails at plan time. */
const protectProduction = Alchemy.RemovalPolicy.protect(Effect.map(Stack, ({ stage }) => stage === productionStage));

export const Database = Effect.gen(function* () {
  const name = yield* names;
  return yield* Cloudflare.D1.Database("Database", { name: name(), migrations: "./migrations" }).pipe(
    protectProduction,
  );
});

export const Bucket = Effect.gen(function* () {
  const name = yield* names;
  return yield* Cloudflare.R2.Bucket("Bucket", { name: name() }).pipe(protectProduction);
});

export const App = Cloudflare.Website.Vite(
  "App",
  Effect.gen(function* () {
    const { stage } = yield* Stack;
    const name = yield* names;
    const production = stage === productionStage;
    const development = process.env.ALCHEMY_DEV === "true";
    // Production is served on its custom domain. Every other stage uses its own URL: the Worker's, or the local dev
    // server's under `alchemy dev`.
    const url = production ? `https://${domain}` : Cloudflare.Worker.URL;
    return {
      // A new Worker that replaced the `facilix` Worker deployed before Alchemy. See decision 0002.
      name: name(),
      main: "./src/server.ts",
      compatibility: { date: "2026-10-01", flags: ["nodejs_compat"] },
      // Production is served only on its custom domain; other stages use their workers.dev URL.
      domain: production ? domain : undefined,
      workersDev: !production,
      dev: { port: 3000 },
      observability: {
        enabled: true,
        logs: { enabled: true, invocationLogs: true },
        traces: { enabled: true },
        issues: { enabled: true },
      },
      env: {
        BETTER_AUTH_SECRET: secret("BETTER_AUTH_SECRET"),
        BETTER_AUTH_URL: url,
        OPENROUTER_API_KEY: secret("OPENROUTER_API_KEY"),
        OPENROUTER_MODEL: secret("OPENROUTER_MODEL"),
        // OpenRouter attributes requests to the app's URL and name, marked outside production.
        OPENROUTER_REFERER: url,
        OPENROUTER_TITLE: production ? title : `${title} (${development ? "Development" : "Preview"})`,
        ROBOFLOW_API_KEY: secret("ROBOFLOW_API_KEY"),
        // Roboflow workflow IDs, which the browser also reads. Only `VITE_` keys are inlined into the bundle.
        VITE_ROBOFLOW_OBJECT_MODEL: secret("ROBOFLOW_OBJECT_MODEL"),
        VITE_ROBOFLOW_VEHICLE_MODEL: secret("ROBOFLOW_VEHICLE_MODEL"),

        // Counts sign-in and sign-up attempts per client IP.
        AUTH_LIMIT: Cloudflare.RateLimit("AUTH_LIMIT", { namespaceId: 1701, simple: { limit: 10, period: 60 } }),
        // These cap what one user or facility can spend on OpenRouter: chat requests and layout imports per user, and
        // CCTV scene analyses per facility. `SCENE_LIMIT` counts only analyses that the sample cache cannot answer.
        // `src/lib/ai-usage.server.ts` also caps each account per day, since these bindings only count up to a minute.
        CHAT_LIMIT: Cloudflare.RateLimit("CHAT_LIMIT", { namespaceId: 1702, simple: { limit: 15, period: 60 } }),
        LAYOUT_LIMIT: Cloudflare.RateLimit("LAYOUT_LIMIT", { namespaceId: 1703, simple: { limit: 5, period: 60 } }),
        SCENE_LIMIT: Cloudflare.RateLimit("SCENE_LIMIT", { namespaceId: 1704, simple: { limit: 20, period: 60 } }),
        DATABASE: yield* Database,
        BUCKET: yield* Bucket,
        OBSERVER: Cloudflare.DurableObject<Observer>("Observer", { className: "Observer", storage: "sqlite" }),
        PROCESSOR: Cloudflare.Workflow("Processor", { workflowName: name("processor"), className: "Processor" }),
        // Deletes history older than the retention window daily at 00:00 UTC. See `src/lib/retention.ts`.
        PRUNER: Cloudflare.Workflow("Pruner", {
          workflowName: name("pruner"),
          className: "Pruner",
          schedules: ["0 0 * * *"],
        }),
      },
    };
  }),
).pipe(protectProduction);

export type AppEnv = Cloudflare.InferEnv<typeof App>;

export default Alchemy.Stack(
  "Facilix",
  {
    providers: Cloudflare.providers(),
    // The app's secrets come from Infisical: `prod` for production and `dev` for every other stage. Outside production,
    // a local `.env` overrides the values it lists, and replaces Infisical for someone without access to it. The shell
    // comes first, so it only fills in what the sources lack, such as the deployment credentials.
    secrets: ({ stage }) => {
      const infisical = Infisical.Secrets({
        project: infisicalProject,
        environment: stage === productionStage ? "prod" : "dev",
      });
      if (stage === productionStage || !existsSync(".env")) return [Secrets.ProcessEnv(), infisical];
      const optional = infisical.layer.pipe(
        Layer.catch((error) =>
          ConfigProvider.layerAdd(
            Effect.logWarning(`${error instanceof Error ? error.message : String(error)} Using only \`.env\`.`).pipe(
              Effect.as(ConfigProvider.fromEnv({ env: {} })),
            ),
          ),
        ),
      );
      return [Secrets.ProcessEnv(), optional, Secrets.DotEnv()];
    },
    // `alchemy dev` keeps its state on this machine; deployed stages use the store that every project
    // shares, which the Denizen repository provisions, with secrets in state encrypted by `ALCHEMY_PASSWORD`.
    state:
      process.env.ALCHEMY_DEV === "true"
        ? Alchemy.localState()
        : Cloudflare.state({ workerName: "denizen-state", domain: "state.dennise.me" }).pipe(
            Layer.provide(Layer.orDie(passphraseEncryption({ passphrase: Config.Redacted("ALCHEMY_PASSWORD") }))),
          ),
  },
  Effect.gen(function* () {
    const app = yield* App;
    return { url: app.url };
  }),
);
