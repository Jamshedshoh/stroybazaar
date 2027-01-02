import { City as CityEnum, LoadEventKind } from "@stroybazaar/db";
import { z } from "@stroybazaar/server";

const CITY_COUNT = Object.keys(CityEnum).length;

export const DateTime = z.string().openapi({ format: "date-time", example: "2026-12-30T09:30:00.000Z" });
export const City = z.enum(CityEnum).openapi("City", { example: "dushanbe" });
export const LocalizedText = z.object({ en: z.string(), ru: z.string(), tj: z.string() }).openapi("LocalizedText");
const Text = (max: number) => z.string().trim().min(1).max(max);
const Id = z.string().min(1).max(100);

export const VehicleSizeRef = z.object({ id: z.string(), name: LocalizedText, maxKg: z.number().int() }).openapi("VehicleSizeRef");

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
  description: "assigned: a driver was chosen; then picked_up and delivered. cancelled and expired end it without a delivery. open: from before, no load is any more.",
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

export const DriverContact = z
  .object({ name: z.string(), phone: z.string(), plate: z.string(), vehicle: LocalizedText })
  .openapi("DriverContact");
const Progress = {
  driver: z.union([DriverContact, z.null()]),
  arriveAt: DateTime.nullable().openapi({ description: "When the driver promised to be at the supplier's." }),
  pickedUpAt: DateTime.nullable(),
  deliveredAt: DateTime.nullable(),
  canDrop: z.boolean().openapi({ description: "You chose this driver and can still do without them." }),
};
export const SupplierLoad = LoadBasics.extend({ orderId: z.string(), ...Progress }).openapi("SupplierLoad");

/** Orders of one deliveries call; more need another call. */
const MAX_ORDERS = 100;
export const DeliveriesQuery = z.object({
  orderIds: z
    .string()
    .transform((v) => v.split(",").filter(Boolean))
    .pipe(z.array(z.string()).max(MAX_ORDERS))
    .openapi({ type: "string", description: `Your orders, separated by commas; ${MAX_ORDERS} at most.` }),
});

export const MyLoadItem = LoadBasics.extend({ done: z.boolean() }).openapi("MyLoadItem");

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

export const BuyerDelivery = z
  .object({
    delivery: z.union([z.object({ id: z.string(), status: LoadStatus, youPay: Money.nullable().openapi({ description: "What you pay this driver on delivery, when you chose them." }), ...Progress }), z.null()]),
  })
  .openapi("BuyerDelivery", { description: "Null when no driver from the old load board is involved." });

// Who brings the order ---------------------------------------------------------------------------

export const DeliveryWay = z.enum(["supplier", "supplier_priced", "pickup"]).openapi("DeliveryWay");
const placeFields = { city: City, address: Text(300) };
const PickupPlace = z.object({ ...placeFields, note: z.string().nullable() }).openapi("PickupPlace");
const PickupPlaceInput = z.object({ ...placeFields, note: z.string().trim().max(500).nullish() }).openapi("PickupPlaceInput");
export const DeliverySettings = z
  .object({
    covered: z.boolean().openapi({ description: "You bring orders at your cost. Not covered: you give each order a delivery price, and the buyer accepts it first." }),
    pickups: z.array(PickupPlace).openapi({ description: "Buyers can pick orders up in these cities." }),
    cities: z.array(City).openapi({ description: "The cities you serve." }),
    citiesWithoutPickup: z.array(City).openapi({ description: "Cities you serve where buyers can't pick up: there is no address." }),
    ranges: z.array(z.object({ city: City, min: Money, max: Money })).openapi({ description: "What delivery usually costs in a city. Only a guide." }),
    pickup: z.boolean().openapi({ deprecated: true, description: "For older phone apps." }),
    buyerDriver: z.boolean().openapi({ deprecated: true, description: "For older phone apps." }),
    driversOn: z.boolean().openapi({ deprecated: true, description: "For older phone apps." }),
    citiesWithoutWay: z.array(City).openapi({ deprecated: true, description: "For older phone apps." }),
  })
  .openapi("DeliverySettings");
export const DeliverySettingsInput = z
  .object({ covered: z.boolean(), pickups: z.array(PickupPlaceInput).max(CITY_COUNT) })
  .partial()
  .openapi("DeliverySettingsInput", { description: "What is left out stays as it is; `pickups` replaces them all." });

const Price = z.number().min(0).max(100_000).multipleOf(0.01).openapi({ example: 250, description: "TJS" });
export const PriceBody = z.object({ price: Price }).openapi("DeliveryPrice");
export const AcceptPrice = z.object({ price: Price.openapi({ description: "The price the buyer was shown." }) }).openapi("AcceptDeliveryPrice");
export const DeclinePrice = z.object({ price: Price, note: z.string().trim().max(500).optional() }).openapi("DeclineDeliveryPrice");
export const CancelAsSupplier = z.object({ reason: Text(500).openapi({ description: "The buyer sees it." }) }).openapi("CancelAsSupplier");
export const CancelAsBuyer = z.object({ reason: z.string().trim().max(500).optional() }).openapi("CancelAsBuyer");

const driverFields = { name: Text(100), phone: z.string().trim().max(25).openapi({ example: "+992901112233", description: "The driver signs in with it." }), vehicle: Text(100), plate: Text(20) };
export const OwnDriverInput = z.object(driverFields).openapi("OwnDriverInput");
export const NewOwnDriver = z
  .object({ ...driverFields, checked: z.literal(true).openapi({ description: "You have checked the driver's licence and vehicle, and answer for them." }) })
  .openapi("NewOwnDriver");
export const OwnDriver = z
  .object({ id: z.string(), name: z.string(), phone: z.string(), vehicle: z.string(), plate: z.string(), phoneOk: z.boolean().openapi({ description: "False: correct the number, nobody can sign in with it." }) })
  .openapi("SavedOwnDriver");
export const DriverPickup = z.object({ address: Text(300), note: z.string().trim().max(500).nullish() }).openapi("DriverPickup");
export const SendOwnDriver = z
  .object({ ownDriverId: Id.nullable().openapi({ description: "Null: nobody named." }), pickup: DriverPickup.optional().openapi({ description: "Left out: your pickup address in the order's city." }) })
  .openapi("SendOwnDriver");
const Address = z.string().trim().max(500).optional().openapi({ description: "Needed when the order has none yet." });
export const TakeOverInput = z.object({ deliveryAddress: Address }).openapi("TakeOverInput");
export const ChangeWayInput = z.object({ way: DeliveryWay, deliveryAddress: Address }).openapi("ChangeWayInput");

// Suppliers' drivers -----------------------------------------------------------------------------

export const DriverMe = z
  .object({
    phone: z.string(),
    proved: z.boolean().openapi({ description: "Whether an SMS code has proved this number. Orders are shown only then." }),
    suppliers: z.array(z.object({ id: z.string(), name: z.string() })).openapi({ description: "Who has this number in their list of drivers; empty until it is proved." }),
    oldLoads: z.boolean().openapi({ description: "They still have a load from the old load board." }),
  })
  .openapi("DriverMe");
const DriverOrderFields = {
  id: z.string(),
  status: z.enum(["confirmed", "out_for_delivery", "delivered", "confirmed_receipt", "placed", "cancelled"]),
  next: z.enum(["picked-up", "delivered"]).nullable(),
  supplier: z.object({ name: z.string(), phones: z.array(z.string()) }),
  city: City,
  deliveryAddress: z.string().nullable().openapi({ description: "Addresses and phones are hidden a day after the delivery." }),
};
export const DriverOrderItem = z.object(DriverOrderFields).openapi("DriverOrderItem");
export const DriverOrder = z
  .object({
    ...DriverOrderFields,
    goods: z.array(Goods),
    pickup: z.union([z.object({ address: z.string(), note: z.string().nullable() }), z.null()]),
    buyer: z.object({ name: z.string().nullable(), phone: z.string().nullable() }),
    collect: Money.nullable().openapi({ description: "Cash to take from the buyer for the supplier; null: nothing." }),
  })
  .openapi("DriverOrder");

// Admin ------------------------------------------------------------------------------------------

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
