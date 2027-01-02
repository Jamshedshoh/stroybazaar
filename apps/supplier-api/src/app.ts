import {
  ApiRouter,
  authenticate,
  errorHandler,
  notFoundHandler,
  openApiDocs,
} from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { registerAccountRoutes } from "./routes/account";
import { registerHelpRoutes } from "./routes/help";
import { registerCampaignRoutes } from "./routes/campaigns";
import { registerSpotRoutes } from "./routes/spots";
import { registerCatalogRoutes } from "./routes/catalog";
import { registerOrderRoutes } from "./routes/orders";
import { registerProductRoutes } from "./routes/products";
import { registerRfqRoutes } from "./routes/rfqs";
import { registerStaffRoutes } from "./routes/staff";

export function buildApi() {
  const api = new ApiRouter();
  registerAccountRoutes(api);
  registerProductRoutes(api);
  registerCatalogRoutes(api);
  registerRfqRoutes(api);
  registerOrderRoutes(api);
  registerCampaignRoutes(api);
  registerSpotRoutes(api);
  registerHelpRoutes(api);
  registerStaffRoutes(api);
  return api;
}

export function buildDocument(api: ApiRouter, publicUrl: string) {
  return api.document({
    info: {
      title: "StroyBazaar Supplier API",
      version: "0.1.0",
      description: [
        "Backend for the supplier app: a supplier's staff manage their listings, answer quote requests and fulfil orders.",
        "",
        "Every endpoint needs a JWT for a user who is staff of a supplier (linked to it), and only ever returns that supplier's data. Tokens come from auth-api: `POST /v1/auth/password/login` (phone + password) or the other sign-in routes there. An account not linked to a supplier gets `403 NO_SUPPLIER`.",
        "",
        "Money amounts are in TJS (Somoni). Supplier-written text is stored as given.",
      ].join("\n"),
    },
    servers: [{ url: `${publicUrl}/v1`, description: "This server" }],
    tags: [
      { name: "Account", description: "Profile, dashboard numbers and reference data" },
      { name: "Products", description: "Your catalog listings" },
      { name: "Quote requests", description: "Wholesale requests from buyers (business model section 2)" },
      { name: "Orders", description: "Retail orders placed with you" },
      { name: "Staff", description: "The people who work for you here; only masters manage them" },
      { name: "Help", description: "FAQs and Telegram links for the Help page" },
    ],
  });
}

export function createApp() {
  const api = buildApi();
  const publicUrl = process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4002}`;

  const app = express();
  app.use(helmet());
  // Comma-separated: the supplier website, plus the supplier mobile app's web build in development.
  const origins = (process.env.SUPPLIER_APP_ORIGIN ?? "http://localhost:3002,http://localhost:8082").split(",");
  app.use(cors({ origin: origins.map((origin) => origin.trim()) }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "supplier-api" });
  });
  app.use(openApiDocs(() => buildDocument(api, publicUrl)));
  app.use("/v1", authenticate, api.router);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
