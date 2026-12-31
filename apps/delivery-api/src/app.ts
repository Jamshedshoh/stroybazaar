import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { settleAndTell } from "./loads";
import { createNotify, readSmsSender, type SmsSender } from "./notices";
import { registerAdminRoutes } from "./routes/admin";
import { registerBoardRoutes } from "./routes/board";
import { registerBuyerRoutes } from "./routes/buyer";
import { registerDriverRoutes } from "./routes/drivers";
import { registerMyLoadRoutes } from "./routes/my-loads";
import { registerPhotoRoutes } from "./routes/photos";
import { registerSupplierRoutes } from "./routes/supplier";

export interface AppOptions {
  /** Public base URL, used as the server in the OpenAPI document. */
  publicUrl?: string;
  /** Sends drivers' SMS; from MESSAGE_API_URL and MESSAGE_API_KEY when left out, null to only log them. */
  sms?: SmsSender | null;
}

export function resolveOptions(overrides: AppOptions = {}): Required<AppOptions> {
  return {
    publicUrl: overrides.publicUrl ?? process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4009}`,
    sms: overrides.sms === undefined ? readSmsSender() : overrides.sms,
  };
}

export function buildApi(options: Required<AppOptions>) {
  const api = new ApiRouter();
  const notify = createNotify(options.sms);
  registerDriverRoutes(api);
  registerPhotoRoutes(api);
  registerBoardRoutes(api);
  registerMyLoadRoutes(api);
  registerSupplierRoutes(api, notify);
  registerBuyerRoutes(api);
  registerAdminRoutes(api, notify);
  return api;
}

export function buildDocument(api: ApiRouter, publicUrl: string) {
  return api.document({
    info: {
      title: "StroyBazaar Delivery API",
      version: "0.1.0",
      description: [
        "Independent drivers carry suppliers' orders. A supplier puts an accepted order on the load board, drivers ask for it, the supplier chooses one, and the driver's steps move the order.",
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
      { name: "Supplier", description: "Putting an order on the board and choosing a driver" },
      { name: "Buyer", description: "Where the buyer's order is, and rating the driver" },
      { name: "Admin", description: "Drivers to approve, vehicle sizes, prices and every load" },
    ],
  });
}

export function createApp(overrides: AppOptions = {}) {
  const config = resolveOptions(overrides);
  const api = buildApi(config);
  const notify = createNotify(config.sms);

  const app = express();
  app.use(helmet());
  // No cookies: callers send a bearer token, and the Expo apps' web builds call from the browser.
  app.use(cors());
  app.use(express.json({ limit: "20kb" }));
  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "delivery-api" });
  });
  app.use(openApiDocs(() => buildDocument(api, config.publicUrl)));
  app.use("/v1", authenticate, async (req, _res, next) => {
    // Orders may have ended their delivery on StroyBazaar's side since the last request.
    if (req.user) await settleAndTell(notify);
    next();
  }, api.router);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
