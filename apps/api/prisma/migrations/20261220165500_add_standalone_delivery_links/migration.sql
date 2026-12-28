-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "deliveryToken" VARCHAR(64);

-- Backfill unique delivery tokens for existing branches
UPDATE "branches"
SET "deliveryToken" = 'dlv_' || replace(gen_random_uuid()::text, '-', '')
WHERE "deliveryToken" IS NULL;

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "orderId" UUID,
ALTER COLUMN "tableSessionId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "trackingToken" VARCHAR(64),
ALTER COLUMN "tableId" DROP NOT NULL,
ALTER COLUMN "tableSessionId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "branches_deliveryToken_key" ON "branches"("deliveryToken");

-- CreateIndex
CREATE INDEX "invoices_orderId_idx" ON "invoices"("orderId");

-- CreateIndex
CREATE INDEX "orders_branchId_trackingToken_idx" ON "orders"("branchId", "trackingToken");
