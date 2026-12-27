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
import { createMessageApiSenders, notConfiguredSenders } from "./message-api";
import { consoleSmsSender, type SmsSender } from "./sms";

export interface AppOptions {
  sms?: SmsSender;
  email?: EmailSender;
  /** Max requests that send a code (SMS or email) per IP per 15 minutes. */
  otpRateLimit?: number;
  /** Max password and code checks per IP per 15 minutes (each account also locks after 5 wrong passwords). */
  loginRateLimit?: number;
  /** Public base URL, used as the server in the OpenAPI document. */
  publicUrl?: string;
}

/**
 * message-api's senders when MESSAGE_API_URL and MESSAGE_API_KEY are set. A URL without its key is a broken setup:
 * codes then fail with 503 rather than only reaching a log while the admin pages show a live provider. With no URL
 * at all (local development), codes only go to the log.
 */
function defaultSenders() {
  const url = process.env.MESSAGE_API_URL?.trim();
  const key = process.env.MESSAGE_API_KEY?.trim();
  if (url && key) return createMessageApiSenders({ url, key });
  if (url) {
    console.warn("MESSAGE_API_KEY is not set: no code can be sent (every code request answers 503 CODE_NOT_SENT)");
    return notConfiguredSenders();
  }
  if (process.env.NODE_ENV === "production") console.warn("MESSAGE_API_URL is not set: codes only go to the log");
  return { sms: consoleSmsSender, email: consoleEmailSender };
}

export function defaultOptions(): Required<AppOptions> {
  return {
    ...defaultSenders(),
    otpRateLimit: Number(process.env.OTP_RATE_LIMIT ?? 10),
    loginRateLimit: Number(process.env.LOGIN_RATE_LIMIT ?? 30),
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
        "Phone + password, with no SMS. SMS codes are sent only to sign up (buyers), to set a password once on an account that has none, and to reset a forgotten password (by email instead when the account has one). Email sign-in, once added to the account, is email + the same password + a code emailed every time. Tokens last 30 days; clients renew them with `POST /auth/refresh` once they are a day old. Logging out, changing or resetting the password ends every session of the account. Five wrong passwords lock the account for 15 minutes.",
        "",
        "The returned JWT is sent as `Authorization: Bearer <token>` to api, supplier-api, admin-api and media-api. Profile routes (`GET /me`, `PATCH /me`) stay on api.",
        "Errors use the `Error` schema: `{ code, message, details }`.",
      ].join("\n"),
    },
    servers: [{ url: `${options.publicUrl}/v1`, description: "This server" }],
    tags: [{ name: "Auth", description: "Phone + password sign-in, buyer sign-up, password setup and reset, and email + password + emailed code" }],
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

  // Per-IP limits: one for requests that cost an SMS or email, one for password and code checks.
  // Signed-in requests (renewal, logout, password change) have neither.
  const limiter = (limit: number, message: string) =>
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({ code: "TOO_MANY_REQUESTS", message });
      },
    });
  app.use(
    [
      "/v1/auth/otp/request",
      "/v1/auth/signup/request",
      "/v1/auth/password/reset/request",
      "/v1/auth/password/login/resend",
      "/v1/auth/email/request",
      "/v1/auth/email/link/request",
    ],
    limiter(config.otpRateLimit, "Too many codes requested. Try again later."),
  );
  app.use(
    [
      "/v1/auth/password/login",
      "/v1/auth/password/setup",
      "/v1/auth/otp/verify",
      "/v1/auth/signup/confirm",
      "/v1/auth/password/reset/confirm",
      "/v1/auth/email/verify",
      "/v1/auth/email/link/confirm",
    ],
    limiter(config.loginRateLimit, "Too many login attempts. Try again later."),
  );
  // Adding an email needs the phone login's token.
  app.use("/v1", authenticate, api.router);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
