-- The platform takes no commission on sales (owner, 2026-12-27): the ledger goes, with its rows.
-- DropForeignKey
ALTER TABLE "Commission" DROP CONSTRAINT "Commission_orderId_fkey";

-- DropTable
DROP TABLE "Commission";

