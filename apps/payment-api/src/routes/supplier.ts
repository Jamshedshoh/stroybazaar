import { prisma } from "@stroybazaar/db";
import { loadPaymentSettings, notFound, passLimitReached, premiumAccess, SupplierHeader, supplierIdOf, type ApiRouter } from "@stroybazaar/server";
import type { AppConfig } from "../app";
import { methodsOf, openPayment } from "../payments";
import * as S from "../schemas";
import { paymentPayload } from "../serializers";

export function registerSupplierRoutes(api: ApiRouter, { gateway, publicUrl, supplierAppUrl }: AppConfig) {
  const common = { tags: ["Supplier"], access: "authenticated" as const, headers: SupplierHeader };

  api.route({
    ...common,
    method: "get",
    path: "/supplier/payment-options",
    summary: "What can be paid for here, and how",
    response: { status: 200, description: "OK.", schema: S.PaymentOptions },
    errors: [403, 409],
    handler: async ({ user, headers }) => {
      supplierIdOf(user, headers);
      const settings = await loadPaymentSettings();
      return { ready: !!gateway, adsOn: settings.adsOn, methods: methodsOf(settings) };
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/supplier/premium",
    summary: "The premium features, and what the supplier has of them",
    response: { status: 200, description: "OK.", schema: S.PremiumOffer.array() },
    errors: [403, 409],
    handler: async ({ user, headers }) => {
      const supplierId = supplierIdOf(user, headers);
      const settings = await loadPaymentSettings();
      return Promise.all(
        settings.prices.map(async ({ feature, price }) => {
          const access = await premiumAccess(supplierId, feature);
          return {
            feature,
            price,
            state: access.state,
            hasPass: access.hasPass,
            endsAt: access.endsAt?.toISOString() ?? null,
            trialDays: settings.trialDays,
            limitReached: await passLimitReached(supplierId, access, settings.passUsd),
          };
        }),
      );
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/payments",
    summary: "Start paying for a booking or a premium feature",
    description:
      "Send the person to `url`. The amount is the booking's price or the feature's price now. 409 `SWITCHED_OFF` when it isn't paid for online, `ALREADY_PAID`, or `TOO_LATE` when the booking's time to pay is over; 422 `BAD_METHOD`; 502 `ALIF_UNREACHABLE`; 503 `PAYMENTS_NOT_SET_UP`.",
    body: S.CreatePayment,
    response: { status: 201, description: "Started.", schema: S.CreatedPayment },
    errors: [403, 404, 409, 422, 502, 503],
    handler: async ({ user, headers, body }) => {
      const { from, ...what } = body;
      const { payment, url } = await openPayment(gateway, {
        ...what,
        supplierId: supplierIdOf(user, headers),
        userId: user.id,
        returnUrl: (id) => (from === "phone" ? `${publicUrl}/paid` : `${supplierAppUrl}/payments/${id}`),
      });
      console.info(`[payment] ${payment.id} opened kind=${payment.kind} amount=${payment.amount.toFixed(2)} supplier=${payment.supplierId} by=${user.id}`);
      return { payment: paymentPayload(payment), url };
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/supplier/payments",
    summary: "The supplier's payments",
    response: { status: 200, description: "Newest first, the last 200.", schema: S.Payment.array() },
    errors: [403, 409],
    handler: async ({ user, headers }) =>
      (await prisma.payment.findMany({ where: { supplierId: supplierIdOf(user, headers) }, orderBy: { createdAt: "desc" }, take: 200 })).map(paymentPayload),
  });

  api.route({
    ...common,
    method: "get",
    path: "/supplier/payments/{paymentId}",
    summary: "One of the supplier's payments",
    params: S.PaymentParams,
    response: { status: 200, description: "OK.", schema: S.Payment },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const found = await prisma.payment.findFirst({ where: { id: params.paymentId, supplierId: supplierIdOf(user, headers) } });
      if (!found) throw notFound("Payment");
      return paymentPayload(found);
    },
  });
}
