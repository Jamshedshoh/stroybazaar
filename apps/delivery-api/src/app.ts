import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { createNotify, createTellBuyer, readPushSender, readSmsSender, type PushSender, type SmsSender } from "./notices";
import { registerAdminRoutes } from "./routes/admin";
import { registerBoardRoutes } from "./routes/board";
import { registerBuyerRoutes } from "./routes/buyer";
import { registerDriverRoutes } from "./routes/drivers";
import { registerMyLoadRoutes } from "./routes/my-loads";
import { registerPhotoRoutes } from "./routes/photos";
import { registerSupplierRoutes } from "./routes/supplier";
import { registerSupplierWayRoutes } from "./routes/supplier-ways";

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
  registerDriverRoutes(api);
  registerPhotoRoutes(api);
  registerBoardRoutes(api, tellBuyer);
  registerMyLoadRoutes(api);
  registerSupplierRoutes(api, notify);
  registerSupplierWayRoutes(api, tellBuyer);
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
        "Independent drivers carry suppliers' orders. The supplier (or, when the order says so, the buyer) puts an accepted order on the load board, drivers ask for it, whoever posted it chooses one and pays them, and the driver's steps move the order. Suppliers also say here how orders can reach their buyers, and send drivers of their own.",
        "",
        "Everyone uses their normal sign-in token from auth-api. Supplier staff choose the supplier with `X-Supplier-Id`, as on supplier-api.",
        "",
        "Errors use the `Error` schema: `{ code, message, details }`.",
      ].join("\n"),
    },
    servers: [{ url: `${publicUrl}/v1`, description: "This server" }],
    tags: [
      { name: "Driver", description: "Applying to drive, and the driver's own details" },
      { name: "Load board", description: "Loads an approved driver can ask for" },
      { name: "My loads", description: "Loads the driver was chosen for" },
      { name: "Supplier", description: "How orders reach buyers, own drivers, and putting an order on the board" },
      { name: "Buyer", description: "Changing how the order arrives, choosing a driver, and where the order is" },
      { name: "Admin", description: "Drivers to approve, vehicle sizes, prices and every load" },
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
