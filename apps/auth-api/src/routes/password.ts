import { prisma } from "@stroybazaar/db";
import {
  ApiError,
  loadAuthSettings,
  signAccessToken,
  signChallengeToken,
  verifyChallengeToken,
  verifySetupToken,
  type ApiRouter,
} from "@stroybazaar/server";
import { checkAppAccess, markPhoneVerified, membershipsInclude, serializeUser } from "../account";
import type { EmailSender } from "../email";
import { consumeCode, deliverCode, issueCode, OTP_TTL_SECONDS, type CodeFor } from "../otp";
import type { SmsSender } from "../sms";
import { checkAccountPassword } from "../lockout";
import { assertStrongPassword, hashPassword } from "../password";
import { passwordAlreadySet } from "./auth";
import * as S from "../schemas";
import { startSession } from "../session";

export const invalidPhoneCredentials = () => new ApiError(401, "INVALID_CREDENTIALS", "Phone or password is incorrect.");

/** `a***@example.com` and `+992*****0101`: enough to recognise, not to read off. */
export function maskTarget(target: string) {
  const at = target.indexOf("@");
  if (at > 0) return `${target[0]}***${target.slice(at)}`;
  return `${target.slice(0, 4)}${"*".repeat(Math.max(target.length - 8, 1))}${target.slice(-4)}`;
}

/**
 * Where a reset code goes: the email when the account has one (free), else the phone. While the
 * phone is unverified (signed up with the sign-up code off), always the phone, so the number's
 * real owner can take back an account someone else registered with it.
 */
const resetChannel = (user: { email: string | null; phoneVerifiedAt: Date | null }) =>
  user.email && user.phoneVerifiedAt ? ("email" as const) : ("sms" as const);

const noAccount = () => new ApiError(404, "NO_ACCOUNT", "No account uses this phone number or email.");

/** Phone + password sign-in (no SMS), first password, reset, change, logout and renewal. */
export function registerPasswordRoutes(api: ApiRouter, sms: SmsSender, email: EmailSender) {
  api.route({
    method: "post",
    path: "/auth/password/login",
    tags: ["Auth"],
    summary: "Sign in with phone and password (then an SMS code, when the admins' switches ask for one)",
    description:
      "Answers `AuthToken`, or `CodeRequired` when a code step comes next: while the sign-in code is on, every time; while only the sign-up code is on, once for an account whose phone was never verified. The code is sent only after the password and `app` checks pass. A wrong password and an unknown phone get the same 401 `INVALID_CREDENTIALS`. An account that has no password yet gets 409 `PASSWORD_NOT_SET`: it sets one with `POST /auth/otp/request`, `/auth/otp/verify` and `/auth/password/setup`. Five wrong passwords in a row lock password sign-in for 15 minutes (429 `ACCOUNT_LOCKED`). The same `app` rules as every sign-in apply after the password check.",
    access: "public",
    body: S.PasswordLogin,
    response: { status: 200, description: "Authenticated, or a code step comes next.", schema: S.PasswordLoginResult },
    errors: [401, 403, 409, 429, 503],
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
      const { signUpCode, signInCode } = await loadAuthSettings();
      if (!signInCode && !(signUpCode && !user!.phoneVerifiedAt)) {
        return startSession(user!, body.app, `phone=${body.phone} password ip=${req.ip}`);
      }
      const { token } = await signChallengeToken(user!.id, body.app, user!.tokenVersion);
      await sendLoginCode(user!, `ip=${req.ip}`);
      return { codeRequired: true as const, challengeToken: token, expiresIn: OTP_TTL_SECONDS, to: maskTarget(user!.phone) };
    },
  });

  // The SMS code step of a phone sign-in. Throttled like every code: extra requests get no SMS.
  const sendLoginCode = async (user: { id: string; phone: string }, how: string) => {
    const which: CodeFor = { target: user.phone, channel: "sms", purpose: "login", userId: user.id };
    const code = await issueCode(which);
    if (code) await deliverCode(which, code, () => sms.send(user.phone, `StroyBazaar code: ${code}`, { purpose: "login_code", userId: user.id }));
    console.info(`[auth] sign-in ${code ? "code" : "code throttled"} user=${user.id} ${how}`);
  };

  const challengeInvalid = () => new ApiError(401, "CHALLENGE_INVALID", "This sign-in has expired. Enter your password again.");

  /** The account a challenge token is for, while the token is valid and no reset or logout came since. */
  const challengedUser = async (challengeToken: string) => {
    const challenge = await verifyChallengeToken(challengeToken);
    if (!challenge) throw challengeInvalid();
    const user = await prisma.user.findUnique({ where: { id: challenge.userId }, include: membershipsInclude });
    if (!user || user.tokenVersion !== challenge.tv) throw challengeInvalid();
    return { user, app: challenge.app };
  };

  api.route({
    method: "post",
    path: "/auth/password/login/verify",
    tags: ["Auth"],
    summary: "Finish a phone sign-in with the SMS code",
    description:
      "After `POST /auth/password/login` answered `CodeRequired`. A bad or expired challenge token, or one from before a reset or logout, gets 401 `CHALLENGE_INVALID` (enter the password again); a wrong code 401 `OTP_INVALID` (5 tries per code). Marks the phone verified.",
    access: "public",
    body: S.LoginCodeVerify,
    response: { status: 200, description: "Authenticated.", schema: S.AuthToken },
    errors: [401, 403, 429],
    handler: async ({ body, req }) => {
      const { user, app } = await challengedUser(body.challengeToken);
      await consumeCode({ target: user.phone, channel: "sms", purpose: "login", userId: user.id }, body.code);
      checkAppAccess(user, app, `user=${user.id}`);
      await markPhoneVerified(user.id);
      return startSession(user, app, `phone=${user.phone} password+code ip=${req.ip}`);
    },
  });

  api.route({
    method: "post",
    path: "/auth/password/login/resend",
    tags: ["Auth"],
    summary: "Send the sign-in SMS code again",
    description:
      "For the code step of a phone sign-in, without the password again. At most 3 codes per number per 10 minutes; extra requests get the same response and no SMS. Rate limited per IP.",
    access: "public",
    body: S.LoginCodeResend,
    response: { status: 200, description: "Code sent (or throttled).", schema: S.LoginCodeResent },
    errors: [401, 429, 503],
    handler: async ({ body, req }) => {
      const { user } = await challengedUser(body.challengeToken);
      await sendLoginCode(user, `resend ip=${req.ip}`);
      return { sent: true as const, expiresIn: OTP_TTL_SECONDS, to: maskTarget(user.phone) };
    },
  });

  api.route({
    method: "post",
    path: "/auth/password/setup",
    tags: ["Auth"],
    summary: "Set the first password (after the SMS code) and sign in",
    description:
      "With the setup token from `POST /auth/otp/verify`. The password needs at least 12 characters, one of them a special character (422 `WEAK_PASSWORD`). An invalid or expired token gets 401 `SETUP_INVALID`, an account that already has a password 409 `PASSWORD_SET`.",
    access: "public",
    body: S.PasswordSetup,
    response: { status: 200, description: "Password set and signed in.", schema: S.AuthToken },
    errors: [401, 403, 409, 422],
    handler: async ({ body, req }) => {
      const setup = await verifySetupToken(body.setupToken);
      if (!setup) throw new ApiError(401, "SETUP_INVALID", "This link has expired. Request a new code.");
      assertStrongPassword(body.password);
      const user = await prisma.user.findUnique({ where: { id: setup.userId }, include: membershipsInclude });
      if (!user) throw new ApiError(401, "SETUP_INVALID", "This link has expired. Request a new code.");
      if (user.passwordHash) throw passwordAlreadySet();
      checkAppAccess(user, setup.app, `user=${user.id}`);
      const saved = await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(body.password) },
        include: membershipsInclude,
      });
      return startSession(saved, setup.app, `phone=${user.phone} password set ip=${req.ip}`);
    },
  });

  api.route({
    method: "post",
    path: "/auth/password/reset/request",
    tags: ["Auth"],
    summary: "Send a code for setting a new password",
    description:
      "By phone or by email. The code is emailed when the account has an email (free), otherwise sent by SMS; while the phone is unverified it always goes by SMS, and a successful reset then unlinks the email. The response says which, masked. Unknown accounts get 404 `NO_ACCOUNT`, accounts that can't use `app` 403; nothing is sent then. At most 3 codes per 10 minutes (extra requests get the same response). Rate limited per IP.",
    access: "public",
    body: S.PasswordResetRequest,
    response: { status: 200, description: "Code sent (or throttled).", schema: S.PasswordResetSent },
    errors: [403, 404, 422, 429, 503],
    handler: async ({ body, req }) => {
      const user = await prisma.user.findUnique({
        where: body.phone ? { phone: body.phone } : { email: body.email! },
        include: membershipsInclude,
      });
      if (!user) throw noAccount();
      checkAppAccess(user, body.app, `user=${user.id}`);
      const channel = resetChannel(user);
      const target = channel === "email" ? user.email! : user.phone;
      const which: CodeFor = { target, channel, purpose: "password_reset", userId: user.id };
      const code = await issueCode(which);
      const meta = { purpose: "password_reset_code", userId: user.id } as const;
      if (code && channel === "email") {
        await deliverCode(which, code, () =>
          email.send(target, `StroyBazaar code: ${code}`, `Your StroyBazaar code is ${code}. Enter it to set a new password. It expires in 5 minutes.`, meta),
        );
      } else if (code) {
        await deliverCode(which, code, () => sms.send(target, `StroyBazaar code: ${code}`, meta));
      }
      console.info(`[auth] password reset ${code ? "code" : "throttled"} channel=${channel} user=${user.id} ip=${req.ip}`);
      return { sent: true, expiresIn: OTP_TTL_SECONDS, channel, to: maskTarget(target) } as const;
    },
  });

  api.route({
    method: "post",
    path: "/auth/password/reset/confirm",
    tags: ["Auth"],
    summary: "Set a new password with the code and sign in",
    description:
      "Same phone or email as the request. The password needs at least 12 characters, one of them a special character (422 `WEAK_PASSWORD`). Ends every other session and clears a lockout.",
    access: "public",
    body: S.PasswordResetConfirm,
    response: { status: 200, description: "Password changed and signed in.", schema: S.AuthToken },
    errors: [401, 403, 422, 429],
    handler: async ({ body, req }) => {
      assertStrongPassword(body.password);
      const user = await prisma.user.findUnique({
        where: body.phone ? { phone: body.phone } : { email: body.email! },
        include: membershipsInclude,
      });
      if (user) checkAppAccess(user, body.app, `user=${user.id}`);
      const channel = user ? resetChannel(user) : "sms";
      const target = user ? (channel === "email" ? user.email! : user.phone) : (body.phone ?? body.email!);
      await consumeCode(
        { target, channel, purpose: "password_reset", userId: user?.id ?? "none" },
        body.code,
      );
      const saved = await prisma.user.update({
        where: { id: user!.id },
        data: {
          passwordHash: await hashPassword(body.password),
          failedLogins: 0,
          lockedUntil: null,
          tokenVersion: { increment: 1 },
          // An SMS reset proves the phone; an emailed one proves only the email. Proving an unverified
          // phone also unlinks any email, which whoever registered the number may have added.
          ...(channel === "sms" && !user!.phoneVerifiedAt && { phoneVerifiedAt: new Date(), email: null }),
        },
        include: membershipsInclude,
      });
      return startSession(saved, body.app, `user=${saved.id} password reset ip=${req.ip}`);
    },
  });

  api.route({
    method: "post",
    path: "/auth/password/change",
    tags: ["Auth"],
    summary: "Change your password",
    description:
      "Needs the current password (401 `INVALID_CREDENTIALS`; wrong ones count toward the lockout). Ends every other session and returns a new token for this one.",
    access: "authenticated",
    body: S.PasswordChange,
    response: { status: 200, description: "Changed; a new token for this device.", schema: S.AuthToken },
    errors: [401, 409, 422, 429],
    handler: async ({ body, user }) => {
      const account = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      // Signed in before passwords: there is no current password to give.
      if (!account.passwordHash) {
        throw new ApiError(409, "PASSWORD_NOT_SET", "This account has no password yet. Log out, then log in with your phone to set one.");
      }
      if (!(await checkAccountPassword(account, body.currentPassword))) {
        throw new ApiError(401, "INVALID_CREDENTIALS", "The current password is incorrect.");
      }
      assertStrongPassword(body.newPassword);
      const saved = await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(body.newPassword), tokenVersion: { increment: 1 } },
        include: membershipsInclude,
      });
      console.info(`[auth] password changed user=${user.id}`);
      return issueToken(saved);
    },
  });

  api.route({
    method: "post",
    path: "/auth/logout",
    tags: ["Auth"],
    summary: "Log out everywhere",
    description: "Ends every session of the account, on every device.",
    access: "authenticated",
    response: { status: 204, description: "Logged out." },
    handler: async ({ user }) => {
      await prisma.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } });
      console.info(`[auth] logout user=${user.id}`);
    },
  });

  api.route({
    method: "post",
    path: "/auth/refresh",
    tags: ["Auth"],
    summary: "Renew the session",
    description:
      "Returns a new 30-day token for the same session; clients renew when theirs is over a day old, so an account in regular use never has to sign in again. Not recorded as a login. Refused once the session has ended (logout, password change or reset).",
    access: "authenticated",
    response: { status: 200, description: "A new token.", schema: S.AuthToken },
    errors: [401],
    handler: async ({ user }) => issueToken(await prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: membershipsInclude })),
  });
}

/** A token for an account without recording a login (renewal, password change). */
async function issueToken(user: Parameters<typeof serializeUser>[0]) {
  const { token, expiresAt } = await signAccessToken(user.id, user.tokenVersion);
  return { token, tokenType: "Bearer" as const, expiresAt: expiresAt.toISOString(), user: serializeUser(user) };
}
