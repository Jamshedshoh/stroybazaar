import { prisma } from "@stroybazaar/db";
import {
  ApiError,
  assertPhoneAllowed,
  loadAuthSettings,
  signAccessToken,
  signChallengeToken,
  verifyChallengeToken,
  verifySetupToken,
  type ApiRouter,
} from "@stroybazaar/server";
import { checkAppAccess, markPhoneVerified, membershipsInclude, serializeUser } from "../account";
import { consumeAnyCode, consumeCode, deliverCode, issueCode, OTP_TTL_SECONDS, withdrawCode, type CodeFor } from "../otp";
import type { SmsSender } from "../sms";
import type { TelegramSender } from "../telegram";
import { checkAccountPassword } from "../lockout";
import { assertStrongPassword, hashPassword } from "../password";
import { passwordAlreadySet } from "./auth";
import * as S from "../schemas";
import { startSession } from "../session";

export const invalidPhoneCredentials = () => new ApiError(401, "INVALID_CREDENTIALS", "Phone or password is incorrect.");

/** `+992*****0101`: enough to recognise, not to read off. */
export function maskTarget(target: string) {
  return `${target.slice(0, 4)}${"*".repeat(Math.max(target.length - 8, 1))}${target.slice(-4)}`;
}

const noAccount = () => new ApiError(404, "NO_ACCOUNT", "No account uses this phone number.");

/** Phone + password sign-in (no SMS), first password, reset, change, logout and renewal. */
export function registerPasswordRoutes(api: ApiRouter, sms: SmsSender, telegram: TelegramSender) {
  api.route({
    method: "post",
    path: "/auth/password/login",
    tags: ["Auth"],
    summary: "Sign in with phone and password (then a code, for a connected Telegram or when the admins' switches ask for one)",
    description:
      "Answers `AuthToken`, or `CodeRequired` when a code step comes next: every time for an account with Telegram connected, and while the sign-in code is on; while only the sign-up code is on, once for an account whose phone was never verified. A connected account chooses where its code goes: the answer has `channel: null` and nothing is sent yet, and the code comes from `POST /auth/password/login/resend` with the chosen `channel`. When the code is there to prove the phone it goes by SMS at once (`channel: sms`), connected or not, and so does every code for an account without Telegram. The code is sent only after the password and `app` checks pass. A wrong password and an unknown phone get the same 401 `INVALID_CREDENTIALS`. An account that has no password yet gets 409 `PASSWORD_NOT_SET`: it sets one with `POST /auth/otp/request`, `/auth/otp/verify` and `/auth/password/setup`. Five wrong passwords in a row lock password sign-in for 15 minutes (429 `ACCOUNT_LOCKED`). The same `app` rules as every sign-in apply after the password check.",
    access: "public",
    body: S.PasswordLogin,
    response: { status: 200, description: "Authenticated, or a code step comes next.", schema: S.PasswordLoginResult },
    errors: [401, 403, 409, 422, 429, 503],
    handler: async ({ body, req }) => {
      await assertPhoneAllowed(body.phone);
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
      const provesPhone = signUpCode && !user!.phoneVerifiedAt;
      const connected = (await prisma.telegramSignIn.count({ where: { userId: user!.id } })) > 0;
      if (!signInCode && !connected && !provesPhone) {
        return startSession(user!, body.app, `phone=${body.phone} password ip=${req.ip}`);
      }
      const { token } = await signChallengeToken(user!.id, body.app, user!.tokenVersion);
      const to = maskTarget(user!.phone);
      // A connected account chooses Telegram or SMS first: nothing is sent until it does (the resend route sends it).
      if (connected && !provesPhone) {
        console.info(`[auth] sign-in code way asked user=${user!.id} ip=${req.ip}`);
        return { codeRequired: true as const, challengeToken: token, expiresIn: OTP_TTL_SECONDS, to, channel: null };
      }
      const { channel } = await sendLoginCode(user!, { provesPhone, wantSms: false }, `ip=${req.ip}`);
      return { codeRequired: true as const, challengeToken: token, expiresIn: OTP_TTL_SECONDS, to, channel };
    },
  });

  /**
   * Sends the code step's code and says which way it went. A connected account gets it in Telegram, unless it is
   * there to prove the phone (only an SMS code does) or the person asked for an SMS. When Telegram refuses (blocked
   * bot, Telegram down, no bot token) it goes by SMS, and the connection stays for next time. Throttled like every
   * code, 3 per 10 minutes per way: an extra request sends nothing, and `sent` says so.
   */
  const sendLoginCode = async (
    user: { id: string; phone: string },
    { provesPhone, wantSms }: { provesPhone: boolean; wantSms: boolean },
    how: string,
  ): Promise<{ channel: "sms" | "telegram"; sent: boolean }> => {
    const connection = provesPhone || wantSms ? null : await prisma.telegramSignIn.findUnique({ where: { userId: user.id } });
    if (connection) {
      const which: CodeFor = { target: connection.chatId, channel: "telegram", purpose: "login", userId: user.id };
      const code = await issueCode(which);
      if (!code) {
        console.info(`[auth] sign-in code throttled channel=telegram user=${user.id} ${how}`);
        return { channel: "telegram", sent: false };
      }
      try {
        await telegram.send(connection.chatId, `StroyBazaar code: ${code}`, { purpose: "login_code", userId: user.id, confidential: true });
        console.info(`[auth] sign-in code channel=telegram user=${user.id} ${how}`);
        return { channel: "telegram", sent: true };
      } catch (error) {
        // A send that timed out may still arrive: that code is kept, and works if it does.
        if ((error as { maybeSent?: unknown })?.maybeSent !== true) await withdrawCode(which, code);
        const reason = (error as { code?: unknown })?.code ?? (error instanceof Error ? error.name : "unknown");
        console.warn(`[auth] telegram code not sent user=${user.id} error=${String(reason)}: sending it by SMS`);
      }
    }
    const which: CodeFor = { target: user.phone, channel: "sms", purpose: "login", userId: user.id };
    const code = await issueCode(which);
    if (code) await deliverCode(which, code, () => sms.send(user.phone, `StroyBazaar code: ${code}`, { purpose: "login_code", userId: user.id }));
    console.info(`[auth] sign-in ${code ? "code" : "code throttled"} channel=sms user=${user.id} ${how}`);
    return { channel: "sms", sent: code !== null };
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
    summary: "Finish a phone sign-in with the code",
    description:
      "After `POST /auth/password/login` answered `CodeRequired`. Any live code of this sign-in works, from Telegram or by SMS. A bad or expired challenge token, or one from before a reset or logout, gets 401 `CHALLENGE_INVALID` (enter the password again); a wrong code 401 `OTP_INVALID` (5 tries per code, a wrong one counting against each). An SMS code marks the phone verified; a Telegram code doesn't. 503 `CODE_NOT_CHECKED` when an SMS code Twilio Verify sent couldn't be checked (try again).",
    access: "public",
    body: S.LoginCodeVerify,
    response: { status: 200, description: "Authenticated.", schema: S.AuthToken },
    errors: [401, 403, 429, 503],
    handler: async ({ body, req }) => {
      const { user, app } = await challengedUser(body.challengeToken);
      const candidates: CodeFor[] = [{ target: user.phone, channel: "sms", purpose: "login", userId: user.id }];
      const connection = await prisma.telegramSignIn.findUnique({ where: { userId: user.id } });
      if (connection) candidates.push({ target: connection.chatId, channel: "telegram", purpose: "login", userId: user.id });
      const used = await consumeAnyCode(candidates, body.code, sms);
      checkAppAccess(user, app, `user=${user.id}`);
      // Only an SMS code proves the phone: the help bot and the admins' count of unverified accounts rely on it.
      if (used.channel === "sms") await markPhoneVerified(user.id);
      return startSession(user, app, `phone=${user.phone} password+${used.channel} code ip=${req.ip}`);
    },
  });

  api.route({
    method: "post",
    path: "/auth/password/login/resend",
    tags: ["Auth"],
    summary: "Send the sign-in code the chosen way, or again",
    description:
      "For the code step of a phone sign-in, without the password again. After a password answer with `channel: null`, this sends the first code the way the person chose: `channel: telegram` to the connected Telegram (by SMS when Telegram refuses or the connection is gone), or `channel: sms`. It also sends the code again, and `channel: sms` is \"Send by SMS instead\". Without `channel`: Telegram for a connected account, as before, so old app builds keep working. A code that proves the phone always goes by SMS. The answer's `channel` says which way it went. Earlier codes keep working until they expire. At most 3 codes per way per 10 minutes; an extra request sends nothing and answers `sent: false` (the person already proved the password, so saying so gives nothing away). A number whose country was turned off since the password gets 403 `COUNTRY_NOT_ALLOWED` and no code. Rate limited per IP.",
    access: "public",
    body: S.LoginCodeResend,
    response: { status: 200, description: "Code sent (or throttled).", schema: S.LoginCodeResent },
    errors: [401, 403, 429, 503],
    handler: async ({ body, req }) => {
      const { user } = await challengedUser(body.challengeToken);
      await assertPhoneAllowed(user.phone);
      const { signUpCode } = await loadAuthSettings();
      const { channel, sent } = await sendLoginCode(
        user,
        { provesPhone: signUpCode && !user.phoneVerifiedAt, wantSms: body.channel === "sms" },
        `resend ip=${req.ip}`,
      );
      return { sent, expiresIn: OTP_TTL_SECONDS, to: maskTarget(user.phone), channel };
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
      "By phone: the code is sent by SMS, and the response says where, masked. Unknown accounts get 404 `NO_ACCOUNT`, accounts that can't use `app` 403; nothing is sent then. At most 3 codes per 10 minutes (extra requests get the same response). Rate limited per IP.",
    access: "public",
    body: S.PasswordResetRequest,
    response: { status: 200, description: "Code sent (or throttled).", schema: S.PasswordResetSent },
    errors: [403, 404, 422, 429, 503],
    handler: async ({ body, req }) => {
      await assertPhoneAllowed(body.phone);
      const user = await prisma.user.findUnique({ where: { phone: body.phone }, include: membershipsInclude });
      if (!user) throw noAccount();
      checkAppAccess(user, body.app, `user=${user.id}`);
      const which: CodeFor = { target: user.phone, channel: "sms", purpose: "password_reset", userId: user.id };
      const code = await issueCode(which);
      if (code) {
        await deliverCode(which, code, () => sms.send(user.phone, `StroyBazaar code: ${code}`, { purpose: "password_reset_code", userId: user.id }));
      }
      console.info(`[auth] password reset ${code ? "code" : "throttled"} user=${user.id} ip=${req.ip}`);
      return { sent: true, expiresIn: OTP_TTL_SECONDS, channel: "sms", to: maskTarget(user.phone) } as const;
    },
  });

  api.route({
    method: "post",
    path: "/auth/password/reset/confirm",
    tags: ["Auth"],
    summary: "Set a new password with the code and sign in",
    description:
      "Same phone as the request. The password needs at least 12 characters, one of them a special character (422 `WEAK_PASSWORD`). Ends every other session and clears a lockout. 503 `CODE_NOT_CHECKED` when an SMS code Twilio Verify sent couldn't be checked (try again).",
    access: "public",
    body: S.PasswordResetConfirm,
    response: { status: 200, description: "Password changed and signed in.", schema: S.AuthToken },
    errors: [401, 403, 422, 429, 503],
    handler: async ({ body, req }) => {
      await assertPhoneAllowed(body.phone);
      assertStrongPassword(body.password);
      const user = await prisma.user.findUnique({ where: { phone: body.phone }, include: membershipsInclude });
      if (user) checkAppAccess(user, body.app, `user=${user.id}`);
      await consumeCode({ target: body.phone, channel: "sms", purpose: "password_reset", userId: user?.id ?? "none" }, body.code, sms);
      const saved = await prisma.user.update({
        where: { id: user!.id },
        data: {
          passwordHash: await hashPassword(body.password),
          failedLogins: 0,
          lockedUntil: null,
          tokenVersion: { increment: 1 },
          // The SMS code proves the phone. Proving an unverified one also unlinks any email (kept from
          // when email sign-in existed), which whoever registered the number may have added.
          ...(!user!.phoneVerifiedAt && { phoneVerifiedAt: new Date(), email: null }),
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
