import { prisma } from "@stroybazaar/db";
import type { ApiRouter } from "@stroybazaar/server";
import { checkAppAccess, membershipsInclude } from "../account";
import { consumeCode, issueCode, OTP_TTL_SECONDS } from "../otp";
import * as S from "../schemas";
import { startSession } from "../session";
import type { SmsSender } from "../sms";

export function registerAuthRoutes(api: ApiRouter, sms: SmsSender) {
  api.route({
    method: "post",
    path: "/auth/otp/request",
    tags: ["Auth"],
    summary: "Request an SMS OTP code",
    description:
      "Always returns the same response, whether or not a code was sent, so phone numbers cannot be enumerated. Rate limited per IP and per phone.",
    access: "public",
    body: S.OtpRequest,
    response: { status: 200, description: "Code sent (or throttled).", schema: S.OtpRequestResult },
    errors: [429],
    handler: async ({ body, req }) => {
      const code = await issueCode({ target: body.phone, channel: "sms", purpose: "login" });
      if (code) {
        await sms.send(body.phone, `StroyBazaar code: ${code}`);
        console.info(`[auth] otp requested phone=${body.phone} ip=${req.ip}`);
      } else {
        console.warn(`[auth] otp throttled phone=${body.phone} ip=${req.ip}`);
      }
      return { sent: true, expiresIn: OTP_TTL_SECONDS };
    },
  });

  api.route({
    method: "post",
    path: "/auth/otp/verify",
    tags: ["Auth"],
    summary: "Verify OTP and receive a JWT",
    description:
      "Creates an account on first login to the buyer app. Each successful login is recorded with its `app`. Logging into the supplier app needs a supplier link (403 `NO_SUPPLIER`), and into the admin app a moderator (403 `NOT_A_MODERATOR`); refused logins get no token and record nothing.",
    access: "public",
    body: S.OtpVerify,
    response: { status: 200, description: "Authenticated.", schema: S.AuthToken },
    errors: [401, 403, 429],
    handler: async ({ body, req }) => {
      try {
        await consumeCode({ target: body.phone, channel: "sms", purpose: "login" }, body.code);
      } catch (error) {
        console.warn(`[auth] otp verify failed phone=${body.phone} ip=${req.ip}`);
        throw error;
      }
      const user =
        body.app === "buyer"
          ? await prisma.user.upsert({ where: { phone: body.phone }, update: {}, create: { phone: body.phone }, include: membershipsInclude })
          : await prisma.user.findUnique({ where: { phone: body.phone }, include: membershipsInclude });
      checkAppAccess(user, body.app, `phone=${body.phone}`);
      return startSession(user!, body.app, `phone=${body.phone} ip=${req.ip}`);
    },
  });
}
