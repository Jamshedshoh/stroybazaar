import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";

export interface AppOptions {
  /** Public base URL: the server in the OpenAPI document, and where Alif calls. */
  publicUrl?: string;
}

export function resolveOptions(overrides: AppOptions = {}): Required<AppOptions> {
  return { publicUrl: overrides.publicUrl ?? process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4010}` };
}

export function buildApi(_options: Required<AppOptions>) {
  return new ApiRouter();
}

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
  app.use(openApiDocs(() => buildDocument(api, config.publicUrl)));
  app.use("/v1", authenticate, api.router);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
