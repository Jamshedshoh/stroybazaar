import { ApiRouter, authenticate, errorHandler, notFoundHandler, openApiDocs } from "@stroybazaar/server";
import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { consoleEmailSender, type EmailSender } from "./email";
import { registerAuthRoutes } from "./routes/auth";
import { registerEmailRoutes } from "./routes/email";
import { registerPasswordRoutes } from "./routes/password";
import { registerSignUpRoutes } from "./routes/signup";
import { consoleSmsSender, type SmsSender } from "./sms";

export interface AppOptions {
  sms?: SmsSender;
  email?: EmailSender;
  /** Max sign-in requests (codes, passwords, adding an email) per IP per 15 minutes. */
  otpRateLimit?: number;
  /** Public base URL, used as the server in the OpenAPI document. */
  publicUrl?: string;
}

export function defaultOptions(): Required<AppOptions> {
  return {
    sms: consoleSmsSender,
    email: consoleEmailSender,
    otpRateLimit: Number(process.env.OTP_RATE_LIMIT ?? 10),
    publicUrl: process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4004}`,
  };
}

export function buildApi(options: Required<AppOptions>) {
  const api = new ApiRouter();
  registerAuthRoutes(api, options.sms);
  registerEmailRoutes(api, options.email);
  registerPasswordRoutes(api, options.sms, options.email);
  registerSignUpRoutes(api, options.sms);
  return api;
}

export function buildDocument(api: ApiRouter, options: Required<AppOptions>) {
  return api.document({
    info: {
      title: "StroyBazaar Auth API",
      version: "0.1.0",
      description: [
        "Sign-in for every StroyBazaar app: the buyer website and mobile app, the supplier website and mobile app, and the admin console.",
        "",
        "Phone + SMS code, or (once added to the account) email + password followed by a code emailed every time.",
        "",
        "The returned JWT is sent as `Authorization: Bearer <token>` to api, supplier-api, admin-api and media-api. Profile routes (`GET /me`, `PATCH /me`) stay on api.",
        "Errors use the `Error` schema: `{ code, message, details }`.",
      ].join("\n"),
    },
    servers: [{ url: `${options.publicUrl}/v1`, description: "This server" }],
    tags: [{ name: "Auth", description: "Phone/SMS code sign-in (business model section 11), and email + password + emailed code" }],
  });
}

export function createApp(overrides: AppOptions = {}) {
  const config = { ...defaultOptions(), ...overrides };
  const api = buildApi(config);

  const app = express();
  app.use(helmet());
  // Public routes with no cookies: the Expo apps' web builds call them from the browser.
  app.use(cors());
  app.use(express.json({ limit: "10kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "auth-api" });
  });
  app.use(openApiDocs(() => buildDocument(api, config)));

  app.use(
    "/v1/auth",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: config.otpRateLimit,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({ code: "TOO_MANY_REQUESTS", message: "Too many login attempts. Try again later." });
      },
    }),
  );
  // Adding an email needs the phone login's token.
  app.use("/v1", authenticate, api.router);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
