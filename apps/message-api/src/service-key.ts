import { createHash, timingSafeEqual } from "node:crypto";
import { ApiError } from "@stroybazaar/server";
import type { Request } from "express";

// Equal-length digests, so comparing never reveals how much of a key matched.
const digest = (value: string) => createHash("sha256").update(value).digest();

/** The calling service named by the request's X-Service-Key, or 401. */
export function callerFor(req: Request, keys: Map<string, string>): string {
  const given = req.header("x-service-key");
  if (given) {
    const offered = digest(given);
    for (const [key, caller] of keys) {
      if (timingSafeEqual(offered, digest(key))) return caller;
    }
  }
  throw new ApiError(401, "UNAUTHORIZED", "Missing or invalid service key.");
}
