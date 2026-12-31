import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { readGateway, type Gateway } from "./alif";
import { registerAdminRoutes } from "./routes/admin";
import { registerAlifRoutes } from "./routes/alif";
import { registerSupplierRoutes } from "./routes/supplier";

export interface AppOptions {
  /** Public base URL: the server in the OpenAPI document, and where Alif calls. */
  publicUrl?: string;
  /** The supplier website, where people come back to after paying. */
  supplierAppUrl?: string;
  /** From the environment when left out; null when nothing can be paid. */
  gateway?: Gateway | null;
}
export type AppConfig = Required<AppOptions>;

export function resolveOptions(overrides: AppOptions = {}): AppConfig {
  const publicUrl = overrides.publicUrl ?? process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4010}`;
  return {
    publicUrl,
    supplierAppUrl: overrides.supplierAppUrl ?? process.env.SUPPLIER_APP_URL ?? "http://localhost:3002",
    gateway: overrides.gateway === undefined ? readGateway(process.env, publicUrl) : overrides.gateway,
  };
}

export function buildApi(options: AppConfig) {
  const api = new ApiRouter();
  registerSupplierRoutes(api, options);
  registerAlifRoutes(api, options);
  registerAdminRoutes(api, options);
  return api;
}

/** Where people who pay in the phone app come back to: the app itself knows more than this page. */
const BACK_TO_APP = `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>StroyBazaar</title>
<body style="font-family:sans-serif;padding:2rem;text-align:center;font-size:1.1rem"><h1>StroyBazaar</h1>
<p lang="tg">Метавонед ба барнома баргардед.</p><p>Можно вернуться в приложение.</p><p lang="en">You can go back to the app.</p></body></html>`;

export function buildDocument(api: ApiRouter, publicUrl: string) {
  return api.document({
    info: {
      title: "StroyBazaar Payment API",
      version: "0.1.0",
      description: [
        "Payments through Alif: suppliers pay for ad bookings and for passes to premium features, admins see and refund them.",
        "",
        "`url` in a new payment is Alif's page, where the person pays. Coming back from it proves nothing: ask for the payment and read its `status`.",
        "",
        "Everyone uses their normal sign-in token from auth-api. Supplier staff choose the supplier with `X-Supplier-Id`, as on supplier-api.",
        "",
        "Errors use the `Error` schema: `{ code, message, details }`.",
      ].join("\n"),
    },
    servers: [{ url: `${publicUrl}/v1`, description: "This server" }],
    tags: [
      { name: "Supplier", description: "Paying, and the supplier's payments and passes" },
      { name: "Alif", description: "Called by Alif" },
      { name: "Admin", description: "Every payment, refunds, passes and settings" },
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
    res.json({ status: "ok", service: "payment-api" });
  });
  app.get("/paid", (_req, res) => {
    res.send(BACK_TO_APP);
  });
  if (config.gateway?.page) app.use(config.gateway.page);
  app.use(openApiDocs(() => buildDocument(api, config.publicUrl)));
  app.use("/v1", authenticate, api.router);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
