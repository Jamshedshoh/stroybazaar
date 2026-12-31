-- CreateEnum
CREATE TYPE "DeliveryWay" AS ENUM ('supplier', 'buyer_driver', 'pickup');

-- AlterEnum
ALTER TYPE "LoadEventKind" ADD VALUE 'buyer_dropped';

-- AlterTable
ALTER TABLE "Load" ADD COLUMN     "arrangedBy" "RaterKind" NOT NULL DEFAULT 'supplier';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "ownDriver" JSONB,
ADD COLUMN     "pickupAddress" TEXT,
ADD COLUMN     "pickupNote" TEXT,
ADD COLUMN     "pickupReadyAt" TIMESTAMP(3),
ADD COLUMN     "way" "DeliveryWay" NOT NULL DEFAULT 'supplier';

-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN     "ways" "DeliveryWay"[] DEFAULT ARRAY['supplier']::"DeliveryWay"[];

-- CreateTable
CREATE TABLE "SupplierPickup" (
    "supplierId" TEXT NOT NULL,
    "city" "City" NOT NULL,
    "address" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "note" TEXT,

    CONSTRAINT "SupplierPickup_pkey" PRIMARY KEY ("supplierId","city")
);

-- CreateTable
CREATE TABLE "OwnDriver" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "vehicle" TEXT NOT NULL,
    "plate" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnDriver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Handover" (
    "orderId" TEXT NOT NULL,
    "weightKg" INTEGER NOT NULL,
    "pickupAddress" TEXT NOT NULL,
    "pickupArea" TEXT NOT NULL,
    "readyAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Handover_pkey" PRIMARY KEY ("orderId")
);

-- CreateIndex
CREATE INDEX "OwnDriver_supplierId_name_idx" ON "OwnDriver"("supplierId", "name");

-- AddForeignKey
ALTER TABLE "SupplierPickup" ADD CONSTRAINT "SupplierPickup_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnDriver" ADD CONSTRAINT "OwnDriver_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Handover" ADD CONSTRAINT "Handover_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

