-- CreateEnum
CREATE TYPE "VehicleTestStatus" AS ENUM ('pending', 'passed', 'failed');

-- AlterTable
ALTER TABLE "Driver" ADD COLUMN     "backPhotoId" TEXT,
ADD COLUMN     "cargoPhotoId" TEXT,
ADD COLUMN     "certificatePhotoId" TEXT,
ADD COLUMN     "sidePhotoId" TEXT,
ADD COLUMN     "vehicleInPerson" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "vehicleNote" TEXT,
ADD COLUMN     "vehicleStatus" "VehicleTestStatus" NOT NULL DEFAULT 'pending',
ADD COLUMN     "vehicleTestedAt" TIMESTAMP(3),
ADD COLUMN     "vehicleValidUntil" DATE;

-- CreateIndex
CREATE INDEX "Driver_vehicleStatus_createdAt_idx" ON "Driver"("vehicleStatus", "createdAt");

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_backPhotoId_fkey" FOREIGN KEY ("backPhotoId") REFERENCES "DriverPhoto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_sidePhotoId_fkey" FOREIGN KEY ("sidePhotoId") REFERENCES "DriverPhoto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_cargoPhotoId_fkey" FOREIGN KEY ("cargoPhotoId") REFERENCES "DriverPhoto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_certificatePhotoId_fkey" FOREIGN KEY ("certificatePhotoId") REFERENCES "DriverPhoto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

