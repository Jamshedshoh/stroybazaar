import { z } from "@stroybazaar/server";
import { COUNTRY_IDS } from "@stroybazaar/shared";

// Component names match apps/api's, where these routes used to be, so clients keep their types.

const DateTime = z.string().openapi({ format: "date-time", example: "2026-11-17T09:30:00.000Z" });

const Phone = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, "Phone must be in E.164 format, e.g. +992925550101")
  .openapi({ example: "+992925550101", description: "E.164 format." });

const Language = z.enum(["en", "ru", "tj"]).openapi("Language");

const Code = z.string().regex(/^\d{6}$/).openapi({ example: "123456" });

const APP_DESCRIPTION =
  "The app signing in. `buyer` (web or mobile) and `driver` (the delivery website) are open to every account. `supplier` needs a supplier link and `admin` needs a moderator; otherwise 403.";
const AppName = z.enum(["buyer", "supplier", "admin", "driver"]);
const App = AppName.default("buyer").openapi({ description: APP_DESCRIPTION });

export const User = z
  .object({
    id: z.string(),
    phone: Phone,
    role: z.enum(["buyer", "admin"]).openapi({ description: "`admin` is a moderator. Everyone can buy." }),
    name: z.string().nullable(),
    language: Language,
    supplierIds: z
      .array(z.string())
      .openapi({ description: "Suppliers the user is staff of, oldest first. Staff can also buy as themselves." }),
  })
  .openapi("User");

export const AuthToken = z
  .object({
    token: z.string().openapi({ description: "JWT, accepted by every StroyBazaar API" }),
    tokenType: z.literal("Bearer"),
    expiresAt: DateTime,
    user: User,
  })
  .openapi("AuthToken");

export const OtpRequest = z.object({ phone: Phone, app: AppName.openapi({ description: APP_DESCRIPTION }) }).openapi("OtpRequest");

export const OtpRequestResult = z
  .object({
    sent: z.boolean().openapi({ example: true }),
    expiresIn: z.number().int().openapi({ example: 300, description: "Seconds" }),
  })
  .openapi("OtpRequestResult");

export const OtpVerify = z
  .object({
    phone: Phone,
    code: Code,
    app: App,
  })
  .openapi("OtpVerifyRequest");

export const PhoneProof = z.object({ code: Code }).openapi("PhoneProof");

const Password = z.string().min(1).max(256).openapi({ format: "password" });

export const SetupTokenResult = z
  .object({
    setupToken: z.string().openapi({ description: "Good only for `POST /auth/password/setup`, for 10 minutes." }),
    expiresIn: z.number().int().openapi({ example: 600, description: "Seconds" }),
  })
  .openapi("SetupTokenResult");

export const PasswordSetup = z.object({ setupToken: z.string().min(1), password: Password }).openapi("PasswordSetup");

export const PasswordResetRequest = z.object({ phone: Phone, app: App }).openapi("PasswordResetRequest");

export const PasswordResetSent = z
  .object({
    sent: z.boolean().openapi({ example: true }),
    expiresIn: z.number().int().openapi({ example: 300, description: "Seconds" }),
    channel: z.enum(["sms"]).openapi({ description: "Always SMS: reset codes go to the account's phone." }),
    to: z.string().openapi({ example: "+992*****0101", description: "Where the code went, masked." }),
  })
  .openapi("PasswordResetSent");

export const PasswordResetConfirm = z.object({ phone: Phone, code: Code, password: Password, app: App }).openapi("PasswordResetConfirm");

export const PasswordChange = z.object({ currentPassword: Password, newPassword: Password }).openapi("PasswordChange");

export const PasswordLogin = z.object({ phone: Phone, password: Password, app: App }).openapi("PasswordLogin");

const ChallengeToken = z.string().min(1).openapi({ description: "From `CodeRequired`; good for 10 minutes." });
const MaskedTo = z.string().openapi({ example: "+992*****0101", description: "The account's phone, masked" });
const CodeChannel = z
  .enum(["sms", "telegram"])
  .openapi("CodeChannel", { description: "Which way the code went: by SMS to the phone, or to the account's connected Telegram." });

export const CodeRequired = z
  .object({
    codeRequired: z.literal(true),
    challengeToken: ChallengeToken,
    expiresIn: z.number().int().openapi({ example: 300, description: "Seconds the code lives" }),
    to: MaskedTo,
    // Its own enum: `CodeChannel` stays non-null for the resend answer, which always names a way.
    channel: z.enum(["sms", "telegram"]).nullable().openapi({
      description:
        "Which way the code went, or `null` when nothing was sent yet: an account with Telegram connected chooses first, Telegram or SMS, and gets its code from `POST /auth/password/login/resend` with that `channel`.",
    }),
  })
  .openapi("CodeRequired", {
    description:
      "The password was right, and a code is needed too (by SMS or in Telegram): send it with `POST /auth/password/login/verify`. With `channel: null` no code was sent yet: ask where to send it first.",
  });

export const PasswordLoginResult = z
  .union([AuthToken, CodeRequired])
  .openapi("PasswordLoginResult", { description: "Signed in (`AuthToken`), or a code step comes next (`CodeRequired`)." });

export const LoginCodeVerify = z.object({ challengeToken: ChallengeToken, code: Code }).openapi("LoginCodeVerify");

export const LoginCodeResend = z
  .object({
    challengeToken: ChallengeToken,
    channel: z.enum(["sms", "telegram"]).optional().openapi({
      description:
        "The way the person chose: `telegram` for the connected Telegram (by SMS if Telegram refuses), `sms` for an SMS even with Telegram connected (\"Send by SMS instead\"). Left out: Telegram for a connected account, as old app builds expect.",
    }),
  })
  .openapi("LoginCodeResend");

export const LoginCodeResent = z
  .object({
    sent: z.boolean().openapi({
      description:
        "`false`: this way's 3 codes per 10 minutes are used up, so nothing was sent; the last code still works until it expires.",
    }),
    expiresIn: z.number().int().openapi({ example: 300 }),
    to: MaskedTo,
    channel: CodeChannel,
  })
  .openapi("LoginCodeResent");

export const SignUpRequest = z
  .object({
    phone: Phone.openapi({
      description: "E.164 format. Only numbers of countries admins allowed (`GET /auth/countries`): others get 403 `COUNTRY_NOT_ALLOWED`.",
    }),
  })
  .openapi("SignUpRequest");

export const SignInCountries = z
  .object({
    countries: z.array(z.enum(COUNTRY_IDS)).openapi({
      example: ["tj", "uz"],
      description: "Ids (packages/shared countries.ts) of the countries whose numbers can sign up and sign in; Tajikistan always.",
    }),
  })
  .openapi("SignInCountries");

export const SignUpRequestResult = z
  .object({
    codeSent: z.boolean().openapi({
      description: "True: an SMS code was sent (or throttled), so confirm with it. False: the sign-up code is turned off; confirm without one.",
    }),
    expiresIn: z.number().int().optional().openapi({ example: 300, description: "Seconds the code lives, when one was sent" }),
  })
  .openapi("SignUpRequestResult");

export const SignUpConfirm = z
  .object({
    phone: Phone,
    code: Code.optional().openapi({ description: "Required while the sign-up code is on; ignored while it is off." }),
    password: Password,
    name: z.string().trim().min(1).max(100).optional(),
    app: z.enum(["buyer", "driver"]).optional().openapi({ description: "Where they signed up; the buyer site or app when left out." }),
  })
  .openapi("SignUpConfirm");

export const TelegramStatus = z
  .object({
    available: z.boolean().openapi({ description: "The server has a bot: connecting can start." }),
    connected: z.boolean().openapi({ description: "Sign-in codes for this account go to Telegram." }),
    name: z.string().nullable().openapi({ example: "Ali Karimov", description: "The Telegram name (or @username) when connected." }),
    connectedAt: DateTime.nullable(),
  })
  .openapi("TelegramStatus");

export const TelegramLinkRequest = z
  .object({ language: Language.openapi({ description: "The site's or app's language: the bot answers in it." }) })
  .openapi("TelegramLinkRequest");

export const TelegramLink = z
  .object({
    url: z.string().openapi({ example: "https://t.me/stroybazaar_bot?start=Qk3v…", description: "Opens the bot; works once." }),
    expiresIn: z.number().int().openapi({ example: 600, description: "Seconds the link works" }),
  })
  .openapi("TelegramLink");

