-- CreateEnum
CREATE TYPE "City" AS ENUM ('dushanbe', 'khujand', 'kulob', 'bokhtar', 'khorog', 'isfara', 'istaravshan', 'panjakent', 'tursunzade');

-- Existing suppliers, quote requests and orders are all in Khujand.
ALTER TABLE "Supplier" ADD COLUMN "cities" "City"[] DEFAULT ARRAY['khujand']::"City"[];

ALTER TABLE "Rfq" ADD COLUMN "city" "City" NOT NULL DEFAULT 'khujand';
ALTER TABLE "Rfq" ALTER COLUMN "city" DROP DEFAULT;

ALTER TABLE "Order" ADD COLUMN "city" "City" NOT NULL DEFAULT 'khujand';
ALTER TABLE "Order" ALTER COLUMN "city" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "Rfq_city_status_idx" ON "Rfq"("city", "status");
