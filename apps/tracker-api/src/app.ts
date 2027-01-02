import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { registerBuyerRoutes } from "./routes/buyer";
import { registerDriverRoutes } from "./routes/driver";
import { registerSupplierRoutes } from "./routes/supplier";

export interface AppOptions {
  /** Public base URL: the server in the OpenAPI document. */
  publicUrl?: string;
}

export const resolveOptions = (overrides: AppOptions = {}): Required<AppOptions> => ({
  publicUrl: overrides.publicUrl ?? process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4011}`,
});

export function buildApi() {
  const api = new ApiRouter();
  registerBuyerRoutes(api);
  registerSupplierRoutes(api);
  registerDriverRoutes(api);
  return api;
}

export function buildDocument(api: ApiRouter, publicUrl: string) {
  return api.document({
    info: {
      title: "StroyBazaar Tracker API",
      version: "0.1.0",
      description: [
        "Following a delivery: the supplier turns it on, the driver says when they arrive and which order is next, the buyer sees it.",
        "",
        "The order's own steps (picked up, delivered) are moved on supplier-api and delivery-api; this service only reads them.",
        "",
        "Everyone uses their normal sign-in token from auth-api. Supplier staff choose the supplier with `X-Supplier-Id`, as on supplier-api.",
        "",
        "Errors use the `Error` schema: `{ code, message, details }`.",
      ].join("\n"),
    },
    servers: [{ url: `${publicUrl}/v1`, description: "This server" }],
    tags: [
      { name: "Buyer", description: "Following your delivery" },
      { name: "Supplier", description: "What buyers can follow, and the time" },
      { name: "Driver", description: "Your time, and which order is next" },
    ],
  });
}

export function createApp(overrides: AppOptions = {}) {
  const config = resolveOptions(overrides);
  const api = buildApi();

  const app = express();
  app.use(helmet());
  // No cookies: callers send a bearer token, and the Expo apps' web builds call from the browser.
  app.use(cors());
  app.use(express.json({ limit: "20kb" }));
  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "tracker-api" });
  });
  app.use(openApiDocs(() => buildDocument(api, config.publicUrl)));
  app.use("/v1", authenticate, api.router);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
