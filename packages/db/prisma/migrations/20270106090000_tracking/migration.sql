-- CreateEnum
CREATE TYPE "ArrivalBy" AS ENUM ('driver', 'supplier');

-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN     "trackDeliveries" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Tracking" (
    "orderId" TEXT NOT NULL,
    "chosen" BOOLEAN,
    "nextAt" TIMESTAMP(3),
    "arriveAt" TIMESTAMP(3),
    "arriveBy" "ArrivalBy",
    "toldOnTheWay" TIMESTAMP(3),
    "toldNext" TIMESTAMP(3),
    "toldArriveAt" TIMESTAMP(3),

    CONSTRAINT "Tracking_pkey" PRIMARY KEY ("orderId")
);

-- AddForeignKey
ALTER TABLE "Tracking" ADD CONSTRAINT "Tracking_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

