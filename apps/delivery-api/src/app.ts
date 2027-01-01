import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { createNotify, createTellBuyer, readPushSender, readSmsSender, type PushSender, type SmsSender } from "./notices";
import { registerAdminRoutes } from "./routes/admin";
import { registerBuyerRoutes } from "./routes/buyer";
import { registerDriverOrderRoutes } from "./routes/driver-orders";
import { registerMyLoadRoutes } from "./routes/my-loads";
import { registerSupplierRoutes } from "./routes/supplier";
import { registerSupplierOrderRoutes } from "./routes/supplier-orders";

export interface AppOptions {
  /** Public base URL, used as the server in the OpenAPI document. */
  publicUrl?: string;
  /** Sends drivers' SMS; from MESSAGE_API_URL and MESSAGE_API_KEY when left out, null to only log them. */
  sms?: SmsSender | null;
  /** Tells buyers in the app; set up like `sms`. */
  push?: PushSender | null;
}

export function resolveOptions(overrides: AppOptions = {}): Required<AppOptions> {
  return {
    publicUrl: overrides.publicUrl ?? process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4009}`,
    sms: overrides.sms === undefined ? readSmsSender() : overrides.sms,
    push: overrides.push === undefined ? readPushSender() : overrides.push,
  };
}

export function buildApi(options: Required<AppOptions>) {
  const api = new ApiRouter();
  const notify = createNotify(options.sms);
  const tellBuyer = createTellBuyer(options.push);
  registerDriverOrderRoutes(api);
  registerMyLoadRoutes(api);
  registerSupplierRoutes(api, notify);
  registerSupplierOrderRoutes(api, notify, tellBuyer);
  registerBuyerRoutes(api, notify);
  registerAdminRoutes(api, notify);
  return api;
}

export function buildDocument(api: ApiRouter, publicUrl: string) {
  return api.document({
    info: {
      title: "StroyBazaar Delivery API",
      version: "0.1.0",
      description: [
        "How orders reach their buyers: the supplier delivers at their cost or for a price the buyer accepts first, or the buyer picks up. Suppliers keep a list of their own drivers, who sign in with their phone number and take the orders they are given. Loads from the load board of before are finished here too.",
        "",
        "Everyone uses their normal sign-in token from auth-api. Supplier staff choose the supplier with `X-Supplier-Id`, as on supplier-api.",
        "",
        "Errors use the `Error` schema: `{ code, message, details }`.",
      ].join("\n"),
    },
    servers: [{ url: `${publicUrl}/v1`, description: "This server" }],
    tags: [
      { name: "Driver", description: "The orders a supplier gave one of their drivers" },
      { name: "My loads", description: "Loads of the old load board a driver still has" },
      { name: "Supplier", description: "How orders reach buyers, own drivers, delivery prices and naming who brings an order" },
      { name: "Buyer", description: "Accepting a delivery price, changing how the order arrives, cancelling" },
      { name: "Admin", description: "Vehicle sizes with their usual prices, and old loads" },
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
    res.json({ status: "ok", service: "delivery-api" });
  });
  app.use(openApiDocs(() => buildDocument(api, config.publicUrl)));
  app.use("/v1", authenticate, api.router);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
