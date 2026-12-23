import { prisma } from "@stroybazaar/db";
import type { ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";
import { serializeUser } from "../serializers";

// Signing in (and getting a token) is auth-api's job; these routes are the signed-in user's profile.

const membershipsInclude = {
  memberships: { select: { supplierId: true }, orderBy: { createdAt: "asc" } },
} as const;

export function registerMeRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/me",
    tags: ["Auth"],
    summary: "Current user profile",
    access: "authenticated",
    response: { status: 200, description: "OK.", schema: S.User },
    handler: ({ user }) => serializeUser(user),
  });

  api.route({
    method: "patch",
    path: "/me",
    tags: ["Auth"],
    summary: "Update the current user's name or language",
    access: "authenticated",
    body: S.UpdateMeRequest,
    response: { status: 200, description: "Updated profile.", schema: S.User },
    handler: async ({ user, body }) => {
      const updated = await prisma.user.update({ where: { id: user.id }, data: body, include: membershipsInclude });
      const { memberships, ...rest } = updated;
      return serializeUser({ ...rest, supplierIds: memberships.map((m) => m.supplierId) });
    },
  });
}
