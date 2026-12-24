import { prisma } from "@stroybazaar/db";
import { ApiError, type ApiRouter } from "@stroybazaar/server";
import { checkAppAccess, membershipsInclude } from "../account";
import { checkAccountPassword } from "../lockout";
import * as S from "../schemas";
import { startSession } from "../session";

export const invalidPhoneCredentials = () => new ApiError(401, "INVALID_CREDENTIALS", "Phone or password is incorrect.");

/** Phone + password sign-in: no SMS. Accounts without a password set one first (one SMS code). */
export function registerPasswordRoutes(api: ApiRouter) {
  api.route({
    method: "post",
    path: "/auth/password/login",
    tags: ["Auth"],
    summary: "Sign in with phone and password",
    description:
      "No SMS is sent. A wrong password and an unknown phone get the same 401 `INVALID_CREDENTIALS`. An account that has no password yet gets 409 `PASSWORD_NOT_SET`: it sets one with `POST /auth/otp/request`, `/auth/otp/verify` and `/auth/password/setup`. Five wrong passwords in a row lock password sign-in for 15 minutes (429 `ACCOUNT_LOCKED`). The same `app` rules as every sign-in apply after the password check.",
    access: "public",
    body: S.PasswordLogin,
    response: { status: 200, description: "Authenticated.", schema: S.AuthToken },
    errors: [401, 403, 409, 429],
    handler: async ({ body, req }) => {
      const user = await prisma.user.findUnique({ where: { phone: body.phone }, include: membershipsInclude });
      if (user && !user.passwordHash) {
        throw new ApiError(409, "PASSWORD_NOT_SET", "This account has no password yet. Get a code by SMS to set one.");
      }
      if (!(await checkAccountPassword(user, body.password))) {
        console.warn(`[auth] password sign-in refused phone=${body.phone} ip=${req.ip}`);
        throw invalidPhoneCredentials();
      }
      checkAppAccess(user, body.app, `phone=${body.phone}`);
      return startSession(user!, body.app, `phone=${body.phone} password ip=${req.ip}`);
    },
  });
}
