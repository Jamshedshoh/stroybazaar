import { z } from "@stroybazaar/server";

// Component names match apps/api's, where these routes used to be, so clients keep their types.

const DateTime = z.string().openapi({ format: "date-time", example: "2026-11-17T09:30:00.000Z" });

const Phone = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, "Phone must be in E.164 format, e.g. +992925550101")
  .openapi({ example: "+992925550101", description: "E.164 format." });

const Language = z.enum(["en", "ru", "tj"]).openapi("Language");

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
    code: z.string().regex(/^\d{6}$/).openapi({ example: "123456" }),
    app: z.enum(["buyer", "supplier", "admin"]).default("buyer").openapi({
      description:
        "The app logging in. `buyer` (web or mobile) creates the account on first login. `supplier` needs a supplier link and `admin` needs a moderator; otherwise 403 and no account is created.",
    }),
  })
  .openapi("OtpVerifyRequest");
