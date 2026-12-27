import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { readProviders, readServiceKeys } from "./config";
import type { Providers } from "./providers/types";
import { registerAdminRoutes } from "./routes/admin";
import { registerDeviceRoutes } from "./routes/devices";
import { registerMessageRoutes } from "./routes/messages";

export interface AppOptions {
  /** The provider of each channel; from SMS_PROVIDER, EMAIL_PROVIDER and PUSH_PROVIDER when left out. */
  providers?: Providers;
  /** Service key → calling service; from MESSAGE_API_KEYS when left out. */
  serviceKeys?: Map<string, string>;
  /** Public base URL, used as the server in the OpenAPI document. */
  publicUrl?: string;
}

/** The options, reading the environment only for what `overrides` leaves out. */
export function resolveOptions(overrides: AppOptions = {}): Required<AppOptions> {
  return {
    providers: overrides.providers ?? readProviders(),
    serviceKeys: overrides.serviceKeys ?? readServiceKeys(),
    publicUrl: overrides.publicUrl ?? process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4005}`,
  };
}

export function buildApi(options: Required<AppOptions>) {
  const api = new ApiRouter();
  registerMessageRoutes(api, options);
  registerDeviceRoutes(api);
  registerAdminRoutes(api, options);
  return api;
}

export function buildDocument(api: ApiRouter, publicUrl: string) {
  return api.document({
    info: {
      title: "StroyBazaar Message API",
      version: "0.1.0",
      description: [
        "Sends StroyBazaar's SMS, email and push notifications through whichever provider each channel uses (OsonSMS for SMS to Tajik numbers, SMTP for email, Expo for push; `console` only writes to the log), and logs every message with its result and cost.",
        "",
        "Services send with their own key in `X-Service-Key`. The mobile apps record their phone for push with the user's normal sign-in token from auth-api, and admins read the log with theirs.",
        "",
        "Errors use the `Error` schema: `{ code, message, details }`.",
      ].join("\n"),
    },
    servers: [{ url: `${publicUrl}/v1`, description: "This server" }],
    tags: [
      { name: "Messages", description: "Sending, for StroyBazaar's services" },
      { name: "Devices", description: "The phones the mobile apps record for push, with the user's sign-in token" },
      { name: "Admin", description: "The admin console's Messages page: providers, the log, prices and test sends" },
    ],
  });
}

export function createApp(overrides: AppOptions = {}) {
  const config = resolveOptions(overrides);
  const api = buildApi(config);
  if (process.env.NODE_ENV === "production" && config.serviceKeys.size === 0) {
    console.warn("MESSAGE_API_KEYS is empty: no service can send");
  }

  const app = express();
  app.use(helmet());
  // No cookies: callers send a service key or a bearer token, and the Expo apps' web builds call from the browser.
  app.use(cors());
  app.use(express.json({ limit: "20kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "message-api" });
  });
  app.use(openApiDocs(() => buildDocument(api, config.publicUrl)));
  app.use("/v1", authenticate, api.router);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
