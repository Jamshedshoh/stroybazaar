import { prisma } from "@stroybazaar/db";
import { ApiError, assertPhoneAllowed, conflict, signSetupToken, type ApiRouter } from "@stroybazaar/server";
import { checkAppAccess, markPhoneVerified, membershipsInclude } from "../account";
import { consumeCode, deliverCode, issueCode, OTP_TTL_SECONDS, type CodeFor } from "../otp";
import * as S from "../schemas";
import type { SmsSender } from "../sms";

export const passwordAlreadySet = () => conflict("PASSWORD_SET", "This account already has a password. Log in with it.");

/**
 * SMS codes for accounts that have no password yet (from before passwords): one code, then the
 * account must set a password with `POST /auth/password/setup`. Codes only go to accounts that
 * exist, have no password and may use the app asking.
 */
export function registerAuthRoutes(api: ApiRouter, sms: SmsSender) {
  api.route({
    method: "post",
    path: "/auth/otp/request",
    tags: ["Auth"],
    summary: "SMS a code to an account that has no password yet",
    description:
      "Only for accounts that must set a password: an unknown number gets 404 `NO_ACCOUNT` (sign up instead), one that can't use `app` gets 403 `NO_SUPPLIER` / `NOT_A_MODERATOR`, and one with a password 409 `PASSWORD_SET`; none of these send an SMS. At most 3 codes per number per 10 minutes (extra requests get the same response). Rate limited per IP.",
    access: "public",
    body: S.OtpRequest,
    response: { status: 200, description: "Code sent (or throttled).", schema: S.OtpRequestResult },
    errors: [403, 404, 409, 422, 429, 503],
    handler: async ({ body, req }) => {
      await assertPhoneAllowed(body.phone);
      const user = await prisma.user.findUnique({ where: { phone: body.phone }, include: membershipsInclude });
      if (!user) throw new ApiError(404, "NO_ACCOUNT", "No account uses this phone number. Sign up first.");
      checkAppAccess(user, body.app, `phone=${body.phone}`);
      if (user.passwordHash) throw passwordAlreadySet();
      const which: CodeFor = { target: body.phone, channel: "sms", purpose: "login" };
      const code = await issueCode(which);
      if (code) {
        await deliverCode(which, code, () =>
          sms.send(body.phone, `StroyBazaar code: ${code}`, { purpose: "password_setup_code", userId: user.id }),
        );
        console.info(`[auth] setup code phone=${body.phone} ip=${req.ip}`);
      } else {
        console.warn(`[auth] setup code throttled phone=${body.phone} ip=${req.ip}`);
      }
      return { sent: true, expiresIn: OTP_TTL_SECONDS };
    },
  });

  api.route({
    method: "post",
    path: "/auth/otp/verify",
    tags: ["Auth"],
    summary: "Verify the SMS code and get a token for setting the password",
    description:
      "Returns a setup token (10 minutes) for `POST /auth/password/setup`, not a session: the account signs in once it has a password. The same `app` rules apply. Never creates an account. 503 `CODE_NOT_CHECKED` when an SMS code Twilio Verify sent couldn't be checked (try again).",
    access: "public",
    body: S.OtpVerify,
    response: { status: 200, description: "Code accepted.", schema: S.SetupTokenResult },
    errors: [401, 403, 409, 422, 429, 503],
    handler: async ({ body, req }) => {
      await assertPhoneAllowed(body.phone);
      try {
        await consumeCode({ target: body.phone, channel: "sms", purpose: "login" }, body.code, sms);
      } catch (error) {
        console.warn(`[auth] otp verify failed phone=${body.phone} ip=${req.ip}`);
        throw error;
      }
      const user = await prisma.user.findUnique({ where: { phone: body.phone }, include: membershipsInclude });
      checkAppAccess(user, body.app, `phone=${body.phone}`);
      if (!user) throw new ApiError(404, "NO_ACCOUNT", "No account uses this phone number. Sign up first.");
      if (user.passwordHash) throw passwordAlreadySet();
      await markPhoneVerified(user.id);
      const { token, expiresAt } = await signSetupToken(user.id, body.app);
      return { setupToken: token, expiresIn: Math.round((expiresAt.getTime() - Date.now()) / 1000) };
    },
  });
}
