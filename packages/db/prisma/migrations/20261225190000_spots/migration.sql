-- Sponsored spots: spots, bookings with their cities, places taken per spot, city and day, and daily view and click counts.
-- CreateEnum
CREATE TYPE "SpotPlacement" AS ENUM ('homeCarousel', 'homeDeals', 'categoryBanner', 'categoryPinned');

-- CreateEnum
CREATE TYPE "BookingUnit" AS ENUM ('day', 'week', 'month');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('booked', 'cancelled');

-- CreateTable
CREATE TABLE "Spot" (
    "id" TEXT NOT NULL,
    "placement" "SpotPlacement" NOT NULL,
    "categoryId" TEXT,
    "places" INTEGER NOT NULL,
    "priceDay" DECIMAL(12,2) NOT NULL,
    "priceWeek" DECIMAL(12,2) NOT NULL,
    "priceMonth" DECIMAL(12,2) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Spot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "spotId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "campaignId" TEXT,
    "productId" TEXT,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "unit" "BookingUnit" NOT NULL,
    "count" INTEGER NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'booked',
    "cancelReason" TEXT,
    "cancelledById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingCity" (
    "bookingId" TEXT NOT NULL,
    "city" "City" NOT NULL,

    CONSTRAINT "BookingCity_pkey" PRIMARY KEY ("bookingId","city")
);

-- CreateTable
CREATE TABLE "SpotPlace" (
    "spotId" TEXT NOT NULL,
    "city" "City" NOT NULL,
    "day" DATE NOT NULL,
    "supplierId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,

    CONSTRAINT "SpotPlace_pkey" PRIMARY KEY ("spotId","city","day","supplierId")
);

-- CreateTable
CREATE TABLE "BookingStat" (
    "bookingId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BookingStat_pkey" PRIMARY KEY ("bookingId","day")
);

-- CreateIndex
CREATE INDEX "Spot_placement_idx" ON "Spot"("placement");

-- CreateIndex
CREATE INDEX "Booking_spotId_startsOn_idx" ON "Booking"("spotId", "startsOn");

-- CreateIndex
CREATE INDEX "Booking_supplierId_createdAt_idx" ON "Booking"("supplierId", "createdAt");

-- CreateIndex
CREATE INDEX "SpotPlace_bookingId_idx" ON "SpotPlace"("bookingId");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_spotId_fkey" FOREIGN KEY ("spotId") REFERENCES "Spot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingCity" ADD CONSTRAINT "BookingCity_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpotPlace" ADD CONSTRAINT "SpotPlace_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingStat" ADD CONSTRAINT "BookingStat_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
