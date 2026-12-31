import { prisma } from "@stroybazaar/db";
import { assertPhoneAllowed, conflict, loadAuthSettings, type ApiRouter } from "@stroybazaar/server";
import { membershipsInclude } from "../account";
import { consumeCode, deliverCode, issueCode, OTP_TTL_SECONDS, type CodeFor } from "../otp";
import { assertStrongPassword, hashPassword } from "../password";
import * as S from "../schemas";
import { startSession } from "../session";
import type { SmsSender } from "../sms";

const phoneTaken = () => conflict("PHONE_TAKEN", "This phone number is already registered. Log in instead.");

/**
 * Buyer sign-up. While the admins' sign-up code is on, one SMS code proves the phone before the
 * account exists; while it is off, the account is created with phone and password only, unverified.
 */
export function registerSignUpRoutes(api: ApiRouter, sms: SmsSender) {
  api.route({
    method: "post",
    path: "/auth/signup/request",
    tags: ["Auth"],
    summary: "Start a buyer sign-up: SMS a code to a new phone number, if the sign-up code is on",
    description:
      "A registered number gets 409 `PHONE_TAKEN` and no SMS. While the sign-up code is on, an SMS code is sent (`codeSent: true`; at most 3 per number per 10 minutes, extra requests get the same response); while it is off, nothing is sent (`codeSent: false`) and the client goes straight to `POST /auth/signup/confirm`. Rate limited per IP.",
    access: "public",
    body: S.SignUpRequest,
    response: { status: 200, description: "Whether a code was sent.", schema: S.SignUpRequestResult },
    errors: [403, 409, 422, 429, 503],
    handler: async ({ body, req }) => {
      await assertPhoneAllowed(body.phone);
      if (await prisma.user.findUnique({ where: { phone: body.phone }, select: { id: true } })) throw phoneTaken();
      if (!(await loadAuthSettings()).signUpCode) return { codeSent: false };
      const which: CodeFor = { target: body.phone, channel: "sms", purpose: "signup" };
      const code = await issueCode(which);
      if (code) {
        await deliverCode(which, code, () => sms.send(body.phone, `StroyBazaar code: ${code}`, { purpose: "signup_code" }));
        console.info(`[auth] sign-up code phone=${body.phone} ip=${req.ip}`);
      } else console.warn(`[auth] sign-up code throttled phone=${body.phone} ip=${req.ip}`);
      return { codeSent: true, expiresIn: OTP_TTL_SECONDS };
    },
  });

  api.route({
    method: "post",
    path: "/auth/signup/confirm",
    tags: ["Auth"],
    summary: "Finish a buyer or driver sign-up with a password (and the SMS code, if the sign-up code is on)",
    description:
      "The password needs at least 12 characters, one of them a special character (422 `WEAK_PASSWORD`, checked before the code is used). While the sign-up code is on, `code` is required (409 `CODE_REQUIRED` without one: request a code again) and the account is created with a verified phone; while it is off, `code` is ignored and the phone stays unverified. Creates the buyer account and signs in. 503 `CODE_NOT_CHECKED` when an SMS code Twilio Verify sent couldn't be checked (try again).",
    access: "public",
    body: S.SignUpConfirm,
    response: { status: 200, description: "Account created and signed in.", schema: S.AuthToken },
    errors: [401, 403, 409, 422, 429, 503],
    handler: async ({ body, req }) => {
      await assertPhoneAllowed(body.phone);
      assertStrongPassword(body.password);
      const { signUpCode } = await loadAuthSettings();
      if (signUpCode) {
        if (!body.code) throw conflict("CODE_REQUIRED", "Sign-up now needs an SMS code. Request one first.");
        await consumeCode({ target: body.phone, channel: "sms", purpose: "signup" }, body.code, sms);
      }
      if (await prisma.user.findUnique({ where: { phone: body.phone }, select: { id: true } })) throw phoneTaken();
      const user = await prisma.user.create({
        data: {
          phone: body.phone,
          name: body.name ?? null,
          passwordHash: await hashPassword(body.password),
          phoneVerifiedAt: signUpCode ? new Date() : null,
        },
        include: membershipsInclude,
      });
      return startSession(user, body.app ?? "buyer", `phone=${body.phone} sign-up ip=${req.ip}`);
    },
  });
}
