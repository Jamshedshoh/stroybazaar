import { mediaStore, objectId } from "@stroybazaar/media-store";
import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { registerLibraryRoutes } from "./routes/library";
import { registerModerationRoutes } from "./routes/moderation";
import { registerUploadRoutes } from "./routes/uploads";

export function buildApi() {
  const api = new ApiRouter();
  registerLibraryRoutes(api);
  registerUploadRoutes(api);
  registerModerationRoutes(api);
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
        "Tokens come from auth-api: `POST /v1/auth/password/login` (phone + password) or the other sign-in routes there. Supplier staff of several suppliers send `X-Supplier-Id` on upload routes, as on supplier-api.",
        "",
        "Images and their text are stored in MongoDB (files in GridFS). They are served to anyone at `GET /files/{id}` (the `url` of each image). Captions and descriptions written by suppliers are shown to buyers once a moderator approves them.",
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

export function createApp() {
  const api = buildApi();
  const publicUrl = process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4003}`;

  const app = express();
  app.use(helmet());
  app.use(
    cors({
      origin: (process.env.MEDIA_CORS_ORIGINS ?? "http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:8082").split(","),
    }),
  );
  app.use(express.json({ limit: "100kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "media-api" });
  });

  // Images are shown on other origins (the websites and the mobile app).
  // An id's file never changes, so browsers may keep it.
  app.get("/files/:id", async (req, res, next) => {
    try {
      const _id = objectId(req.params.id);
      const store = await mediaStore();
      const doc = _id && (await store.media.findOne({ _id }, { projection: { mimeType: 1, byteSize: 1 } }));
      if (!_id || !doc) {
        res.status(404).json({ code: "NOT_FOUND", message: "Image not found." });
        return;
      }
      res.set({
        "Content-Type": doc.mimeType,
        "Content-Length": String(doc.byteSize),
        "Cache-Control": "public, max-age=31536000, immutable",
        "Cross-Origin-Resource-Policy": "cross-origin",
      });
      store.files
        .openDownloadStream(_id)
        .on("error", (error) => (res.headersSent ? res.destroy(error) : next(error)))
        .pipe(res);
    } catch (error) {
      next(error);
    }
  });

  app.use(openApiDocs(() => buildDocument(api, publicUrl)));
  app.use("/v1", authenticate, api.router);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
