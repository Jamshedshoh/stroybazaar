import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { registerRequestRoutes } from "./routes/requests";

export interface AppOptions {
  /** Public base URL, used as the server in the OpenAPI document. */
  publicUrl?: string;
}

/** The options, reading the environment only for what `overrides` leaves out. */
export function resolveOptions(overrides: AppOptions = {}): Required<AppOptions> {
  return {
    publicUrl: overrides.publicUrl ?? process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4006}`,
  };
}

export function buildApi(_options: Required<AppOptions>) {
  const api = new ApiRouter();
  registerRequestRoutes(api);
  return api;
}

export function buildDocument(api: ApiRouter, publicUrl: string) {
  return api.document({
    info: {
      title: "StroyBazaar Help API",
      version: "0.1.0",
      description: [
        "Requests to StroyBazaar from buyers and suppliers: from the Telegram bot, the websites and the apps, answered on the admin site. A reply goes back the way the request came in.",
        "",
        "People and admins use their normal sign-in token from auth-api. Supplier staff choose the supplier with `X-Supplier-Id`, as on supplier-api.",
        "",
        "Errors use the `Error` schema: `{ code, message, details }`.",
      ].join("\n"),
    },
    servers: [{ url: `${publicUrl}/v1`, description: "This server" }],
    tags: [
      { name: "Requests", description: "A buyer's requests, from the buyer website and app" },
      { name: "Supplier requests", description: "A supplier's requests, from the supplier website and app" },
    ],
  });
}

export function createApp(overrides: AppOptions = {}) {
  const config = resolveOptions(overrides);
  const api = buildApi(config);

  const app = express();
  app.use(helmet());
  // No cookies: callers send a bearer token, and the Expo apps' web builds call from the browser.
  app.use(cors());
  app.use(express.json({ limit: "20kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "help-api" });
  });
  app.use(openApiDocs(() => buildDocument(api, config.publicUrl)));
  app.use("/v1", authenticate, api.router);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
