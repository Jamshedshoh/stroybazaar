import { PAY_METHODS, PREMIUM_FEATURES, z } from "@stroybazaar/server";

const Id = z.string().min(1).max(64);
export const Method = z.enum(PAY_METHODS).openapi("PayMethod");
export const Feature = z.enum(PREMIUM_FEATURES).openapi("PremiumFeature", { description: "`assistant`: the suppliers' AI assistant." });
export const PaymentStatus = z.enum(["waiting", "paid", "failed", "refund_due", "refunding", "refunded"]).openapi("PaymentStatus", {
  description:
    "`waiting`: not paid yet, as far as Alif says. `failed`: declined, or not paid within a day. `refund_due` and `refunding`: the money is on its way back, wholly or in part (`refundAmount`).",
});
export const PaymentKind = z.enum(["booking", "pass"]).openapi("PaymentKind");

export const PaymentParams = z.object({ paymentId: Id });

export const PaymentOptions = z
  .object({
    ready: z.boolean().openapi({ description: "Whether anything can be paid here now." }),
    adsOn: z.boolean().openapi({ description: "Whether booking a sponsored spot has to be paid for." }),
    methods: Method.array(),
  })
  .openapi("PaymentOptions");

const From = z.enum(["web", "phone"]).default("web").openapi({ description: "Where Alif sends the person back to: the supplier website, or a page that says to go back to the app." });
export const CreatePayment = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("booking"), bookingId: Id, method: Method, from: From }),
    z.object({ kind: z.literal("pass"), feature: Feature, method: Method, from: From }),
  ])
  .openapi("CreatePayment");

export const Payment = z
  .object({
    id: z.string(),
    kind: PaymentKind,
    feature: Feature.nullable(),
    bookingId: z.string().nullable(),
    amount: z.number().openapi({ description: "Somoni." }),
    method: Method,
    status: PaymentStatus,
    refundAmount: z.number().nullable(),
    createdAt: z.string(),
    paidAt: z.string().nullable(),
    refundedAt: z.string().nullable(),
  })
  .openapi("Payment");

export const CreatedPayment = z
  .object({ payment: Payment, url: z.string().openapi({ description: "Alif's page: send the person there." }) })
  .openapi("CreatedPayment");

export const PremiumOffer = z
  .object({
    feature: Feature,
    price: z.number().openapi({ description: "Somoni for 30 days." }),
    state: z.enum(["open", "trial_ready", "trial", "pass", "none"]).openapi({
      description: "`open`: nothing to pay for. `trial_ready`: the free days start with the first use. `none`: a pass is needed.",
    }),
    hasPass: z.boolean().openapi({ description: "A pass is on now, or follows the trial." }),
    endsAt: z.string().nullable(),
    trialDays: z.number().int(),
    limitReached: z.boolean().openapi({ description: "The pass is on, but used up until its 30 days are over." }),
  })
  .openapi("PremiumOffer");

export const AlifCall = z.record(z.string(), z.unknown()).openapi("AlifCall");
export const Received = z.object({ ok: z.literal(true) }).openapi("AlifCallReceived");
