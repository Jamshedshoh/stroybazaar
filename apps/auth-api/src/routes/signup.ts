import { prisma } from "@stroybazaar/db";
import { conflict, type ApiRouter } from "@stroybazaar/server";
import { membershipsInclude } from "../account";
import { consumeCode, issueCode, OTP_TTL_SECONDS } from "../otp";
import { assertStrongPassword, hashPassword } from "../password";
import * as S from "../schemas";
import { startSession } from "../session";
import type { SmsSender } from "../sms";

const phoneTaken = () => conflict("PHONE_TAKEN", "This phone number is already registered. Log in instead.");

/** Buyer sign-up: one SMS code proves the phone, then the account gets a password. */
export function registerSignUpRoutes(api: ApiRouter, sms: SmsSender) {
  api.route({
    method: "post",
    path: "/auth/signup/request",
    tags: ["Auth"],
    summary: "Start a buyer sign-up: SMS a code to a new phone number",
    description:
      "A registered number gets 409 `PHONE_TAKEN` and no SMS. At most 3 codes per number per 10 minutes (extra requests get the same response). Rate limited per IP.",
    access: "public",
    body: S.SignUpRequest,
    response: { status: 200, description: "Code sent (or throttled).", schema: S.OtpRequestResult },
    errors: [409, 429],
    handler: async ({ body, req }) => {
      if (await prisma.user.findUnique({ where: { phone: body.phone }, select: { id: true } })) throw phoneTaken();
      const code = await issueCode({ target: body.phone, channel: "sms", purpose: "signup" });
      if (code) {
        await sms.send(body.phone, `StroyBazaar code: ${code}`);
        console.info(`[auth] sign-up code phone=${body.phone} ip=${req.ip}`);
      } else console.warn(`[auth] sign-up code throttled phone=${body.phone} ip=${req.ip}`);
      return { sent: true, expiresIn: OTP_TTL_SECONDS };
    },
  });

  api.route({
    method: "post",
    path: "/auth/signup/confirm",
    tags: ["Auth"],
    summary: "Finish a buyer sign-up with the SMS code and a password",
    description:
      "The password needs at least 12 characters, one of them a special character (422 `WEAK_PASSWORD`, checked before the code is used). Creates the buyer account and signs in. From then on the account signs in with phone and password, without SMS.",
    access: "public",
    body: S.SignUpConfirm,
    response: { status: 200, description: "Account created and signed in.", schema: S.AuthToken },
    errors: [401, 409, 422, 429],
    handler: async ({ body, req }) => {
      assertStrongPassword(body.password);
      await consumeCode({ target: body.phone, channel: "sms", purpose: "signup" }, body.code);
      if (await prisma.user.findUnique({ where: { phone: body.phone }, select: { id: true } })) throw phoneTaken();
      const user = await prisma.user.create({
        data: { phone: body.phone, name: body.name ?? null, passwordHash: await hashPassword(body.password) },
        include: membershipsInclude,
      });
      return startSession(user, "buyer", `phone=${body.phone} sign-up ip=${req.ip}`);
    },
  });
}
