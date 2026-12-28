import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { registerExpressWebhook, type Bot } from "node-telegram-bot-api";
import type { PushSender, TelegramSender } from "./delivery";
import { readPushSender } from "./message-api";
import { registerAdminRoutes } from "./routes/admin";
import { registerRequestRoutes } from "./routes/requests";

export interface AppOptions {
  /** Public base URL, used as the server in the OpenAPI document. */
  publicUrl?: string;
  /** Sends admins' replies to Telegram requests; null while the bot isn't set up (replies are marked undelivered). */
  telegram?: TelegramSender | null;
  /** Pushes "you have a reply" to the apps; from MESSAGE_API_URL and MESSAGE_API_KEY when left out. */
  push?: PushSender | null;
  /** The help bot. Telegram's webhook is served at /telegram only with `webhookSecret` (polling needs no route). */
  bot?: Bot | null;
  /** TELEGRAM_WEBHOOK_SECRET: Telegram sends it with every update; the only proof an update is Telegram's. */
  webhookSecret?: string;
}

/** The options, reading the environment only for what `overrides` leaves out. */
export function resolveOptions(overrides: AppOptions = {}): Required<AppOptions> {
  return {
    publicUrl: overrides.publicUrl ?? process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4006}`,
    telegram: overrides.telegram ?? null,
    push: overrides.push === undefined ? readPushSender() : overrides.push,
    bot: overrides.bot ?? null,
    webhookSecret: overrides.webhookSecret ?? "",
  };
}

export function buildApi(options: Required<AppOptions>) {
  const api = new ApiRouter();
  registerRequestRoutes(api);
  registerAdminRoutes(api, { telegram: options.telegram, push: options.push });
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
      { name: "Admin", description: "The admin site's Requests page: the inbox, replies, statuses and assignees" },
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
  // Telegram writes every non-ASCII character as \uXXXX (six bytes a Cyrillic letter), and an update can quote a
  // whole earlier message: its updates get room of their own. The parser below then leaves them alone.
  app.use("/telegram", express.json({ limit: "1mb" }));
  app.use(express.json({ limit: "20kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "help-api" });
  });
  app.use(openApiDocs(() => buildDocument(api, config.publicUrl)));
  if (config.bot && config.webhookSecret) {
    registerExpressWebhook(config.bot, app, { path: "/telegram", secretToken: config.webhookSecret });
  }
  app.use("/v1", authenticate, api.router);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
