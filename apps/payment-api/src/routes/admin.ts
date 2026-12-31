import { prisma, type Payment, type Prisma } from "@stroybazaar/db";
import { addDays, addPass, conflict, loadPaymentSettings, lockPayments, notFound, tajikDayStart, unprocessable, type ApiRouter } from "@stroybazaar/server";
import type { AppConfig } from "../app";
import { premiumOffers } from "../premium";
import { refundByAdmin, refundedByHand, startByHand } from "../refunds";
import * as S from "../schemas";
import { paymentPayload } from "../serializers";

const TO_REFUND = { status: "refund_due", refundByHand: true } as const satisfies Prisma.PaymentWhereInput;

async function peopleOf(ids: (string | null)[]) {
  const people = await prisma.user.findMany({ where: { id: { in: [...new Set(ids.filter((id) => id !== null))] } }, select: { id: true, name: true, phone: true } });
  return (id: string | null) => people.find((p) => p.id === id) ?? null;
}

const adminPayload = (p: Payment & { supplier: { id: string; name: string } }, person: Awaited<ReturnType<typeof peopleOf>>) => ({
  ...paymentPayload(p),
  orderNo: p.orderNo,
  transactionId: p.transactionId,
  supplier: p.supplier,
  payer: person(p.userId),
  refundReason: p.refundReason,
  refundByHand: p.refundByHand,
  refundReference: p.refundReference,
  sending: p.sendingAt && { at: p.sendingAt.toISOString(), by: person(p.sendingById) },
});
const include = { supplier: { select: { id: true, name: true } } } as const;

async function describePayment(id: string) {
  const payment = await prisma.payment.findUnique({ where: { id }, include: { ...include, events: { orderBy: { createdAt: "asc" } } } });
  if (!payment) throw notFound("Payment");
  const person = await peopleOf([payment.userId, payment.sendingById, ...payment.events.map((e) => e.actorId)]);
  return {
    ...adminPayload(payment, person),
    events: payment.events.map((e) => ({ kind: e.kind, note: e.note, actor: person(e.actorId), createdAt: e.createdAt.toISOString() })),
  };
}

async function describeSettings(setUp: boolean) {
  const { updatedAt, updatedById, ...settings } = await loadPaymentSettings();
  return { ...settings, setUp, updatedAt: updatedAt?.toISOString() ?? null, updatedBy: (await peopleOf([updatedById]))(updatedById) };
}

export function registerAdminRoutes(api: ApiRouter, { gateway }: AppConfig) {
  const common = { tags: ["Admin"], access: ["admin" as const] };

  api.route({
    ...common,
    method: "get",
    path: "/admin/payments",
    summary: "Every payment, newest first",
    query: S.AdminPaymentQuery,
    response: { status: 200, description: "OK.", schema: S.AdminPaymentPage },
    handler: async ({ query }) => {
      const { page, pageSize } = query;
      const where: Prisma.PaymentWhereInput = {
        AND: [{ status: query.status, kind: query.kind, supplierId: query.supplierId }, query.todo ? TO_REFUND : {}],
        createdAt: { ...(query.from && { gte: tajikDayStart(query.from) }), ...(query.to && { lt: tajikDayStart(addDays(query.to, 1)) }) },
      };
      const [rows, total] = await Promise.all([
        prisma.payment.findMany({ where, include, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize }),
        prisma.payment.count({ where }),
      ]);
      const person = await peopleOf(rows.flatMap((p) => [p.userId, p.sendingById]));
      return { items: rows.map((p) => adminPayload(p, person)), total, page, pageSize };
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/admin/payments/counts",
    summary: "What waits for an admin",
    response: { status: 200, description: "OK.", schema: S.PaymentCounts },
    handler: async () => ({ refunds: await prisma.payment.count({ where: TO_REFUND }) }),
  });

  api.route({
    ...common,
    method: "get",
    path: "/admin/payments/{paymentId}",
    summary: "A payment with every step",
    params: S.PaymentParams,
    response: { status: 200, description: "OK.", schema: S.AdminPaymentDetails },
    errors: [404],
    handler: ({ params }) => describePayment(params.paymentId),
  });

  api.route({
    ...common,
    method: "post",
    path: "/admin/payments/{paymentId}/refund",
    summary: "Give a payment back, wholly or in part",
    description:
      "All of a Korti Milli or wallet payment goes back through Alif; anything else goes on the list to send by hand. All of a pass ends it, and later passes move earlier. An ad goes on: cancel its booking to stop it (that refunds it too). A part of an ad's payment can go back only when the ad is over: 409 `AD_RUNNING`. 409 `WRONG_STATE` unless it is `paid`; 422 `TOO_MUCH`.",
    params: S.PaymentParams,
    body: S.RefundRequest,
    response: { status: 200, description: "The payment.", schema: S.AdminPaymentDetails },
    errors: [404, 409, 422],
    handler: async ({ user, params, body }) => {
      await refundByAdmin(params.paymentId, body, user.id);
      console.info(`[admin] payment ${params.paymentId} refund ${body.amount} by=${user.id}`);
      return describePayment(params.paymentId);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/admin/payments/{paymentId}/sending",
    summary: "Say that you are about to send a refund by hand",
    description: "Before the money is sent. 409 `ALREADY_REFUNDED` when Alif sent it after all, `ALREADY_SENDING` when an admin has said so already, `WRONG_STATE`; 502 `ALIF_UNREACHABLE` when Alif can't be asked.",
    params: S.PaymentParams,
    response: { status: 200, description: "The payment.", schema: S.AdminPaymentDetails },
    errors: [404, 409, 502],
    handler: async ({ user, params }) => {
      await startByHand(gateway, params.paymentId, user.id);
      console.info(`[admin] payment ${params.paymentId} being refunded by hand by=${user.id}`);
      return describePayment(params.paymentId);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/admin/payments/{paymentId}/refunded",
    summary: "Say that you sent a refund by hand",
    description: "After `sending`. 409 `REFUNDED_TWICE` when Alif sent it too (the transfer number is kept in the history), `REFERENCE_USED`, `WRONG_STATE`; 502 `ALIF_UNREACHABLE` when Alif can't be asked.",
    params: S.PaymentParams,
    body: S.RefundedRequest,
    response: { status: 200, description: "The payment.", schema: S.AdminPaymentDetails },
    errors: [404, 409, 422, 502],
    handler: async ({ user, params, body }) => {
      await refundedByHand(gateway, params.paymentId, body.reference, user.id);
      console.info(`[admin] payment ${params.paymentId} refunded by hand by=${user.id}`);
      return describePayment(params.paymentId);
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/admin/payment-settings",
    summary: "What is paid for, and the prices",
    response: { status: 200, description: "OK.", schema: S.PaymentSettings },
    handler: () => describeSettings(!!gateway),
  });

  api.route({
    ...common,
    method: "put",
    path: "/admin/payment-settings",
    summary: "Change what is paid for, and the prices",
    description:
      "Counts for payments started afterwards; those already started go on. 409 `PAYMENTS_NOT_SET_UP` when something is switched on without Alif; 422 `PRICE_MISSING` when premium is on and a feature that is on has no price.",
    body: S.UpdatePaymentSettings,
    response: { status: 200, description: "Saved.", schema: S.PaymentSettings },
    errors: [409, 422],
    handler: async ({ user, body }) => {
      const { prices, ...switches } = body;
      if (!gateway && (body.adsOn || body.premiumOn)) throw conflict("PAYMENTS_NOT_SET_UP", "Online payment isn't set up on this server, so nothing could be paid.");
      const known = (await loadPaymentSettings()).prices.map((old) => prices.find((p) => p.feature === old.feature) ?? old);
      if (body.premiumOn && known.some((p) => p.on && p.price <= 0)) throw unprocessable("PRICE_MISSING", "Set a price for every premium feature that is on.");
      const data = { ...switches, updatedById: user.id };
      await prisma.$transaction([
        prisma.paymentSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data }),
        ...prices.map(({ feature, price, on }) => prisma.premiumPrice.upsert({ where: { feature }, create: { feature, price, on }, update: { price, on } })),
      ]);
      console.info(`[admin] payment settings ${JSON.stringify(body)} by=${user.id}`);
      return describeSettings(!!gateway);
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/admin/suppliers/{supplierId}/premium",
    summary: "What a supplier has of the premium features",
    params: S.SupplierParams,
    response: { status: 200, description: "OK.", schema: S.PremiumOffer.array() },
    handler: ({ params }) => premiumOffers(params.supplierId),
  });

  api.route({
    ...common,
    method: "post",
    path: "/admin/passes",
    summary: "Give a supplier free days of a premium feature",
    description: "They start now, or when what the supplier already has ends.",
    body: S.GivePass,
    response: { status: 201, description: "What the supplier has now.", schema: S.PremiumOffer.array() },
    errors: [404, 422],
    handler: async ({ user, body }) => {
      if (!(await prisma.supplier.count({ where: { id: body.supplierId } }))) throw notFound("Supplier");
      await prisma.$transaction(async (tx) => {
        await lockPayments(tx, body.supplierId);
        await addPass(tx, { ...body, source: "gift", givenById: user.id });
      });
      console.info(`[admin] ${body.days} days of ${body.feature} given to supplier=${body.supplierId} by=${user.id}`);
      return premiumOffers(body.supplierId);
    },
  });
}
