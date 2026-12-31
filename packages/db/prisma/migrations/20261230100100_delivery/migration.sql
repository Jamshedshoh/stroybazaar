-- CreateEnum
CREATE TYPE "DriverStatus" AS ENUM ('pending', 'approved', 'rejected', 'suspended');

-- CreateEnum
CREATE TYPE "LoadStatus" AS ENUM ('open', 'assigned', 'picked_up', 'delivered', 'cancelled', 'expired');

-- CreateEnum
CREATE TYPE "LoadRequestStatus" AS ENUM ('waiting', 'withdrawn', 'chosen', 'not_chosen');

-- CreateEnum
CREATE TYPE "LoadEventKind" AS ENUM ('posted', 'chosen', 'driver_cancelled', 'supplier_dropped', 'picked_up', 'delivered', 'cancelled', 'expired', 'admin_changed');

-- CreateEnum
CREATE TYPE "RaterKind" AS ENUM ('supplier', 'buyer');

-- CreateTable
CREATE TABLE "VehicleSize" (
    "id" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "maxKg" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehicleSize_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryPrice" (
    "sizeId" TEXT NOT NULL,
    "city" "City" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "DeliveryPrice_pkey" PRIMARY KEY ("sizeId","city")
);

-- CreateTable
CREATE TABLE "Driver" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "DriverStatus" NOT NULL DEFAULT 'pending',
    "name" TEXT NOT NULL,
    "sizeId" TEXT NOT NULL,
    "capacityKg" INTEGER NOT NULL,
    "plate" TEXT NOT NULL,
    "cities" "City"[],
    "licencePhotoId" TEXT NOT NULL,
    "vehiclePhotoId" TEXT NOT NULL,
    "statusReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Driver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverPhoto" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriverPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Load" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "activeOrderId" TEXT,
    "supplierId" TEXT NOT NULL,
    "city" "City" NOT NULL,
    "sizeId" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "weightKg" INTEGER NOT NULL,
    "pickupAddress" TEXT NOT NULL,
    "pickupArea" TEXT NOT NULL,
    "dropoffArea" TEXT NOT NULL,
    "readyAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "status" "LoadStatus" NOT NULL DEFAULT 'open',
    "driverId" TEXT,
    "arriveAt" TIMESTAMP(3),
    "assignedAt" TIMESTAMP(3),
    "pickedUpAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "tellDriver" BOOLEAN NOT NULL DEFAULT false,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Load_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoadRequest" (
    "id" TEXT NOT NULL,
    "loadId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "arriveAt" TIMESTAMP(3) NOT NULL,
    "status" "LoadRequestStatus" NOT NULL DEFAULT 'waiting',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoadRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoadEvent" (
    "id" TEXT NOT NULL,
    "loadId" TEXT NOT NULL,
    "kind" "LoadEventKind" NOT NULL,
    "driverId" TEXT,
    "actorId" TEXT,
    "late" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoadEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverRating" (
    "id" TEXT NOT NULL,
    "loadId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "by" "RaterKind" NOT NULL,
    "stars" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriverRating_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Driver_userId_key" ON "Driver"("userId");

-- CreateIndex
CREATE INDEX "Driver_status_createdAt_idx" ON "Driver"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DriverPhoto_userId_createdAt_idx" ON "DriverPhoto"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Load_activeOrderId_key" ON "Load"("activeOrderId");

-- CreateIndex
CREATE INDEX "Load_orderId_createdAt_idx" ON "Load"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "Load_status_city_readyAt_idx" ON "Load"("status", "city", "readyAt");

-- CreateIndex
CREATE INDEX "Load_supplierId_createdAt_idx" ON "Load"("supplierId", "createdAt");

-- CreateIndex
CREATE INDEX "Load_driverId_status_idx" ON "Load"("driverId", "status");

-- CreateIndex
CREATE INDEX "Load_tellDriver_idx" ON "Load"("tellDriver");

-- CreateIndex
CREATE INDEX "LoadRequest_driverId_status_idx" ON "LoadRequest"("driverId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "LoadRequest_loadId_driverId_key" ON "LoadRequest"("loadId", "driverId");

-- CreateIndex
CREATE INDEX "LoadEvent_loadId_createdAt_idx" ON "LoadEvent"("loadId", "createdAt");

-- CreateIndex
CREATE INDEX "LoadEvent_driverId_kind_idx" ON "LoadEvent"("driverId", "kind");

-- CreateIndex
CREATE INDEX "DriverRating_driverId_createdAt_idx" ON "DriverRating"("driverId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DriverRating_loadId_by_key" ON "DriverRating"("loadId", "by");

-- AddForeignKey
ALTER TABLE "DeliveryPrice" ADD CONSTRAINT "DeliveryPrice_sizeId_fkey" FOREIGN KEY ("sizeId") REFERENCES "VehicleSize"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_sizeId_fkey" FOREIGN KEY ("sizeId") REFERENCES "VehicleSize"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_licencePhotoId_fkey" FOREIGN KEY ("licencePhotoId") REFERENCES "DriverPhoto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_vehiclePhotoId_fkey" FOREIGN KEY ("vehiclePhotoId") REFERENCES "DriverPhoto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverPhoto" ADD CONSTRAINT "DriverPhoto_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Load" ADD CONSTRAINT "Load_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Load" ADD CONSTRAINT "Load_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Load" ADD CONSTRAINT "Load_sizeId_fkey" FOREIGN KEY ("sizeId") REFERENCES "VehicleSize"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Load" ADD CONSTRAINT "Load_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadRequest" ADD CONSTRAINT "LoadRequest_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadRequest" ADD CONSTRAINT "LoadRequest_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadEvent" ADD CONSTRAINT "LoadEvent_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadEvent" ADD CONSTRAINT "LoadEvent_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverRating" ADD CONSTRAINT "DriverRating_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverRating" ADD CONSTRAINT "DriverRating_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;
