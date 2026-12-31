import { prisma, type Language, type UserRole } from "@stroybazaar/db";
import type { RequestHandler } from "express";
import { SignJWT, jwtVerify } from "jose";
import { isPhoneAllowed } from "@stroybazaar/shared";
import { loadAuthSettings } from "./auth-settings";
import { unauthorized } from "./errors";

export interface AuthUser {
  id: string;
  phone: string;
  name: string | null;
  role: UserRole;
  language: Language;
  /** Bumped when every session is ended (logout, password change or reset). */
  tokenVersion: number;
  /** Suppliers the user is staff of, oldest membership first. Staff can also buy. */
  supplierIds: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;
const DEV_SECRET = "dev-only-insecure-jwt-secret-change-me";

function secretKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret && process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be set in production");
  }
  return new TextEncoder().encode(secret ?? DEV_SECRET);
}

const SETUP_TTL_SECONDS = 10 * 60;

/**
 * Signs a login token (auth-api issues them; tests mint them directly). `tokenVersion` is the
 * user's current version: logging out, changing or resetting the password bump it, which ends
 * every token signed before.
 */
export async function signAccessToken(userId: string, tokenVersion = 0) {
  const expiresAt = new Date(Date.now() + TOKEN_TTL_SECONDS * 1000);
  const token = await new SignJWT({ tv: tokenVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(secretKey());
  return { token, expiresAt };
}

/**
 * The user and token version in a login token signed by auth-api, or null when it is invalid,
 * expired or not a login token (a setup token). Tokens from before versions read as version 0.
 */
export async function verifyAccessToken(token: string): Promise<{ userId: string; tv: number } | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (payload.typ !== undefined || !payload.sub) return null;
    return { userId: payload.sub, tv: typeof payload.tv === "number" ? payload.tv : 0 };
  } catch {
    return null;
  }
}

const SETUP_APPS = ["buyer", "supplier", "admin", "driver"] as const;
export type SetupApp = (typeof SETUP_APPS)[number];
const isSetupApp = (app: unknown): app is SetupApp => SETUP_APPS.includes(app as SetupApp);

/**
 * A 10-minute token that only lets an account without a password set one (after an SMS code).
 * `typ: "setup"` keeps it from ever working as a login token.
 */
export async function signSetupToken(userId: string, app: SetupApp) {
  const expiresAt = new Date(Date.now() + SETUP_TTL_SECONDS * 1000);
  const token = await new SignJWT({ typ: "setup", app })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(secretKey());
  return { token, expiresAt };
}

/** The account and app in a valid setup token, or null. */
export async function verifySetupToken(token: string): Promise<{ userId: string; app: SetupApp } | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    const app = payload.app;
    if (payload.typ !== "setup" || !payload.sub || !isSetupApp(app)) return null;
    return { userId: payload.sub, app };
  } catch {
    return null;
  }
}

const CHALLENGE_TTL_SECONDS = 10 * 60;

/**
 * A 10-minute token for the SMS code step of a phone sign-in, given once the password was right.
 * `typ: "challenge"` keeps it from working as a login or setup token; `tv` ties it to the account's
 * token version, so a reset or logout meanwhile ends it.
 */
export async function signChallengeToken(userId: string, app: SetupApp, tv: number) {
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_SECONDS * 1000);
  const token = await new SignJWT({ typ: "challenge", app, tv })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(secretKey());
  return { token, expiresAt };
}

/** The account, app and token version in a valid challenge token, or null. */
export async function verifyChallengeToken(token: string): Promise<{ userId: string; app: SetupApp; tv: number } | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    const app = payload.app;
    if (payload.typ !== "challenge" || !payload.sub || typeof payload.tv !== "number") return null;
    if (!isSetupApp(app)) return null;
    return { userId: payload.sub, app, tv: payload.tv };
  } catch {
    return null;
  }
}

/**
 * Resolves `Authorization: Bearer <JWT>` into `req.user`. Requests without the header pass
 * through anonymously; routes enforce access themselves. The user is re-read on every request
 * so role and supplier changes take effect immediately.
 */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.header("authorization");
  if (!header) return next();

  const [scheme, token] = header.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) throw unauthorized();

  const claims = await verifyAccessToken(token);
  if (!claims) throw unauthorized();

  const user = await prisma.user.findUnique({
    where: { id: claims.userId },
    select: {
      id: true,
      phone: true,
      name: true,
      role: true,
      language: true,
      tokenVersion: true,
      memberships: { select: { supplierId: true }, orderBy: { createdAt: "asc" } },
    },
  });
  // Logged out, or the password changed, since this token was signed.
  if (!user || user.tokenVersion !== claims.tv) throw unauthorized();
  // Admins turned the phone's country off: signed out until it is back on (the settings are read fresh each time).
  if (!isPhoneAllowed(user.phone, (await loadAuthSettings()).countries)) throw unauthorized();

  const { memberships, ...rest } = user;
  req.user = { ...rest, supplierIds: memberships.map((m) => m.supplierId) };
  next();
};
