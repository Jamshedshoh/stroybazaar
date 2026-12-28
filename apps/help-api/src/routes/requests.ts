import { prisma, type Prisma } from "@stroybazaar/db";
import { notFound, SupplierHeader, supplierIdOf, unprocessable, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import { addPersonMessage, openRequest } from "../requests";
import * as S from "../schemas";

/** Whose requests a route works on: a buyer's own, or the requests of the supplier a staff member acts for. */
type Scope = {
  audience: "buyer" | "supplier";
  userId: string;
  supplierId: string | null;
  where: Prisma.HelpRequestWhereInput;
  ownsOrder: (order: { buyerId: string; supplierId: string }) => boolean;
};

const buyerScope = (user: AuthUser): Scope => ({
  audience: "buyer",
  userId: user.id,
  supplierId: null,
  where: { audience: "buyer", userId: user.id },
  ownsOrder: (order) => order.buyerId === user.id,
});

const supplierScope = (user: AuthUser, headers: { "x-supplier-id"?: string }): Scope => {
  const supplierId = supplierIdOf(user, headers);
  return {
    audience: "supplier",
    userId: user.id,
    supplierId,
    where: { audience: "supplier", supplierId },
    ownsOrder: (order) => order.supplierId === supplierId,
  };
};

const include = {
  order: { select: { id: true, total: true, createdAt: true } },
  // The newest reply, to tell whether it was read.
  messages: { where: { author: "admin" }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
} satisfies Prisma.HelpRequestInclude;

type Loaded = Prisma.HelpRequestGetPayload<{ include: typeof include }>;

function mine(r: Loaded) {
  const reply = r.messages[0]?.createdAt;
  return {
    id: r.id,
    number: r.number,
    topic: r.topic,
    status: r.status,
    source: r.source,
    order: r.order && { id: r.order.id, total: Number(r.order.total), createdAt: r.order.createdAt.toISOString() },
    createdAt: r.createdAt.toISOString(),
    lastMessageAt: r.lastMessageAt.toISOString(),
    unread: !!reply && (!r.personSeenAt || reply > r.personSeenAt),
  };
}

async function find(scope: Scope, requestId: string) {
  const request = await prisma.helpRequest.findFirst({ where: { ...scope.where, id: requestId } });
  if (!request) throw notFound("Request");
  return request;
}

async function create(scope: Scope, body: { topic: S.Topic; text: string; orderId?: string; source: "website" | "app" }) {
  if (body.orderId) {
    const order = await prisma.order.findUnique({ where: { id: body.orderId }, select: { buyerId: true, supplierId: true } });
    if (!order || !scope.ownsOrder(order)) throw unprocessable("ORDER_NOT_YOURS", "That order isn't one of yours.");
  }
  const request = await openRequest({
    audience: scope.audience,
    topic: body.topic,
    source: body.source,
    text: body.text,
    userId: scope.userId,
    supplierId: scope.supplierId,
    orderId: body.orderId,
  });
  return mine(await prisma.helpRequest.findUniqueOrThrow({ where: { id: request.id }, include }));
}

async function list(scope: Scope) {
  const requests = await prisma.helpRequest.findMany({ where: scope.where, orderBy: { lastMessageAt: "desc" }, include });
  return requests.map(mine);
}

async function thread(scope: Scope, requestId: string) {
  await find(scope, requestId);
  const request = await prisma.helpRequest.update({ where: { id: requestId }, data: { personSeenAt: new Date() }, include });
  const messages = await prisma.helpRequestMessage.findMany({ where: { requestId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  return {
    ...mine(request),
    messages: messages.map((m) => ({ id: m.id, author: m.author, text: m.text, createdAt: m.createdAt.toISOString() })),
  };
}

async function write(scope: Scope, requestId: string, text: string) {
  const request = await find(scope, requestId);
  const message = await addPersonMessage(request, text, scope.userId);
  return { id: message.id, author: message.author, text: message.text, createdAt: message.createdAt.toISOString() };
}

export function registerRequestRoutes(api: ApiRouter) {
  const buyer = { tags: ["Requests"], access: "authenticated" as const };

  api.route({
    ...buyer,
    method: "post",
    path: "/requests",
    summary: "Write to StroyBazaar",
    description:
      "Opens a request from the buyer website or app. StroyBazaar answers in its thread, with a push to the buyer app. At most 10 new requests a day (429 `TOO_MANY_REQUESTS`); an order must be the buyer's own (422 `ORDER_NOT_YOURS`).",
    body: S.CreateHelpRequest,
    response: { status: 201, description: "Opened.", schema: S.MyHelpRequest },
    errors: [429],
    handler: ({ user, body }) => create(buyerScope(user), body),
  });

  api.route({
    ...buyer,
    method: "get",
    path: "/requests",
    summary: "My requests",
    description: "The buyer's requests, newest activity first. Telegram ones are included once the chat is linked to the account.",
    response: { status: 200, description: "OK.", schema: S.MyHelpRequests },
    handler: ({ user }) => list(buyerScope(user)),
  });

  api.route({
    ...buyer,
    method: "get",
    path: "/requests/{requestId}",
    summary: "A request and its messages",
    description: "Marks StroyBazaar's replies read.",
    params: S.RequestParams,
    response: { status: 200, description: "OK.", schema: S.MyHelpRequestThread },
    errors: [404],
    handler: ({ user, params }) => thread(buyerScope(user), params.requestId),
  });

  api.route({
    ...buyer,
    method: "post",
    path: "/requests/{requestId}/messages",
    summary: "Write again in a request",
    description: "A waiting or closed request opens again.",
    params: S.RequestParams,
    body: S.AddHelpMessage,
    response: { status: 201, description: "Added.", schema: S.PersonHelpMessage },
    errors: [404],
    handler: ({ user, params, body }) => write(buyerScope(user), params.requestId, body.text),
  });

  const supplier = { tags: ["Supplier requests"], access: "authenticated" as const, headers: SupplierHeader };

  api.route({
    ...supplier,
    method: "post",
    path: "/supplier/requests",
    summary: "Write to StroyBazaar as a supplier",
    description:
      "Opens a request from the supplier website or app, for the supplier the staff member acts for. Every staff member of that supplier sees it; the push goes to the one who wrote. At most 10 new requests a day per account; an order must be the supplier's (422 `ORDER_NOT_YOURS`).",
    body: S.CreateHelpRequest,
    response: { status: 201, description: "Opened.", schema: S.MyHelpRequest },
    errors: [409, 429],
    handler: ({ user, headers, body }) => create(supplierScope(user, headers), body),
  });

  api.route({
    ...supplier,
    method: "get",
    path: "/supplier/requests",
    summary: "The supplier's requests",
    description: "Newest activity first.",
    response: { status: 200, description: "OK.", schema: S.MyHelpRequests },
    errors: [409],
    handler: ({ user, headers }) => list(supplierScope(user, headers)),
  });

  api.route({
    ...supplier,
    method: "get",
    path: "/supplier/requests/{requestId}",
    summary: "A supplier request and its messages",
    description: "Marks StroyBazaar's replies read for every staff member of the supplier.",
    params: S.RequestParams,
    response: { status: 200, description: "OK.", schema: S.MyHelpRequestThread },
    errors: [404, 409],
    handler: ({ user, headers, params }) => thread(supplierScope(user, headers), params.requestId),
  });

  api.route({
    ...supplier,
    method: "post",
    path: "/supplier/requests/{requestId}/messages",
    summary: "Write again in a supplier request",
    description: "A waiting or closed request opens again.",
    params: S.RequestParams,
    body: S.AddHelpMessage,
    response: { status: 201, description: "Added.", schema: S.PersonHelpMessage },
    errors: [404, 409],
    handler: ({ user, headers, params, body }) => write(supplierScope(user, headers), params.requestId, body.text),
  });
}
