import { City as CityEnum } from "@stroybazaar/db";
import { z } from "@stroybazaar/server";

export const DateTime = z.string().openapi({ format: "date-time", example: "2026-12-30T09:30:00.000Z" });
export const City = z.enum(CityEnum).openapi("City", { example: "dushanbe" });
export const LocalizedText = z.object({ en: z.string(), ru: z.string(), tj: z.string() }).openapi("LocalizedText");
const Text = (max: number) => z.string().trim().min(1).max(max);
const Id = z.string().min(1).max(100);

export const VehicleSizeRef = z.object({ id: z.string(), name: LocalizedText, maxKg: z.number().int() }).openapi("VehicleSizeRef");

export const DriverStatus = z.enum(["pending", "approved", "rejected", "suspended"]).openapi("DriverStatus");

export const DriverInput = z
  .object({
    name: Text(100),
    sizeId: Id,
    capacityKg: z.number().int().min(1).max(100_000),
    plate: Text(20).openapi({ example: "1234 AB 01" }),
    cities: z.array(City).min(1),
    licencePhotoId: Id.openapi({ description: "From `POST /photos`." }),
    vehiclePhotoId: Id,
  })
  .openapi("DriverInput");

export const Driver = z
  .object({
    id: z.string(),
    status: DriverStatus,
    statusReason: z.string().nullable().openapi({ description: "Why an admin rejected or suspended them." }),
    name: z.string(),
    size: VehicleSizeRef,
    capacityKg: z.number().int(),
    plate: z.string(),
    cities: z.array(City),
    licencePhotoId: z.string(),
    vehiclePhotoId: z.string(),
    createdAt: DateTime,
  })
  .openapi("Driver");

export const DriverResult = z.object({ driver: z.union([Driver, z.null()]).openapi({ description: "Null: not applied yet." }) }).openapi("DriverResult");

export const PhotoRef = z.object({ id: z.string() }).openapi("PhotoRef");
export const PhotoParams = z.object({ photoId: z.string() });
