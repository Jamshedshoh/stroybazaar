-- CreateEnum
CREATE TYPE "OrderEventKind" AS ENUM ('priced', 'price_accepted', 'price_declined', 'driver_named', 'driver_removed', 'picked_up', 'delivered', 'taken_over', 'way_changed', 'cancelled');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledBy" "RaterKind",
ADD COLUMN     "deliveryAcceptedAt" TIMESTAMP(3),
ADD COLUMN     "deliveryDeclineNote" TEXT,
ADD COLUMN     "deliveryDeclinedAt" TIMESTAMP(3),
ADD COLUMN     "deliveryPrice" DECIMAL(12,2),
ADD COLUMN     "deliveryPricedAt" TIMESTAMP(3),
ADD COLUMN     "driverPickup" JSONB,
ADD COLUMN     "goodsDeliveredAt" TIMESTAMP(3),
ADD COLUMN     "goodsPickedUpAt" TIMESTAMP(3),
ADD COLUMN     "ownDriverId" TEXT;

-- CreateTable
CREATE TABLE "OrderEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "kind" "OrderEventKind" NOT NULL,
    "actorId" TEXT,
    "amount" DECIMAL(12,2),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrderEvent_orderId_createdAt_idx" ON "OrderEvent"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "OwnDriver_phone_idx" ON "OwnDriver"("phone");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_ownDriverId_fkey" FOREIGN KEY ("ownDriverId") REFERENCES "OwnDriver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The load board closes. Loads a driver has are finished as before; the rest below can run again without changing more.
-- data
INSERT INTO "LoadEvent" ("id", "loadId", "kind", "note", "createdAt")
SELECT 'closed_' || "id", "id", 'cancelled', 'load_board_closed', CURRENT_TIMESTAMP AT TIME ZONE 'UTC' FROM "Load" WHERE "status" = 'open';

UPDATE "LoadRequest" SET "status" = 'not_chosen' WHERE "status" = 'waiting' AND "loadId" IN (SELECT "id" FROM "Load" WHERE "status" = 'open');

UPDATE "Load" SET "status" = 'cancelled', "activeOrderId" = NULL, "closedAt" = CURRENT_TIMESTAMP AT TIME ZONE 'UTC' WHERE "status" = 'open';

UPDATE "Order" SET "way" = 'supplier_priced'
WHERE "way" = 'buyer_driver' AND "status" IN ('placed', 'confirmed') AND NOT EXISTS (SELECT 1 FROM "Load" WHERE "activeOrderId" = "Order"."id");

UPDATE "Supplier" SET "ways" = array_remove("ways", 'buyer_driver') WHERE 'supplier' = ANY ("ways");

UPDATE "Supplier" SET "ways" = array_prepend('supplier_priced'::"DeliveryWay", array_remove(array_remove("ways", 'buyer_driver'), 'supplier_priced')) WHERE NOT ('supplier' = ANY ("ways"));

UPDATE "OwnDriver" SET "phone" = CASE
  WHEN "phone" ~ '^\s*\+' THEN '+' || regexp_replace("phone", '\D', '', 'g')
  WHEN regexp_replace("phone", '\D', '', 'g') ~ '^992\d{9}$' THEN '+' || regexp_replace("phone", '\D', '', 'g')
  ELSE '+992' || regexp_replace("phone", '\D', '', 'g')
END
WHERE ("phone" ~ '^\s*\+' AND regexp_replace("phone", '\D', '', 'g') ~ '^\d{11,15}$') OR regexp_replace("phone", '\D', '', 'g') ~ '^(992)?\d{9}$';
