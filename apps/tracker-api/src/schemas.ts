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
    by: z.enum(["driver", "supplier", "road"]).openapi({ description: "`road`: worked out from where the truck is and the marked place." }),
    late: z.boolean().openapi({ description: "The time has passed and the goods haven't arrived: don't show it as if it were still to come." }),
  })
  .openapi("Arrival");

const Lat = z.number().min(-90).max(90);
const Lng = z.number().min(-180).max(180);
export const Point = z.object({ lat: Lat, lng: Lng }).openapi("Point");
export const Position = Point.extend({
  at: DateTime.openapi({ description: "When the truck was there." }),
  old: z.boolean().openapi({ description: "More than 5 minutes ago: show it as last seen, not as where it is." }),
}).openapi("Position");

export const Tracking = z
  .object({
    canTrack: z.boolean().openapi({ description: "False for orders the buyer picks up." }),
    on: z.boolean().openapi({ description: "Whether the supplier lets the buyer follow it. When false, only `step` is told." }),
    step: z.enum(["preparing", "on_the_way", "delivered"]),
    pickedUpAt: DateTime.nullable(),
    deliveredAt: DateTime.nullable(),
    turn: z.enum(["next", "other_first"]).nullable().openapi({ description: "On the way: whether the driver delivers this one next or another order first. Null without a driver from the supplier's list." }),
    arrival: z.union([Arrival, z.null()]),
    position: z.union([Position, z.null()]).openapi({ description: "Where the truck is, while this order is the driver's next one and they share it. Null after 30 minutes without news." }),
    place: z.union([Point, z.null()]).openapi({ description: "Where the buyer marked the delivery place." }),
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
    byRoad: z.boolean().openapi({ description: "That time is worked out from where you are; the one you gave counts again when it can't be." }),
    place: z.union([Point, z.null()]).openapi({ description: "Where the buyer marked the delivery place." }),
  })
  .openapi("DriverTracking");
export const NextInput = z.object({ orderId: z.string().min(1).max(100) }).openapi("NextInput");

export const PositionInput = Point.extend({
  accuracy: z.number().min(0).max(1_000_000).openapi({ description: "Metres." }),
  secondsAgo: z.number().min(0).max(1_000_000).openapi({ description: "How long ago the phone was there. Not a time: phones' clocks differ." }),
}).openapi("PositionInput");
export const Sharing = z.object({ share: z.boolean().openapi({ description: "False: nobody waits to see you, stop sending." }) }).openapi("Sharing");
export const RoadTime = z.object({ minutes: z.number().int().nullable().openapi({ description: "Rounded up to 5. Null: no marked place, or the road isn't known." }) }).openapi("RoadTime");
