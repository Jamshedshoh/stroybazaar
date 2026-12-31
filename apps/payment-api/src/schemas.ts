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
    premiumOn: z.boolean().openapi({ description: "Whether premium features need a pass after the free days." }),
    hasPayments: z.boolean().openapi({ description: "Whether the supplier ever started a payment." }),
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
    refundReason: z.enum(["twice", "place_gone", "amount", "cancelled", "other"]).nullable().openapi({
      description: "`twice`: it was already paid. `place_gone`: the money came after the ad's places were given up. `amount`: Alif took another amount. `cancelled`: the booking was cancelled.",
    }),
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
    onSale: z.boolean().openapi({ description: "Whether a pass can be bought now." }),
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

// Admin ---------------------------------------------------------------------------------------------

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).openapi({ description: "A day in Tajikistan." });
const cents = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
const Somoni = z.number().max(1_000_000).refine(cents, "At most two decimals");
const Person = z.object({ id: z.string(), name: z.string().nullable(), phone: z.string() }).openapi("PaymentPerson");

export const AdminPaymentQuery = z.object({
  status: PaymentStatus.optional(),
  kind: PaymentKind.optional(),
  supplierId: Id.optional(),
  from: Day.optional(),
  to: Day.optional(),
  todo: z.enum(["refunds"]).optional().openapi({ description: "`refunds`: only those an admin has to send back." }),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
});

export const AdminPayment = Payment.extend({
  orderNo: z.string().openapi({ description: "The order number Alif knows it by." }),
  transactionId: z.string().nullable().openapi({ description: "Alif's own number." }),
  supplier: z.object({ id: z.string(), name: z.string() }),
  payer: Person.nullable(),
  refundReason: z.string().nullable().openapi({ description: "`twice`, `place_gone`, `amount`, `cancelled`, or an admin's words." }),
  refundByHand: z.boolean().openapi({ description: "Alif can't send this back: an admin does." }),
  refundReference: z.string().nullable(),
  sending: z.object({ at: z.string(), by: Person.nullable() }).nullable().openapi({ description: "The admin who said they send this refund by hand." }),
}).openapi("AdminPayment");

export const AdminPaymentPage = z.object({ items: AdminPayment.array(), total: z.number().int(), page: z.number().int(), pageSize: z.number().int() }).openapi("AdminPaymentPage");
export const AdminPaymentDetails = AdminPayment.extend({
  events: z.object({ kind: z.string(), note: z.string().nullable(), actor: Person.nullable(), createdAt: z.string() }).array(),
}).openapi("AdminPaymentDetails");
export const PaymentCounts = z.object({ refunds: z.number().int() }).openapi("PaymentCounts");

export const RefundRequest = z.object({ amount: Somoni.positive(), reason: z.string().trim().min(1).max(500) }).openapi("RefundPaymentRequest");
export const RefundedRequest = z.object({ reference: z.string().trim().min(1).max(100).openapi({ description: "The transfer's number." }) }).openapi("RefundedByHandRequest");

export const UpdatePaymentSettings = z
  .object({
    adsOn: z.boolean().openapi({ description: "Booking a sponsored spot has to be paid for." }),
    premiumOn: z.boolean().openapi({ description: "Premium features need a pass after the free days." }),
    cardsOn: z.boolean().openapi({ description: "Offer Visa and Mastercard. Alif can't refund them: an admin sends those refunds." }),
    trialDays: z.number().int().min(0).max(365),
    passUsd: z.number().min(0.01).max(1000).refine(cents, "At most two decimals").openapi({ description: "US dollars the assistant may use on one pass." }),
    prices: z.object({ feature: Feature, price: Somoni.min(0).openapi({ description: "Somoni for 30 days." }), on: z.boolean() }).array().max(PREMIUM_FEATURES.length),
  })
  .openapi("UpdatePaymentSettings");
export const PaymentSettings = UpdatePaymentSettings.extend({
  setUp: z.boolean().openapi({ description: "Whether this server can reach Alif (or plays it, in development)." }),
  updatedAt: z.string().nullable(),
  updatedBy: Person.nullable(),
}).openapi("PaymentSettings");

export const GivePass = z.object({ supplierId: Id, feature: Feature, days: z.number().int().min(1).max(365) }).openapi("GivePass");
export const SupplierParams = z.object({ supplierId: Id });
