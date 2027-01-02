import { conflict, isTracked, unprocessable, type ApiRouter } from "@stroybazaar/server";
import { inTajikistan } from "@stroybazaar/shared";
import { changeTracking, viewOf } from "../orders";
import { forgetRoad } from "../positions";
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

  const mark = async (orderId: string, buyerId: string, place: { lat: number; lng: number } | null) => {
    const order = { id: orderId, buyerId };
    await changeTracking(
      order,
      (row) => {
        if (!isTracked(row)) throw conflict("NOT_TRACKED", "Tracking is off for this order.");
        return { placeLat: place?.lat ?? null, placeLng: place?.lng ?? null };
      },
      (tx) => forgetRoad(tx, orderId),
    );
    return viewOf(order);
  };
  api.route({
    tags: ["Buyer"],
    access: "authenticated",
    method: "put",
    path: "/buyer/orders/{orderId}/place",
    summary: "Mark the delivery place on the map",
    description: "For the arrival time, and for the driver to find it. The written address still counts. 422 `BAD_PLACE` outside Tajikistan; 409 `NOT_TRACKED`, `ORDER_OVER`.",
    params: S.OrderParams,
    body: S.Point,
    response: { status: 200, description: "Saved.", schema: S.Tracking },
    errors: [404, 409, 422],
    handler: ({ user, params, body }) => {
      if (!inTajikistan(body)) throw unprocessable("BAD_PLACE", "Mark a place in Tajikistan.");
      return mark(params.orderId, user.id, body);
    },
  });
  api.route({
    tags: ["Buyer"],
    access: "authenticated",
    method: "delete",
    path: "/buyer/orders/{orderId}/place",
    summary: "Remove the marked place",
    params: S.OrderParams,
    response: { status: 200, description: "Removed.", schema: S.Tracking },
    errors: [404, 409],
    handler: ({ user, params }) => mark(params.orderId, user.id, null),
  });
}
