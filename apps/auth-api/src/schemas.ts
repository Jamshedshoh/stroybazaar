import { z } from "@stroybazaar/server";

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

const App = z.enum(["buyer", "supplier", "admin"]).default("buyer").openapi({
  description:
    "The app logging in. `buyer` (web or mobile) creates the account on first login. `supplier` needs a supplier link and `admin` needs a moderator; otherwise 403 and no account is created.",
});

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

export const OtpRequest = z.object({ phone: Phone }).openapi("OtpRequest");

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

export const PasswordLogin = z.object({ phone: Phone, password: Password, app: App }).openapi("PasswordLogin");

export const SignUpRequest = z.object({ phone: Phone }).openapi("SignUpRequest");

export const SignUpConfirm = z
  .object({ phone: Phone, code: Code, password: Password, name: z.string().trim().min(1).max(100).optional() })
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
    password: Password.openapi({ description: "At least 12 characters, one of them a special character." }),
  })
  .openapi("LinkEmailConfirm");
