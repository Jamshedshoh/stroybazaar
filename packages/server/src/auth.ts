import { prisma, type Language, type UserRole } from "@stroybazaar/db";
import type { RequestHandler } from "express";
import { SignJWT, jwtVerify } from "jose";
import { unauthorized } from "./errors";

export interface AuthUser {
  id: string;
  phone: string;
  /** Set once the user adds email sign-in. */
  email: string | null;
  name: string | null;
  role: UserRole;
  language: Language;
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

/** Signs a login token (auth-api issues them; tests mint them directly). */
export async function signAccessToken(userId: string) {
  const expiresAt = new Date(Date.now() + TOKEN_TTL_SECONDS * 1000);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(secretKey());
  return { token, expiresAt };
}

/** The user id in a token signed by auth-api, or null when it is invalid or expired. */
export async function verifyAccessToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    return payload.sub ?? null;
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

  const userId = await verifyAccessToken(token);
  if (!userId) throw unauthorized();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      phone: true,
      email: true,
      name: true,
      role: true,
      language: true,
      memberships: { select: { supplierId: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!user) throw unauthorized();

  const { memberships, ...rest } = user;
  req.user = { ...rest, supplierIds: memberships.map((m) => m.supplierId) };
  next();
};
