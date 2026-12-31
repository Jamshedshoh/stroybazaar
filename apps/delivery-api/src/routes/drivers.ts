import { stroyporter } from "@stroybazaar/delivery-db";
import { forbidden, unprocessable, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import * as S from "../schemas";
import { serializeDriver } from "../serializers";

/** The signed-in person as an approved driver; 403 `NOT_A_DRIVER` for anyone else. */
export async function approvedDriver(user: AuthUser) {
  const driver = await stroyporter.driver.findUnique({ where: { userId: user.id }, include: { size: true } });
  if (driver?.status !== "approved") throw forbidden("Only approved drivers can do this.", "NOT_A_DRIVER");
  return driver;
}

/** What an admin checked: a change to any of these needs a new approval. */
const CHECKED = ["sizeId", "capacityKg", "plate", "licencePhotoId", "vehiclePhotoId"] as const;

export function registerDriverRoutes(api: ApiRouter) {
  const common = { tags: ["Driver"], access: "authenticated" as const, path: "/driver" };

  api.route({
    ...common,
    method: "get",
    summary: "Your driver details, or null before applying",
    response: { status: 200, description: "OK.", schema: S.DriverResult },
    handler: async ({ user }) => {
      const driver = await stroyporter.driver.findUnique({ where: { userId: user.id }, include: { size: true } });
      return { driver: driver && serializeDriver(driver) };
    },
  });

  api.route({
    ...common,
    method: "put",
    summary: "Apply to drive, or change your details",
    description:
      "An admin approves the application. Changing the vehicle, its capacity, the plate or a photo needs approval again; loads already taken go on. 403 `DRIVER_SUSPENDED` for a suspended driver.",
    body: S.DriverInput,
    response: { status: 200, description: "Saved.", schema: S.DriverResult },
    errors: [403],
    handler: async ({ user, body }) => {
      const now = await stroyporter.driver.findUnique({ where: { userId: user.id } });
      if (now?.status === "suspended") throw forbidden("Your driver account is suspended. Write to StroyBazaar.", "DRIVER_SUSPENDED");
      const size = await stroyporter.vehicleSize.findUnique({ where: { id: body.sizeId } });
      if (!size || (!size.active && now?.sizeId !== size.id)) throw unprocessable("UNKNOWN_SIZE", "Choose a vehicle size from the list.");
      if (body.capacityKg > size.maxKg) {
        throw unprocessable("CAPACITY_ABOVE_SIZE", "This vehicle size doesn't take that much weight. Choose a bigger size.", { maxKg: size.maxKg });
      }
      const photoIds = [...new Set([body.licencePhotoId, body.vehiclePhotoId])];
      if ((await stroyporter.driverPhoto.count({ where: { id: { in: photoIds }, userId: user.id } })) !== photoIds.length) {
        throw unprocessable("UNKNOWN_PHOTO", "Add the photos again.");
      }
      const keepsApproval = now?.status === "approved" && CHECKED.every((key) => now[key] === body[key]);
      const data = { ...body, cities: [...new Set(body.cities)], status: keepsApproval ? ("approved" as const) : ("pending" as const), statusReason: null };
      const driver = await stroyporter.driver.upsert({
        where: { userId: user.id },
        create: { ...data, userId: user.id },
        update: data,
        include: { size: true },
      });
      return { driver: serializeDriver(driver) };
    },
  });
}
