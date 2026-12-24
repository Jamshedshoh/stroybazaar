import { prisma, type Prisma } from "@stroybazaar/db";
import { forbidden, notFound, z, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";

/** What every user listing loads: supplier link, newest login, and the counts behind `isBuyer`. */
export const userInclude = {
  memberships: { include: { supplier: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
  logins: { orderBy: { createdAt: "desc" }, take: 1 },
  _count: { select: { orders: true, rfqs: true, logins: { where: { app: "buyer" } } } },
} satisfies Prisma.UserInclude;

type UserWithActivity = Prisma.UserGetPayload<{ include: typeof userInclude }>;

/** Has logged into the buyer app, or bought before login tracking existed. */
const isBuyerWhere: Prisma.UserWhereInput = {
  OR: [{ logins: { some: { app: "buyer" } } }, { orders: { some: {} } }, { rfqs: { some: {} } }],
};

const typeWhere: Record<z.infer<typeof S.UserType>, Prisma.UserWhereInput> = {
  buyer: isBuyerWhere,
  staff: { memberships: { some: {} } },
  moderator: { role: "admin" },
};

export function serializeUser(user: UserWithActivity): z.input<typeof S.AdminUser> {
  const lastLogin = user.logins[0];
  return {
    id: user.id,
    phone: user.phone,
    name: user.name,
    role: user.role,
    language: user.language,
    suppliers: user.memberships.map((m) => m.supplier),
    isBuyer: user._count.logins + user._count.orders + user._count.rfqs > 0,
    phoneVerified: user.phoneVerifiedAt !== null,
    createdAt: user.createdAt.toISOString(),
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    lastLoginApp: lastLogin?.app ?? null,
  };
}

export function registerUserRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/users",
    tags: ["Users"],
    summary: "List users",
    description:
      "Users are multirole: buyer (logged into the buyer app or bought), staff (linked to a supplier) and moderator combine freely.",
    access: ["admin"],
    query: S.Page.extend({
      phone: z.string().trim().min(1).optional().openapi({ description: "Phone number prefix or fragment." }),
      type: S.UserType.optional(),
      supplierId: z.string().min(1).optional().openapi({ description: "Only staff of this supplier." }),
      phoneVerified: z
        .enum(["true", "false"])
        .optional()
        .openapi({ description: "`false`: only accounts whose phone no SMS code has proved; `true`: only verified ones." }),
      sort: S.UserSort.default("registered").openapi({
        description: "`registered`: newest first. `lastLogin`: most recent login first, never-logged-in last.",
      }),
    }),
    response: { status: 200, description: "OK.", schema: S.UserPage },
    handler: async ({ query }) => {
      const where: Prisma.UserWhereInput = {
        AND: [
          query.type ? typeWhere[query.type] : {},
          query.supplierId ? { memberships: { some: { supplierId: query.supplierId } } } : {},
          query.phone ? { phone: { contains: query.phone } } : {},
          query.phoneVerified ? { phoneVerifiedAt: query.phoneVerified === "true" ? { not: null } : null } : {},
        ],
      };
      const orderBy: Prisma.UserOrderByWithRelationInput[] =
        query.sort === "lastLogin"
          ? [{ lastLoginAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }]
          : [{ createdAt: "desc" }];
      const [items, total] = await Promise.all([
        prisma.user.findMany({
          where,
          include: userInclude,
          orderBy,
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
        prisma.user.count({ where }),
      ]);
      return { items: items.map(serializeUser), total, page: query.page, pageSize: query.pageSize };
    },
  });

  api.route({
    method: "get",
    path: "/users/{userId}",
    tags: ["Users"],
    summary: "Get a user with their login history",
    access: ["admin"],
    params: S.UserParams,
    response: { status: 200, description: "OK.", schema: S.AdminUserDetail },
    errors: [404],
    handler: async ({ params }) => {
      const user = await prisma.user.findUnique({ where: { id: params.userId }, include: userInclude });
      if (!user) throw notFound("User");
      const logins = await prisma.login.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      return {
        ...serializeUser(user),
        orderCount: user._count.orders,
        rfqCount: user._count.rfqs,
        logins: logins.map((login) => ({ app: login.app, at: login.createdAt.toISOString() })),
      };
    },
  });

  api.route({
    method: "patch",
    path: "/users/{userId}",
    tags: ["Users"],
    summary: "Change a user's name or make them a moderator",
    description:
      "Users are multirole: anyone can buy, supplier staff links are managed with `/suppliers/{supplierId}/staff`, and this sets whether they are a moderator. Buyers sign up through `POST /auth/signup/request` and `/auth/signup/confirm` on auth-api.",
    access: ["admin"],
    params: S.UserParams,
    body: S.UpdateUserRequest,
    response: { status: 200, description: "Updated.", schema: S.AdminUser },
    errors: [404],
    handler: async ({ user: admin, params, body }) => {
      const user = await prisma.user.findUnique({ where: { id: params.userId } });
      if (!user) throw notFound("User");
      if (user.id === admin.id && body.role && body.role !== "admin") {
        throw forbidden("You cannot remove your own admin role.", "SELF_DEMOTION");
      }

      const updated = await prisma.user.update({
        where: { id: user.id },
        data: { name: body.name, role: body.role },
        include: userInclude,
      });
      return serializeUser(updated);
    },
  });
}
