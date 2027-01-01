-- On their own: Postgres can't use a new enum value in the transaction that adds it.
ALTER TYPE "OrderStatus" ADD VALUE 'cancelled';
ALTER TYPE "DeliveryWay" ADD VALUE 'supplier_priced';
