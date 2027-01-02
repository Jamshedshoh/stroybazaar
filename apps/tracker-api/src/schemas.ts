import { z } from "@stroybazaar/server";

const DateTime = z.string().openapi({ format: "date-time", example: "2027-01-05T10:40:00.000Z" });
const MAX_ORDERS = 100;

export const OrderParams = z.object({ orderId: z.string() });
export const OrdersQuery = z.object({
  orderIds: z
    .string()
    .transform((v) => v.split(",").filter(Boolean))
    .pipe(z.array(z.string()).max(MAX_ORDERS))
    .openapi({ type: "string", description: `Your orders, separated by commas; ${MAX_ORDERS} at most.` }),
});

export const Arrival = z
  .object({
    at: DateTime.openapi({ description: "Rounded up to 5 minutes: show it as \"about\"." }),
    by: z.enum(["driver", "supplier"]),
    late: z.boolean().openapi({ description: "The time has passed and the goods haven't arrived: don't show it as if it were still to come." }),
  })
  .openapi("Arrival");

export const Tracking = z
  .object({
    canTrack: z.boolean().openapi({ description: "False for orders the buyer picks up." }),
    on: z.boolean().openapi({ description: "Whether the supplier lets the buyer follow it. When false, only `step` is told." }),
    step: z.enum(["preparing", "on_the_way", "delivered"]),
    pickedUpAt: DateTime.nullable(),
    deliveredAt: DateTime.nullable(),
    turn: z.enum(["next", "other_first"]).nullable().openapi({ description: "On the way: whether the driver delivers this one next or another order first. Null without a driver from the supplier's list." }),
    arrival: z.union([Arrival, z.null()]),
  })
  .openapi("Tracking");
export const OrderTracking = z.object({ orderId: z.string(), tracking: Tracking }).openapi("OrderTracking");

export const TrackingInput = z.object({ on: z.boolean() }).openapi("TrackingInput");
export const ArrivalInput = z.object({ at: z.iso.datetime().nullable().openapi({ format: "date-time", description: "From now on, within 14 days; null takes the time back." }) }).openapi("ArrivalInput");
export const TrackingSettings = z.object({ every: z.boolean().openapi({ description: "Buyers can follow every delivery, except orders with a choice of their own." }) }).openapi("TrackingSettings");

export const DriverTracking = z
  .object({
    orderId: z.string(),
    on: z.boolean(),
    isNext: z.boolean().openapi({ description: "On the way, and the one you deliver next." }),
    arriveAt: DateTime.nullable().openapi({ description: "The time the buyer sees: rounded up to 5 minutes." }),
  })
  .openapi("DriverTracking");
export const NextInput = z.object({ orderId: z.string().min(1).max(100) }).openapi("NextInput");
