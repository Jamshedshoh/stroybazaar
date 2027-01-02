-- AlterTable
ALTER TABLE "Tracking" ADD COLUMN     "placeLat" DOUBLE PRECISION,
ADD COLUMN     "placeLng" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "Position" (
    "orderId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "roadArriveAt" TIMESTAMP(3),
    "roadCheckedAt" TIMESTAMP(3),

    CONSTRAINT "Position_pkey" PRIMARY KEY ("orderId")
);

-- AddForeignKey
ALTER TABLE "Position" ADD CONSTRAINT "Position_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

