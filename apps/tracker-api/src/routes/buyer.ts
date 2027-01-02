import type { ApiRouter } from "@stroybazaar/server";
import { viewOf } from "../orders";
import * as S from "../schemas";

export function registerBuyerRoutes(api: ApiRouter) {
  api.route({
    tags: ["Buyer"],
    access: "authenticated",
    method: "get",
    path: "/buyer/orders/{orderId}/tracking",
    summary: "How your delivery is going",
    params: S.OrderParams,
    response: { status: 200, description: "OK.", schema: S.Tracking },
    errors: [404],
    handler: ({ user, params }) => viewOf({ id: params.orderId, buyerId: user.id }),
  });
}
