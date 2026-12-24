import { renewIfOld } from "@stroybazaar/api-client";
import { NextResponse, type NextRequest } from "next/server";

// Same name as in lib/session.ts.
const SESSION_COOKIE = "sb_supplier_session";
const AUTH_API_URL = process.env.AUTH_API_URL ?? "http://localhost:4004/v1";

/**
 * Keeps a sign-in in regular use alive: once the token is over a day old it is renewed with
 * auth-api (a new 30-day token), and a session that was ended elsewhere (logout, password change
 * or reset) is dropped. Pages rendered for this request already see the new cookie.
 */
export async function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return NextResponse.next();

  const renewal = await renewIfOld(token, AUTH_API_URL);
  if (renewal.status === "fresh") return NextResponse.next();

  if (renewal.status === "renewed") request.cookies.set(SESSION_COOKIE, renewal.token);
  else request.cookies.delete(SESSION_COOKIE);
  const response = NextResponse.next({ request });
  if (renewal.status === "renewed") {
    response.cookies.set(SESSION_COOKIE, renewal.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: new Date(renewal.expiresAt),
    });
  } else {
    response.cookies.delete(SESSION_COOKIE);
  }
  return response;
}

export const config = {
  // Pages and server actions; not Next's assets or files with an extension.
  matcher: ["/((?!_next/|.*\\..*).*)"],
};
