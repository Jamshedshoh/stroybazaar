import { prisma, type HelpRequestStatus, type Prisma } from "@stroybazaar/db";
import { notFound, unprocessable, type ApiRouter } from "@stroybazaar/server";
import { maskPhone } from "@stroybazaar/shared";
import { deliverReply, type Senders } from "../delivery";
import * as S from "../schemas";

const GROUPS: Record<string, HelpRequestStatus[] | null> = {
  needs_answer: ["new", "open"],
  waiting: ["waiting"],
  closed: ["closed"],
  all: null,
};

const listInclude = {
  user: { select: { name: true, phone: true } },
  telegramContact: { select: { name: true, username: true, phone: true } },
  assignee: { select: { id: true, name: true } },
} satisfies Prisma.HelpRequestInclude;

const detailInclude = {
  user: { include: { memberships: { include: { supplier: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } } } },
  telegramContact: true,
  assignee: { select: { id: true, name: true } },
  supplier: { select: { id: true, name: true } },
  order: { include: { supplier: { select: { name: true } } } },
  messages: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { authorUser: { select: { name: true } } } },
} satisfies Prisma.HelpRequestInclude;

type Detail = Prisma.HelpRequestGetPayload<{ include: typeof detailInclude }>;
type Message = Detail["messages"][number];

function adminMessage(m: Message) {
  return {
    id: m.id,
    author: m.author,
    authorName: m.authorUser?.name ?? null,
    text: m.text,
    createdAt: m.createdAt.toISOString(),
    deliveryError: m.deliveryError,
  };
}

function detail(r: Detail) {
  return {
    id: r.id,
    number: r.number,
    audience: r.audience,
    topic: r.topic,
    status: r.status,
    source: r.source,
    createdAt: r.createdAt.toISOString(),
    lastMessageAt: r.lastMessageAt.toISOString(),
    assignee: r.assignee,
    account: r.user && {
      id: r.user.id,
      name: r.user.name,
      phone: r.user.phone,
      suppliers: r.user.memberships.map((m) => m.supplier),
    },
    telegram: r.telegramContact && {
      name: r.telegramContact.name,
      username: r.telegramContact.username,
      phone: r.telegramContact.phone,
      blocked: r.telegramContact.blockedAt !== null,
    },
    supplier: r.supplier,
    order: r.order && {
      id: r.order.id,
      status: r.order.status,
      total: Number(r.order.total),
      supplierName: r.order.supplier.name,
      createdAt: r.order.createdAt.toISOString(),
    },
    messages: r.messages.map(adminMessage),
  };
}

async function loadDetail(requestId: string) {
  const request = await prisma.helpRequest.findUnique({ where: { id: requestId }, include: detailInclude });
  if (!request) throw notFound("Request");
  return request;
}

export function registerAdminRoutes(api: ApiRouter, senders: Senders) {
  const admin = { tags: ["Admin"], access: ["admin"] as const };

  api.route({
    ...admin,
    method: "get",
    path: "/admin/requests",
    summary: "The inbox",
    description: "Requests by status group, newest activity first, with counts per status. Phones are masked here.",
    query: S.AdminRequestQuery,
    response: { status: 200, description: "OK.", schema: S.AdminHelpRequestList },
    handler: async ({ query }) => {
      const filter: Prisma.HelpRequestWhereInput = {
        ...(query.audience && { audience: query.audience }),
        ...(query.source && { source: query.source }),
      };
      const statuses = GROUPS[query.group];
      const where = { ...filter, ...(statuses && { status: { in: statuses } }) };
      const [items, total, byStatus] = await Promise.all([
        prisma.helpRequest.findMany({
          where,
          include: listInclude,
          orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
        prisma.helpRequest.count({ where }),
        prisma.helpRequest.groupBy({ by: ["status"], where: filter, _count: { _all: true } }),
      ]);
      const counts = { new: 0, open: 0, waiting: 0, closed: 0 };
      for (const row of byStatus) counts[row.status] = row._count._all;
      return {
        items: items.map((r) => {
          const phone = r.user?.phone ?? r.telegramContact?.phone ?? null;
          return {
            id: r.id,
            number: r.number,
            audience: r.audience,
            topic: r.topic,
            status: r.status,
            source: r.source,
            person: {
              name: r.user?.name ?? r.telegramContact?.name ?? null,
              phone: phone && maskPhone(phone),
              telegram: r.telegramContact && { name: r.telegramContact.name, username: r.telegramContact.username },
            },
            assignee: r.assignee,
            createdAt: r.createdAt.toISOString(),
            lastMessageAt: r.lastMessageAt.toISOString(),
          };
        }),
        total,
        page: query.page,
        pageSize: query.pageSize,
        counts,
      };
    },
  });

  api.route({
    ...admin,
    method: "get",
    path: "/admin/requests/{requestId}",
    summary: "A request",
    description: "The thread, the person (account and Telegram chat), the supplier and the order.",
    params: S.RequestParams,
    response: { status: 200, description: "OK.", schema: S.AdminHelpRequest },
    errors: [404],
    handler: async ({ params }) => detail(await loadDetail(params.requestId)),
  });

  api.route({
    ...admin,
    method: "post",
    path: "/admin/requests/{requestId}/messages",
    summary: "Reply",
    description:
      "Saves the reply and sends it the way the request came in: through the Telegram bot, or as a push to the person's app (the website shows it in the thread). A Telegram reply that couldn't be delivered keeps the reason in `deliveryError`; the request's status becomes `status` (`waiting` by default).",
    params: S.RequestParams,
    body: S.AdminReply,
    response: { status: 201, description: "Saved; see `deliveryError`.", schema: S.AdminHelpMessage },
    errors: [404],
    handler: async ({ user, params, body }) => {
      const request = await prisma.helpRequest.findUnique({
        where: { id: params.requestId },
        include: { telegramContact: true, user: true },
      });
      if (!request) throw notFound("Request");
      const message = await prisma.$transaction(async (tx) => {
        const created = await tx.helpRequestMessage.create({ data: { requestId: request.id, author: "admin", authorId: user.id, text: body.text } });
        await tx.helpRequest.update({ where: { id: request.id }, data: { status: body.status, lastMessageAt: created.createdAt } });
        return created;
      });
      const deliveryError = await deliverReply(request, body.text, senders);
      const saved = deliveryError
        ? await prisma.helpRequestMessage.update({ where: { id: message.id }, data: { deliveryError }, include: { authorUser: { select: { name: true } } } })
        : await prisma.helpRequestMessage.findUniqueOrThrow({ where: { id: message.id }, include: { authorUser: { select: { name: true } } } });
      return adminMessage(saved);
    },
  });

  api.route({
    ...admin,
    method: "patch",
    path: "/admin/requests/{requestId}",
    summary: "Change the status or the assignee",
    description: "`assigneeId` must be an admin (422 `NOT_AN_ADMIN`); null unassigns.",
    params: S.RequestParams,
    body: S.UpdateHelpRequest,
    response: { status: 200, description: "Updated.", schema: S.AdminHelpRequest },
    errors: [404],
    handler: async ({ params, body }) => {
      await loadDetail(params.requestId);
      if (body.assigneeId) {
        const assignee = await prisma.user.findUnique({ where: { id: body.assigneeId }, select: { role: true } });
        if (assignee?.role !== "admin") throw unprocessable("NOT_AN_ADMIN", "Requests can only be assigned to admins.");
      }
      await prisma.helpRequest.update({
        where: { id: params.requestId },
        data: {
          ...(body.status && { status: body.status }),
          ...(body.assigneeId !== undefined && { assigneeId: body.assigneeId }),
        },
      });
      return detail(await loadDetail(params.requestId));
    },
  });

  api.route({
    ...admin,
    method: "get",
    path: "/admin/assignees",
    summary: "The admins a request can be assigned to",
    response: { status: 200, description: "OK.", schema: S.HelpAssignees },
    handler: () =>
      prisma.user.findMany({ where: { role: "admin" }, select: { id: true, name: true, phone: true }, orderBy: [{ name: "asc" }, { createdAt: "asc" }] }),
  });
}
