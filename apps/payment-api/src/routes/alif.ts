import { prisma } from "@stroybazaar/db";
import type { ApiRouter } from "@stroybazaar/server";
import type { AppConfig } from "../app";
import { checkPayment } from "../payments";
import * as S from "../schemas";

export function registerAlifRoutes(api: ApiRouter, { gateway }: AppConfig) {
  api.route({
    method: "post",
    path: "/alif/callback",
    tags: ["Alif"],
    summary: "Alif says that a payment changed",
    description: "Only makes payment-api ask Alif about that payment. Always 200, so Alif stops calling: what couldn't be asked now is asked again by itself.",
    access: "public",
    body: S.AlifCall,
    response: { status: 200, description: "Received.", schema: S.Received },
    handler: async ({ body }) => {
      const about = gateway?.readCallback(body);
      if (!gateway || !about) {
        console.warn("[payment] a call that Alif didn't sign");
        return { ok: true as const };
      }
      const payment = about.orderNo
        ? await prisma.payment.findUnique({ where: { orderNo: about.orderNo }, select: { id: true } })
        : await prisma.payment.findFirst({ where: { transactionId: about.transactionId ?? "" }, select: { id: true } });
      if (!payment) {
        console.warn("[payment] Alif called about a payment we don't know");
        return { ok: true as const };
      }
      await checkPayment(gateway, payment.id).catch((error: unknown) => console.error(`[payment] ${payment.id} not checked: ${error instanceof Error ? error.message : "error"}`));
      return { ok: true as const };
    },
  });
}
