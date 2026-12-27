import { prisma } from "@stroybazaar/db";
import { ApiError, conflict, unprocessable, type ApiRouter } from "@stroybazaar/server";
import { checkAppAccess, membershipsInclude, serializeUser } from "../account";
import type { EmailSender } from "../email";
import { consumeCode, deliverCode, issueCode, OTP_TTL_SECONDS, type CodeFor } from "../otp";
import type { CodeMeta } from "../sms";
import { checkAccountPassword } from "../lockout";
import { assertStrongPassword, hashPassword } from "../password";
import * as S from "../schemas";
import { startSession } from "../session";

const invalidCredentials = () => new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");


/**
 * Email sign-in, a second way into an account that signs in by phone: the user adds an email and
 * password once (confirming the email with a code), then signs in with email + password followed by
 * a code emailed every time.
 */
export function registerEmailRoutes(api: ApiRouter, email: EmailSender) {
  const sendCode = (which: CodeFor, code: string, why: string, meta: CodeMeta) =>
    deliverCode(which, code, () =>
      email.send(which.target, `StroyBazaar code: ${code}`, `Your StroyBazaar code is ${code}. ${why} It expires in 5 minutes.`, meta),
    );

  api.route({
    method: "post",
    path: "/auth/email/request",
    tags: ["Auth"],
    summary: "Check email and password, then email a sign-in code",
    description:
      "A wrong password and an email no account uses get the same 401 `INVALID_CREDENTIALS`, and nothing is sent. With the right password a code is emailed (at most 3 per 10 minutes; extra requests get the same response). Rate limited per IP.",
    access: "public",
    body: S.EmailSignInRequest,
    response: { status: 200, description: "Code sent (or throttled).", schema: S.OtpRequestResult },
    errors: [401, 429, 503],
    handler: async ({ body, req }) => {
      const user = await prisma.user.findUnique({
        where: { email: body.email },
        select: { id: true, passwordHash: true, failedLogins: true, lockedUntil: true },
      });
      if (!(await checkAccountPassword(user, body.password))) {
        console.warn(`[auth] email sign-in refused (credentials) email=${body.email} ip=${req.ip}`);
        throw invalidCredentials();
      }
      const which: CodeFor = { target: body.email, channel: "email", purpose: "login" };
      const code = await issueCode(which);
      if (code) await sendCode(which, code, "Enter it to sign in.", { purpose: "email_login_code", userId: user!.id });
      else console.warn(`[auth] email code throttled email=${body.email} ip=${req.ip}`);
      return { sent: true, expiresIn: OTP_TTL_SECONDS };
    },
  });

  api.route({
    method: "post",
    path: "/auth/email/verify",
    tags: ["Auth"],
    summary: "Verify the emailed code and receive a JWT",
    description:
      "Second step of email sign-in, after `POST /auth/email/request`. Same `app` rules and token as phone sign-in; never creates an account.",
    access: "public",
    body: S.EmailVerify,
    response: { status: 200, description: "Authenticated.", schema: S.AuthToken },
    errors: [401, 403, 429],
    handler: async ({ body, req }) => {
      await consumeCode({ target: body.email, channel: "email", purpose: "login" }, body.code);
      const user = await prisma.user.findUnique({ where: { email: body.email }, include: membershipsInclude });
      if (!user) throw invalidCredentials();
      checkAppAccess(user, body.app, `email=${body.email}`);
      return startSession(user, body.app, `email=${body.email} ip=${req.ip}`);
    },
  });

  api.route({
    method: "post",
    path: "/auth/email/link/request",
    tags: ["Auth"],
    summary: "Email a code to confirm an email for your account",
    description:
      "First step of adding (or replacing) your email and password. 409 `EMAIL_TAKEN` when another account uses the email.",
    access: "authenticated",
    body: S.LinkEmailRequest,
    response: { status: 200, description: "Code sent (or throttled).", schema: S.OtpRequestResult },
    errors: [409, 429, 503],
    handler: async ({ body, user }) => {
      await assertEmailFree(body.email, user.id);
      const which: CodeFor = { target: body.email, channel: "email", purpose: "link_email", userId: user.id };
      const code = await issueCode(which);
      if (code) await sendCode(which, code, "Enter it to add this email to your StroyBazaar account.", { purpose: "email_link_code", userId: user.id });
      return { sent: true, expiresIn: OTP_TTL_SECONDS };
    },
  });

  api.route({
    method: "post",
    path: "/auth/email/link/confirm",
    tags: ["Auth"],
    summary: "Confirm the code and save your email",
    description:
      "Only the account that requested the code can use it. Replaces an earlier email. The account keeps one password for phone and email sign-in: if it has one, `password` may be left out, and when given it must be that password (401 `INVALID_CREDENTIALS`; it is not changed here). An account without a password (signed in before passwords) must give one (422 `PASSWORD_REQUIRED`), with at least 12 characters including a special character (422 `WEAK_PASSWORD`).",
    access: "authenticated",
    body: S.LinkEmailConfirm,
    response: { status: 200, description: "Saved; the updated account.", schema: S.User },
    errors: [401, 409, 422, 429],
    handler: async ({ body, user }) => {
      const account = await prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { id: true, passwordHash: true, failedLogins: true, lockedUntil: true },
      });
      let passwordHash: string | undefined;
      if (account.passwordHash) {
        if (body.password !== undefined && !(await checkAccountPassword(account, body.password))) {
          throw new ApiError(401, "INVALID_CREDENTIALS", "The password is incorrect.");
        }
      } else {
        if (body.password === undefined) {
          throw unprocessable("PASSWORD_REQUIRED", "Set a password first: log out and log in again with your phone.");
        }
        assertStrongPassword(body.password);
        passwordHash = await hashPassword(body.password);
      }
      await assertEmailFree(body.email, user.id);
      await consumeCode({ target: body.email, channel: "email", purpose: "link_email", userId: user.id }, body.code);
      const updated = await prisma.user.update({
        where: { id: user.id },
        data: { email: body.email, ...(passwordHash && { passwordHash }) },
        include: membershipsInclude,
      });
      console.info(`[auth] email linked user=${user.id} email=${body.email}`);
      return serializeUser(updated);
    },
  });
}

async function assertEmailFree(email: string, userId: string) {
  const owner = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (owner && owner.id !== userId) throw conflict("EMAIL_TAKEN", "Another account already uses this email.");
}
