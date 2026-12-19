import { prisma } from "@stroybazaar/db";
import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { registerLibraryRoutes } from "./routes/library";
import { registerModerationRoutes } from "./routes/moderation";
import { registerUploadRoutes } from "./routes/uploads";
import { diskStorage, STORAGE_KEY, type MediaStorage } from "./storage";

export interface AppOptions {
  /** Folder the image files are kept in. Defaults to `MEDIA_DIR`, then `./uploads`. */
  storageDir?: string;
}

export function buildApi(storage: MediaStorage) {
  const api = new ApiRouter();
  registerLibraryRoutes(api, storage);
  registerUploadRoutes(api, storage);
  registerModerationRoutes(api, storage);
  return api;
}

export function buildDocument(api: ApiRouter, publicUrl: string) {
  return api.document({
    info: {
      title: "StroyBazaar Media API",
      version: "0.1.0",
      description: [
        "Product images: a library moderators keep for every supplier, and suppliers' own uploads.",
        "",
        "Tokens come from `POST /v1/auth/otp/verify` on the public API. Supplier staff of several suppliers send `X-Supplier-Id` on upload routes, as on supplier-api.",
        "",
        "Images are served to anyone at `GET /files/{kind}/{name}` (the `url` of each image). Captions and descriptions written by suppliers are shown to buyers once a moderator approves them.",
      ].join("\n"),
    },
    servers: [{ url: `${publicUrl}/v1`, description: "This server" }],
    tags: [
      { name: "Library", description: "Images kept by moderators for every supplier" },
      { name: "Uploads", description: "A supplier's own images" },
      { name: "Moderation", description: "Moderators review captions and descriptions" },
    ],
  });
}

export function createApp(options: AppOptions = {}) {
  const storage = diskStorage(options.storageDir ?? process.env.MEDIA_DIR ?? "uploads");
  const api = buildApi(storage);
  const publicUrl = process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4003}`;

  const app = express();
  app.use(helmet());
  app.use(
    cors({
      origin: (process.env.MEDIA_CORS_ORIGINS ?? "http://localhost:3000,http://localhost:3001,http://localhost:3002").split(","),
    }),
  );
  app.use(express.json({ limit: "100kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "media-api" });
  });

  // Images are shown on other origins (the websites and the mobile app).
  app.get("/files/:kind/:name", async (req, res) => {
    const key = `${req.params.kind}/${req.params.name}`;
    const asset = STORAGE_KEY.test(key) ? await prisma.mediaAsset.findUnique({ where: { storageKey: key } }) : null;
    const data = asset && (await storage.read(key));
    if (!asset || !data) {
      res.status(404).json({ code: "NOT_FOUND", message: "Image not found." });
      return;
    }
    res
      .set({
        "Content-Type": asset.mimeType,
        "Cache-Control": "public, max-age=31536000, immutable",
        "Cross-Origin-Resource-Policy": "cross-origin",
      })
      .send(data);
  });

  app.use(openApiDocs(() => buildDocument(api, publicUrl)));
  app.use("/v1", authenticate, api.router);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
