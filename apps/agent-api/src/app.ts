import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { DEFAULT_MODEL, readAsk, type Ask } from "./claude";
import { registerAdminRoutes } from "./routes/admin";
import { registerCardRoutes } from "./routes/cards";
import { registerConversationRoutes } from "./routes/conversations";
import { registerFileRoutes } from "./routes/files";

export interface AppOptions {
  /** Public base URL, used as the server in the OpenAPI document. */
  publicUrl?: string;
  /** Sends a request to Claude; from ANTHROPIC_API_KEY when left out, null when there is no key. */
  ask?: Ask | null;
  model?: string;
  /** mcp-server's /mcp. */
  mcpUrl?: string;
  /** supplier-api and media-api with `/v1`: approved cards are saved there. */
  supplierApiUrl?: string;
  mediaApiUrl?: string;
}

/** The options, reading the environment only for what `overrides` leaves out. */
export function resolveOptions(overrides: AppOptions = {}): Required<AppOptions> {
  return {
    publicUrl: overrides.publicUrl ?? process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4007}`,
    ask: overrides.ask === undefined ? readAsk() : overrides.ask,
    model: overrides.model ?? (process.env.ASSISTANT_MODEL?.trim() || DEFAULT_MODEL),
    mcpUrl: overrides.mcpUrl ?? process.env.MCP_URL ?? "http://localhost:4008/mcp",
    supplierApiUrl: overrides.supplierApiUrl ?? process.env.SUPPLIER_API_URL ?? "http://localhost:4002/v1",
    mediaApiUrl: overrides.mediaApiUrl ?? process.env.MEDIA_API_URL ?? "http://localhost:4003/v1",
  };
}

export function buildApi(options: Required<AppOptions>) {
  const api = new ApiRouter();
  registerConversationRoutes(api, options);
  registerFileRoutes(api);
  registerCardRoutes(api, options);
  registerAdminRoutes(api, options);
  return api;
}

export function buildDocument(api: ApiRouter, publicUrl: string) {
  return api.document({
    info: {
      title: "StroyBazaar Agent API",
      version: "0.1.0",
      description: [
        "The suppliers' assistant: a chat that prepares products and order moves as cards. Nothing is saved until the supplier taps a card.",
        "",
        "Supplier staff use their normal sign-in token from auth-api and choose the supplier with `X-Supplier-Id`, as on supplier-api.",
        "",
        "Errors use the `Error` schema: `{ code, message, details }`.",
      ].join("\n"),
    },
    servers: [{ url: `${publicUrl}/v1`, description: "This server" }],
    tags: [
      { name: "Chat", description: "Messages to the assistant and its answers" },
      { name: "Cards", description: "What the assistant prepared, saved by the supplier's tap" },
      { name: "Photos", description: "Photos sent in a chat" },
      { name: "Admin", description: "Limits, cost and the off switch, for StroyBazaar's moderators" },
    ],
  });
}

export function createApp(overrides: AppOptions = {}) {
  const config = resolveOptions(overrides);
  const api = buildApi(config);

  const app = express();
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  // No cookies: callers send a bearer token, and the Expo app's web build calls from the browser.
  app.use(cors());
  app.use(express.json({ limit: "50kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "agent-api" });
  });
  app.use(openApiDocs(() => buildDocument(api, config.publicUrl)));
  app.use("/v1", authenticate, api.router);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
