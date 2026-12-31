import { prisma } from "@stroybazaar/db";
import { forbidden, unprocessable, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import { canTakeLoads } from "../loads";
import * as S from "../schemas";
import { serializeDriver } from "../serializers";

/** The signed-in person as a driver who may take loads; 403 `NOT_A_DRIVER` for anyone else. */
export async function readyDriver(user: AuthUser) {
  const driver = await prisma.driver.findUnique({ where: { userId: user.id }, include: { size: true } });
  if (!driver || !canTakeLoads(driver)) throw forbidden("Only approved drivers with a tested vehicle can do this.", "NOT_A_DRIVER");
  return driver;
}

const VEHICLE_PHOTOS = ["vehiclePhotoId", "backPhotoId", "sidePhotoId", "cargoPhotoId", "certificatePhotoId"] as const;
/** What a vehicle test looked at: a change to any of these needs a new test. */
const TESTED = ["sizeId", "capacityKg", "plate", ...VEHICLE_PHOTOS] as const;

export function registerDriverRoutes(api: ApiRouter) {
  const common = { tags: ["Driver"], access: "authenticated" as const, path: "/driver" };

  api.route({
    ...common,
    method: "get",
    summary: "Your driver details, or null before applying",
    response: { status: 200, description: "OK.", schema: S.DriverResult },
    handler: async ({ user }) => {
      const driver = await prisma.driver.findUnique({ where: { userId: user.id }, include: { size: true } });
      return { driver: driver && serializeDriver(driver) };
    },
  });

  api.route({
    ...common,
    method: "put",
    summary: "Apply to drive, or change your details",
    description:
      "An admin checks the driver and tests the vehicle; loads are shown after both. A new licence photo needs a new check, any change to the vehicle a new test; loads already taken go on. 403 `DRIVER_SUSPENDED` for a suspended driver.",
    body: S.DriverInput,
    response: { status: 200, description: "Saved.", schema: S.DriverResult },
    errors: [403],
    handler: async ({ user, body }) => {
      const now = await prisma.driver.findUnique({ where: { userId: user.id } });
      if (now?.status === "suspended") throw forbidden("Your driver account is suspended. Write to StroyBazaar.", "DRIVER_SUSPENDED");
      const size = await prisma.vehicleSize.findUnique({ where: { id: body.sizeId } });
      if (!size || (!size.active && now?.sizeId !== size.id)) throw unprocessable("UNKNOWN_SIZE", "Choose a vehicle size from the list.");
      if (body.capacityKg > size.maxKg) {
        throw unprocessable("CAPACITY_ABOVE_SIZE", "This vehicle size doesn't take that much weight. Choose a bigger size.", { maxKg: size.maxKg });
      }
      const photoIds = [...new Set([body.licencePhotoId, ...VEHICLE_PHOTOS.map((key) => body[key])])];
      if ((await prisma.driverPhoto.count({ where: { id: { in: photoIds }, userId: user.id } })) !== photoIds.length) {
        throw unprocessable("UNKNOWN_PHOTO", "Add the photos again.");
      }
      // What stays as it was isn't written: an admin may be deciding on it at this moment.
      const keepsApproval = now?.status === "approved" && now.licencePhotoId === body.licencePhotoId;
      const keepsTest = now?.vehicleStatus === "passed" && TESTED.every((key) => now[key] === body[key]);
      const data = {
        ...body,
        cities: [...new Set(body.cities)],
        ...(!keepsApproval && { status: "pending" as const, statusReason: null }),
        ...(!keepsTest && { vehicleStatus: "pending" as const, vehicleTestedAt: null, vehicleValidUntil: null }),
        // Called in person: that stands until the vehicle passes, whatever is changed meanwhile.
        ...(!keepsTest && now?.vehicleStatus === "passed" && { vehicleInPerson: false }),
        ...(now?.vehicleStatus === "failed" && { vehicleNote: null }),
      };
      const driver = await prisma.driver.upsert({
        where: { userId: user.id },
        create: { ...data, userId: user.id },
        update: data,
        include: { size: true },
      });
      return { driver: serializeDriver(driver) };
    },
  });
}
