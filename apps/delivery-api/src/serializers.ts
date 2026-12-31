import type { Prisma } from "@stroybazaar/db";
import type { z } from "@stroybazaar/server";
import type * as S from "./schemas";

type Out<T extends z.ZodType> = z.input<T>;

export const text = (value: Prisma.JsonValue) => value as Out<typeof S.LocalizedText>;

export const sizeRef = (size: { id: string; name: Prisma.JsonValue; maxKg: number }): Out<typeof S.VehicleSizeRef> => ({
  id: size.id,
  name: text(size.name),
  maxKg: size.maxKg,
});

export const serializeDriver = (driver: Prisma.DriverGetPayload<{ include: { size: true } }>): Out<typeof S.Driver> => ({
  id: driver.id,
  status: driver.status,
  statusReason: driver.statusReason,
  name: driver.name,
  size: sizeRef(driver.size),
  capacityKg: driver.capacityKg,
  plate: driver.plate,
  cities: driver.cities,
  licencePhotoId: driver.licencePhotoId,
  vehiclePhotoId: driver.vehiclePhotoId,
  createdAt: driver.createdAt.toISOString(),
});
