// Pushes to buyers about deliveries they can follow, through apps/message-api with tracker-api's own key. Three services can
// move an order, so a check every half minute finds what is new. Each notice is marked as told before it goes out: none goes
// twice, and one that fails is only logged.
import { prisma, type Language, type Prisma } from "@stroybazaar/db";
import { arrivalText } from "@stroybazaar/shared";
import { arrivalOf } from "./arrival";
import { nextOrders, orderInclude, phonesOf, turnOf } from "./orders";

const HALF_HOUR = 30 * 60_000;
/** That an order left longer ago is old news, for example when tracking is switched on for every delivery. */
const NEWS_MS = 12 * 60 * 60_000;

export type PushInput = { userId: string; text: string; data: { type: "order"; orderId: string } };
export interface PushSender {
  send(input: PushInput): Promise<void>;
}

const TEXTS = {
  onTheWay: { en: "Your order is on the way.", ru: "Ваш заказ в пути.", tj: "Фармоиши шумо дар роҳ аст." },
  next: { en: "You are next: the driver is coming to you now.", ru: "Вы следующие: водитель едет к вам.", tj: "Навбати шумо: ронанда ҳоло назди шумо меояд." },
  moved: { en: "The delivery time has changed.", ru: "Время доставки изменилось.", tj: "Вақти расонидан тағйир ёфт." },
} satisfies Record<string, Record<Language, string>>;

/** On the way, and its buyer can follow it. */
const FOLLOWED = {
  status: "out_for_delivery",
  way: { in: ["supplier", "supplier_priced"] },
  OR: [{ tracking: { chosen: true } }, { supplier: { trackDeliveries: true }, OR: [{ tracking: null }, { tracking: { chosen: null } }] }],
} satisfies Prisma.OrderWhereInput;

export async function tellBuyers(push: PushSender | null, now = new Date()): Promise<void> {
  const rows = await prisma.order.findMany({
    where: { AND: [FOLLOWED, { OR: [{ goodsPickedUpAt: { gt: new Date(now.getTime() - NEWS_MS) } }, { tracking: { toldOnTheWay: { not: null } } }] }] },
    include: { ...orderInclude, buyer: { select: { id: true, language: true } } },
    orderBy: { goodsPickedUpAt: "asc" },
  });
  const fresh = rows.filter((row) => !row.tracking).map(({ id }) => ({ orderId: id }));
  if (fresh.length > 0) await prisma.tracking.createMany({ data: fresh, skipDuplicates: true });
  const next = await nextOrders(phonesOf(rows));

  for (const row of rows) {
    const { toldOnTheWay = null, toldArriveAt = null, arriveAt = null, arriveBy = null } = row.tracking ?? {};
    let toldNext = row.tracking?.toldNext ?? null;
    const first = turnOf(row, next) === "next";
    if (toldNext && !first) {
      // Another order goes first after all, or the driver is gone: they hear of it when their turn comes again.
      await prisma.tracking.updateMany({ where: { orderId: row.id, toldNext }, data: { toldNext: null } });
      toldNext = null;
    }
    const moved = arriveAt !== null && (toldArriveAt === null || Math.abs(arriveAt.getTime() - toldArriveAt.getTime()) >= HALF_HOUR);
    let kind: keyof typeof TEXTS;
    let data: Prisma.TrackingUpdateManyMutationInput;
    if (!toldOnTheWay) [kind, data] = ["onTheWay", { toldOnTheWay: now, ...(first && { toldNext: now }) }];
    else if (!toldNext && first) [kind, data] = ["next", { toldNext: now }];
    else if (moved) [kind, data] = ["moved", {}];
    else continue;

    // Only if all of it still holds: the ones before this one took time to tell.
    const claimed = await prisma.tracking.updateMany({ where: { orderId: row.id, toldOnTheWay, toldNext, toldArriveAt, arriveAt, order: FOLLOWED }, data: { ...data, toldArriveAt: arriveAt } });
    if (claimed.count === 0) continue;
    const arrival = arrivalOf(arriveAt, arriveBy, now);
    const text = [TEXTS[kind][row.buyer.language], arrival && !arrival.late && `${arrivalText(arrival, row.buyer.language, now)}.`].filter(Boolean).join(" ");
    try {
      if (push) await push.send({ userId: row.buyer.id, text, data: { type: "order", orderId: row.id } });
      else console.log(`[notice] ${kind} order=${row.id} (no message-api: not sent)`);
    } catch (error) {
      // Most often NO_DEVICES: the buyer doesn't use the app.
      console.log(`[notice] ${kind} order=${row.id} not sent: ${error instanceof Error ? error.message : "error"}`);
    }
  }
}

/** message-api from MESSAGE_API_URL and MESSAGE_API_KEY, or null when either is missing. */
export function readPush(env: Record<string, string | undefined>, fetchImpl: typeof fetch = fetch): PushSender | null {
  const url = env.MESSAGE_API_URL?.trim().replace(/\/+$/, "");
  const key = env.MESSAGE_API_KEY?.trim();
  if (!url || !key) return null;
  return {
    async send({ userId, text, data }) {
      const res = await fetchImpl(`${url}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-Service-Key": key },
        body: JSON.stringify({ purpose: "delivery_notice", channel: "push", to: { userId, app: "buyer" }, title: "StroyBazaar", text, data }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return;
      const answer = (await res.json().catch(() => undefined)) as { code?: string } | undefined;
      // The code only: never the key.
      throw new Error(answer?.code ?? `HTTP_${res.status}`);
    },
  };
}
