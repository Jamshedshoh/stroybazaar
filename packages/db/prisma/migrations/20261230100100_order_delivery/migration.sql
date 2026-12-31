-- What StroyBazaar's orders need to know about a delivery by a driver. The rest is in the delivery service's own
-- database (packages/delivery-db).

-- CreateEnum
CREATE TYPE "LoadStatus" AS ENUM ('open', 'assigned', 'picked_up', 'delivered', 'cancelled', 'expired');

-- CreateTable
CREATE TABLE "OrderDelivery" (
    "orderId" TEXT NOT NULL,
    "loadId" TEXT NOT NULL,
    "status" "LoadStatus" NOT NULL,
    "loadBehind" BOOLEAN NOT NULL DEFAULT false,
    "endedById" TEXT,
    "endedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderDelivery_pkey" PRIMARY KEY ("orderId")
);

-- CreateIndex
CREATE INDEX "OrderDelivery_loadBehind_idx" ON "OrderDelivery"("loadBehind");

-- AddForeignKey
ALTER TABLE "OrderDelivery" ADD CONSTRAINT "OrderDelivery_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
