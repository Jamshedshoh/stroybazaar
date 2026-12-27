import { z } from "@stroybazaar/server";
import { isTajikPhone, TAJIK_ONLY_MESSAGE } from "@stroybazaar/shared";

// Component names match apps/api's, where these routes used to be, so clients keep their types.

const DateTime = z.string().openapi({ format: "date-time", example: "2026-11-17T09:30:00.000Z" });

const Phone = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, "Phone must be in E.164 format, e.g. +992925550101")
  .openapi({ example: "+992925550101", description: "E.164 format." });

const Language = z.enum(["en", "ru", "tj"]).openapi("Language");

const Email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address")
  .openapi({ example: "ali@example.com", description: "Compared without case or surrounding spaces." });

const Code = z.string().regex(/^\d{6}$/).openapi({ example: "123456" });

const APP_DESCRIPTION =
  "The app signing in. `buyer` (web or mobile) is open to every account. `supplier` needs a supplier link and `admin` needs a moderator; otherwise 403.";
const AppName = z.enum(["buyer", "supplier", "admin"]);
const App = AppName.default("buyer").openapi({ description: APP_DESCRIPTION });

export const User = z
  .object({
    id: z.string(),
    phone: Phone,
    email: z.string().nullable().openapi({ description: "Set once added with a password; then usable to sign in." }),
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

const Password = z.string().min(1).max(256).openapi({ format: "password" });

export const SetupTokenResult = z
  .object({
    setupToken: z.string().openapi({ description: "Good only for `POST /auth/password/setup`, for 10 minutes." }),
    expiresIn: z.number().int().openapi({ example: 600, description: "Seconds" }),
  })
  .openapi("SetupTokenResult");

export const PasswordSetup = z.object({ setupToken: z.string().min(1), password: Password }).openapi("PasswordSetup");

const ResetTarget = {
  phone: Phone.optional(),
  email: Email.optional(),
};
const exactlyOne = (body: { phone?: string; email?: string }) => Boolean(body.phone) !== Boolean(body.email);
const EXACTLY_ONE = { message: "Give either phone or email.", path: ["phone"] };

export const PasswordResetRequest = z
  .object({ ...ResetTarget, app: App })
  .refine(exactlyOne, EXACTLY_ONE)
  .openapi("PasswordResetRequest");

export const PasswordResetSent = z
  .object({
    sent: z.boolean().openapi({ example: true }),
    expiresIn: z.number().int().openapi({ example: 300, description: "Seconds" }),
    channel: z.enum(["sms", "email"]).openapi({ description: "Email when the account has one (free), else SMS." }),
    to: z.string().openapi({ example: "a***@example.com", description: "Where the code went, masked." }),
  })
  .openapi("PasswordResetSent");

export const PasswordResetConfirm = z
  .object({ ...ResetTarget, code: Code, password: Password, app: App })
  .refine(exactlyOne, EXACTLY_ONE)
  .openapi("PasswordResetConfirm");

export const PasswordChange = z.object({ currentPassword: Password, newPassword: Password }).openapi("PasswordChange");

export const PasswordLogin = z.object({ phone: Phone, password: Password, app: App }).openapi("PasswordLogin");

const ChallengeToken = z.string().min(1).openapi({ description: "From `CodeRequired`; good for 10 minutes." });
const MaskedTo = z.string().openapi({ example: "+992*****0101", description: "Where the code went, masked" });

export const CodeRequired = z
  .object({
    codeRequired: z.literal(true),
    challengeToken: ChallengeToken,
    expiresIn: z.number().int().openapi({ example: 300, description: "Seconds the code lives" }),
    to: MaskedTo,
  })
  .openapi("CodeRequired", {
    description: "The password was right, and an SMS code is needed too: send it with `POST /auth/password/login/verify`.",
  });

export const PasswordLoginResult = z
  .union([AuthToken, CodeRequired])
  .openapi("PasswordLoginResult", { description: "Signed in (`AuthToken`), or a code step comes next (`CodeRequired`)." });

export const LoginCodeVerify = z.object({ challengeToken: ChallengeToken, code: Code }).openapi("LoginCodeVerify");

export const LoginCodeResend = z.object({ challengeToken: ChallengeToken }).openapi("LoginCodeResend");

export const LoginCodeResent = z
  .object({ sent: z.literal(true), expiresIn: z.number().int().openapi({ example: 300 }), to: MaskedTo })
  .openapi("LoginCodeResent");

// Only Tajik numbers can sign up for now: OsonSMS reaches no others, so the code could never arrive.
export const SignUpRequest = z
  .object({ phone: Phone.refine(isTajikPhone, TAJIK_ONLY_MESSAGE).openapi({ description: "E.164 format. Only Tajik numbers (+992) for now." }) })
  .openapi("SignUpRequest");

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
  })
  .openapi("SignUpConfirm");

export const EmailSignInRequest = z.object({ email: Email, password: Password }).openapi("EmailSignInRequest");

export const EmailVerify = z
  .object({ email: Email, code: Code, app: App.openapi({ description: "As for phone sign-in; never creates an account." }) })
  .openapi("EmailVerifyRequest");

export const LinkEmailRequest = z.object({ email: Email }).openapi("LinkEmailRequest");

export const LinkEmailConfirm = z
  .object({
    email: Email,
    code: Code,
    password: Password.optional().openapi({
      description:
        "The account's password: optional when it has one (then checked, not changed); required otherwise, with at least 12 characters including a special character.",
    }),
  })
  .openapi("LinkEmailConfirm");
