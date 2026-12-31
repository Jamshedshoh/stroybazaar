import { City as CityEnum, LoadEventKind } from "@stroybazaar/db";
import { z } from "@stroybazaar/server";
import { CANDIDATE_SORTS } from "@stroybazaar/shared";

const CITY_COUNT = Object.keys(CityEnum).length;

export const DateTime = z.string().openapi({ format: "date-time", example: "2026-12-30T09:30:00.000Z" });
export const City = z.enum(CityEnum).openapi("City", { example: "dushanbe" });
export const LocalizedText = z.object({ en: z.string(), ru: z.string(), tj: z.string() }).openapi("LocalizedText");
const Text = (max: number) => z.string().trim().min(1).max(max);
const Id = z.string().min(1).max(100);

export const VehicleSizeRef = z.object({ id: z.string(), name: LocalizedText, maxKg: z.number().int() }).openapi("VehicleSizeRef");

export const DriverStatus = z.enum(["pending", "approved", "rejected", "suspended"]).openapi("DriverStatus");

export const VehicleTestStatus = z.enum(["pending", "passed", "failed", "expired"]).openapi("VehicleTestStatus");
export type VehicleTestStatusValue = z.infer<typeof VehicleTestStatus>;
const Day = z.iso.date().openapi({ example: "2027-06-30" });

export const DriverInput = z
  .object({
    name: Text(100),
    sizeId: Id,
    capacityKg: z.number().int().min(1).max(100_000),
    plate: Text(20).openapi({ example: "1234 AB 01" }),
    cities: z.array(City).min(1),
    licencePhotoId: Id.openapi({ description: "From `POST /photos`." }),
    vehiclePhotoId: Id.openapi({ description: "The front, with the plate." }),
    backPhotoId: Id,
    sidePhotoId: Id,
    cargoPhotoId: Id.openapi({ description: "Where the goods go." }),
    certificatePhotoId: Id.openapi({ description: "The vehicle's official inspection certificate." }),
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
    backPhotoId: z.string().nullable(),
    sidePhotoId: z.string().nullable(),
    cargoPhotoId: z.string().nullable(),
    certificatePhotoId: z.string().nullable(),
    vehicle: z.object({
      status: VehicleTestStatus,
      inPerson: z.boolean().openapi({ description: "An admin wants to see the vehicle in person, or has done so when it is passed." }),
      note: z.string().nullable().openapi({ description: "Why it failed, or where and when to bring it." }),
      testedAt: DateTime.nullable(),
      validUntil: Day.nullable().openapi({ description: "The certificate's last day." }),
    }),
    canTakeLoads: z.boolean().openapi({ description: "Approved, with a vehicle that passed its test: only then the board opens." }),
    createdAt: DateTime,
  })
  .openapi("Driver");

export const DriverResult = z.object({ driver: z.union([Driver, z.null()]).openapi({ description: "Null: not applied yet." }) }).openapi("DriverResult");

export const PhotoRef = z.object({ id: z.string() }).openapi("PhotoRef");
export const PhotoParams = z.object({ photoId: z.string() });

// Vehicle sizes and prices -----------------------------------------------------------------------

const Money = z.number().openapi({ example: 150, description: "TJS" });
const PriceInput = z.object({ city: City, amount: z.number().positive().max(1_000_000).multipleOf(0.01) });

export const VehicleSize = VehicleSizeRef.extend({
  position: z.number().int(),
  active: z.boolean(),
  prices: z.array(z.object({ city: City, amount: Money })),
}).openapi("VehicleSize");

const NameInput = z.object({ en: Text(60), ru: Text(60), tj: Text(60) });
const SizeFields = { name: NameInput, maxKg: z.number().int().min(1).max(100_000), position: z.number().int().min(0).max(1000), active: z.boolean() };
export const VehicleSizeInput = z.object(SizeFields).openapi("VehicleSizeInput");
export const VehicleSizeUpdate = z.object(SizeFields).partial().openapi("VehicleSizeUpdate");
export const PricesInput = z
  .object({ prices: z.array(PriceInput).max(CITY_COUNT) })
  .openapi("DeliveryPricesInput", { description: "Every price of the size; a city left out no longer offers it." });

// Loads ------------------------------------------------------------------------------------------

export const LoadParams = z.object({ loadId: z.string() });
export const OrderParams = z.object({ orderId: z.string() });
export const IdParams = z.object({ id: z.string() });

export const LoadStatus = z.enum(["open", "assigned", "picked_up", "delivered", "cancelled", "expired"]).openapi("LoadStatus", {
  description: "open: on the board; assigned: a driver was chosen; then picked_up and delivered. cancelled and expired end it without a delivery.",
});
const Goods = z.object({ name: LocalizedText, quantity: z.number(), unit: LocalizedText }).openapi("LoadGoods");

/** What a load is, without anything private. */
const LoadBasics = z.object({
  id: z.string(),
  status: LoadStatus,
  city: City,
  goods: z.array(Goods),
  weightKg: z.number().int(),
  size: VehicleSizeRef,
  price: Money,
  arrangedBy: z.enum(["supplier", "buyer"]).openapi("ArrangedBy", { description: "Who posted it: they choose the driver and pay them, the supplier at the pickup, the buyer on delivery." }),
  pickupArea: z.string(),
  dropoffArea: z.string(),
  readyAt: DateTime,
});

export const LoadInput = z
  .object({
    sizeId: Id,
    weightKg: z.number().int().min(1).max(100_000),
    pickupAddress: Text(300),
    pickupArea: Text(100).openapi({ description: "Shown on the board instead of the address." }),
    dropoffArea: Text(100),
    readyAt: z.iso.datetime({ offset: true }).openapi({ example: "2026-12-30T09:30:00.000Z" }),
    note: z.string().trim().max(500).optional().openapi({ description: "For the chosen driver only." }),
    goodsPaymentAgreed: z.boolean().openapi({
      description: "Cash on delivery orders need `true`: the buyer has paid for the goods, or it is agreed how they will. Drivers never collect it.",
    }),
  })
  .openapi("LoadInput");

export const DriverContact = z
  .object({ name: z.string(), phone: z.string(), plate: z.string(), vehicle: LocalizedText })
  .openapi("DriverContact");
const Rating = z.object({ stars: z.number().int(), comment: z.string().nullable() });
export const RatingInput = z.object({ stars: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional() }).openapi("DriverRatingInput");

export const SupplierLoad = LoadBasics.extend({
  orderId: z.string(),
  pickupAddress: z.string(),
  note: z.string().nullable(),
  asked: z.number().int().openapi({ description: "Drivers waiting for your choice." }),
  driver: z.union([DriverContact, z.null()]),
  arriveAt: DateTime.nullable(),
  pickedUpAt: DateTime.nullable(),
  deliveredAt: DateTime.nullable(),
  canRate: z.boolean(),
  yourRating: z.union([Rating, z.null()]),
  createdAt: DateTime,
}).openapi("SupplierLoad");

const HandoverFields = { weightKg: z.number().int().min(1).max(100_000), pickupAddress: Text(300), pickupArea: Text(100) };
export const Handover = z
  .object({ ...HandoverFields, readyAt: DateTime, note: z.string().nullable() })
  .openapi("Handover", { description: "What a buyer who chooses the driver needs from the supplier." });

export const OrderDelivery = z
  .object({
    enabled: z.boolean().openapi({ description: "Whether you can put orders on the load board now." }),
    offers: z.array(z.object({ size: VehicleSizeRef, price: Money })).openapi({ description: "Sizes with a price in the order's city, smallest first." }),
    lastPickup: z.union([z.object({ address: z.string(), area: z.string() }), z.null()]),
    handover: z.union([Handover, z.null()]).openapi({ description: "The details you gave a buyer who chooses the driver." }),
    load: z.union([SupplierLoad, z.null()]).openapi({ description: "The order's newest load." }),
    remindToChoose: z.boolean().openapi({ description: "An hour has passed and nobody was chosen." }),
  })
  .openapi("OrderDelivery");

/** Orders of one deliveries call; more need another call. */
const MAX_ORDERS = 100;
export const DeliveriesQuery = z.object({
  orderIds: z
    .string()
    .transform((v) => v.split(",").filter(Boolean))
    .pipe(z.array(z.string()).max(MAX_ORDERS))
    .openapi({ type: "string", description: `Your orders, separated by commas; ${MAX_ORDERS} at most.` }),
});
export const CandidatesQuery = z.object({ sort: z.enum(CANDIDATE_SORTS).default("soonest") });
const History = {
  rating: z.number().nullable().openapi({ description: "Average stars, one decimal; null for a new driver." }),
  ratingCount: z.number().int(),
  delivered: z.number().int(),
  cancelled: z.number().int().openapi({ description: "Loads they gave back after being chosen." }),
  late: z.number().int().openapi({ description: "Pickups more than 30 minutes after the promised time." }),
};
export const Candidate = z
  .object({ requestId: z.string(), name: z.string(), size: VehicleSizeRef, capacityKg: z.number().int(), ...History, deliveredForYou: z.number().int(), arriveAt: DateTime })
  .openapi("LoadCandidate");
export const OrderDeliveryItem = OrderDelivery.extend({
  orderId: z.string(),
  candidates: z.array(Candidate).openapi({ description: "Drivers asking while the load is open, soonest first." }),
}).openapi("OrderDeliveryItem");
export const ChooseInput = z.object({ requestId: Id }).openapi("ChooseDriver");

export const BoardLoad = LoadBasics.extend({
  asked: z.number().int(),
  fit: z.enum(["ok", "too_small"]).openapi({ description: "Whether your vehicle can take it." }),
  myRequest: z.union([z.object({ arriveAt: DateTime }), z.null()]),
}).openapi("BoardLoad");
export const AskInput = z
  .object({ arriveAt: z.iso.datetime({ offset: true }).openapi({ example: "2026-12-30T10:15:00.000Z", description: "When you can be at the pickup." }) })
  .openapi("AskForLoad");

export const MyLoadItem = LoadBasics.extend({
  mine: z.enum(["waiting", "chosen", "not_chosen", "done"]).openapi({ description: "waiting for the supplier's choice, chosen, not chosen, or a past load of yours." }),
  arriveAt: DateTime,
}).openapi("MyLoadItem");

export const MyLoad = LoadBasics.extend({
  pickupAddress: z.string().nullable().openapi({ description: "Addresses and phones are hidden a day after the load ended." }),
  deliveryAddress: z.string().nullable(),
  note: z.string().nullable(),
  arriveAt: DateTime.nullable(),
  pickedUpAt: DateTime.nullable(),
  deliveredAt: DateTime.nullable(),
  supplier: z.object({ name: z.string(), phones: z.array(z.string()) }),
  buyer: z.object({ name: z.string().nullable(), phone: z.string().nullable() }),
  dontCollect: z.boolean().openapi({ description: "Cash on delivery order: the driver must not collect money for the goods." }),
}).openapi("MyLoad");

export const MyLoadResult = z.object({ status: LoadStatus }).openapi("MyLoadResult");

export const MyRatings = z
  .object({
    average: z.number().nullable(),
    count: z.number().int(),
    ratings: z.array(Rating.extend({ by: z.enum(["supplier", "buyer"]), createdAt: DateTime })),
  })
  .openapi("MyRatings");

export const BuyerDelivery = z
  .object({
    delivery: z.union([
      z.object({
        status: LoadStatus,
        driver: z.union([DriverContact, z.null()]),
        arriveAt: DateTime.nullable().openapi({ description: "When the driver promised to be at the supplier's." }),
        pickedUpAt: DateTime.nullable(),
        deliveredAt: DateTime.nullable(),
        canRate: z.boolean(),
        yourRating: z.union([Rating, z.null()]),
      }),
      z.null(),
    ]),
  })
  .openapi("BuyerDelivery", { description: "Null when no StroyBazaar driver is involved." });

// Who brings the order ---------------------------------------------------------------------------

export const DeliveryWay = z.enum(["supplier", "buyer_driver", "pickup"]).openapi("DeliveryWay");
const placeFields = { city: City, address: Text(300), area: Text(100) };
const PickupPlace = z.object({ ...placeFields, note: z.string().nullable() }).openapi("PickupPlace");
const PickupPlaceInput = z.object({ ...placeFields, note: z.string().trim().max(500).nullish() }).openapi("PickupPlaceInput");
export const DeliverySettings = z
  .object({
    covered: z.boolean().openapi({ description: "You bring orders at your cost. Not covered: buyers pick up, or choose a driver and pay them." }),
    buyerDriver: z.boolean().openapi({ description: "Buyers may choose a StroyBazaar driver, whom they pay." }),
    pickup: z.boolean().openapi({ description: "Buyers may pick orders up." }),
    pickups: z.array(PickupPlace),
    cities: z.array(City).openapi({ description: "The cities you serve." }),
    driversOn: z.boolean().openapi({ description: "Whether admins switched StroyBazaar drivers on for you." }),
    citiesWithoutWay: z.array(City).openapi({ description: "Cities you serve where buyers can't order now: delivery isn't covered and nothing else is set up there." }),
  })
  .openapi("DeliverySettings");
export const DeliverySettingsInput = z
  .object({ covered: z.boolean(), buyerDriver: z.boolean(), pickup: z.boolean(), pickups: z.array(PickupPlaceInput).max(CITY_COUNT) })
  .partial()
  .openapi("DeliverySettingsInput", { description: "What is left out stays as it is; `pickups` replaces them all." });

export const OwnDriverInput = z
  .object({ name: Text(100), phone: z.string().trim().regex(/^\+?[\d\s()-]{7,24}$/, "Enter a phone number."), vehicle: Text(100), plate: Text(20) })
  .openapi("OwnDriverInput");
export const OwnDriver = z.object({ id: z.string(), name: z.string(), phone: z.string(), vehicle: z.string(), plate: z.string() }).openapi("SavedOwnDriver");
export const SendOwnDriver = z.object({ ownDriverId: Id.nullable().openapi({ description: "Null: nobody named." }) }).openapi("SendOwnDriver");
export const HandoverInput = z
  .object({
    ...HandoverFields,
    readyAt: z.iso.datetime({ offset: true }),
    note: z.string().trim().max(500).optional(),
    goodsPaymentAgreed: z.boolean().openapi({ description: "As in `LoadInput`: cash on delivery orders need `true`." }),
  })
  .openapi("HandoverInput");
const Address = z.string().trim().max(500).optional().openapi({ description: "Needed when the order has none yet." });
export const TakeOverInput = z.object({ deliveryAddress: Address }).openapi("TakeOverInput");
export const ChangeWayInput = z.object({ way: DeliveryWay, deliveryAddress: Address }).openapi("ChangeWayInput");

export const ArrangedLoad = LoadBasics.extend({
  asked: z.number().int(),
  driver: z.union([DriverContact, z.null()]),
  arriveAt: DateTime.nullable(),
  pickedUpAt: DateTime.nullable(),
  deliveredAt: DateTime.nullable(),
  canRate: z.boolean(),
  yourRating: z.union([Rating, z.null()]),
  createdAt: DateTime,
}).openapi("ArrangedLoad");
export const Arrangement = z
  .object({
    handover: z.union([Handover, z.null()]).openapi({ description: "Null until the supplier gives the details." }),
    offers: z.array(z.object({ size: VehicleSizeRef, price: Money, fits: z.boolean().openapi({ description: "Whether it can carry the order's weight." }) })),
    load: z.union([ArrangedLoad, z.null()]).openapi({ description: "Your newest load for this order." }),
    candidates: z.array(Candidate).openapi({ description: "Drivers asking, soonest first." }),
    remindToChoose: z.boolean(),
  })
  .openapi("Arrangement");
export const BuyerLoadInput = z.object({ sizeId: Id, dropoffArea: Text(100).openapi({ description: "Shown on the board instead of your address." }) }).openapi("BuyerLoadInput");

// Admin ------------------------------------------------------------------------------------------

export const AdminDriver = Driver.extend({ phone: z.string(), updatedAt: DateTime, ...History }).openapi("AdminDriver");
const Seen = DateTime.optional().openapi({ description: "The driver's `updatedAt` you decided on: 409 `DRIVER_CHANGED` when the details have changed since." });
export const VehicleTestInput = z
  .object({
    result: z.enum(["passed", "failed", "in_person"]),
    validUntil: Day.optional().openapi({ description: "Needed to pass: the certificate's last day." }),
    note: z.string().trim().max(500).optional().openapi({ description: "Needed for the other two: why it failed, or where and when to bring the vehicle." }),
    seen: Seen,
  })
  .openapi("VehicleTestInput");
export const DriverStatusInput = z
  .object({ status: z.enum(["approved", "rejected", "suspended"]), reason: z.string().trim().max(500).optional(), seen: Seen })
  .openapi("DriverStatusInput");
export const AdminDriversQuery = z.object({ status: DriverStatus.optional(), vehicle: VehicleTestStatus.optional() });
export const AdminLoadsQuery = z.object({ status: LoadStatus.optional(), city: City.optional(), driverId: z.string().optional() });
export const AdminLoad = LoadBasics.extend({
  orderId: z.string(),
  supplierName: z.string(),
  driver: z.union([DriverContact.extend({ id: z.string() }), z.null()]),
  createdAt: DateTime,
}).openapi("AdminLoad");
export const AdminLoadDetail = AdminLoad.extend({
  pickupAddress: z.string(),
  deliveryAddress: z.string(),
  note: z.string().nullable(),
  arriveAt: DateTime.nullable(),
  events: z.array(
    z.object({ kind: z.enum(LoadEventKind), driverName: z.string().nullable(), actorName: z.string().nullable(), late: z.boolean(), note: z.string().nullable(), at: DateTime }),
  ),
}).openapi("AdminLoadDetail");
export const CorrectInput = z.object({ status: z.enum(["delivered", "cancelled"]), reason: Text(500) }).openapi("CorrectLoad");
