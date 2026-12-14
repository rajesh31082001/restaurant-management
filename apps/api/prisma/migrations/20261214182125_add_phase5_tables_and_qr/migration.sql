-- CreateEnum
CREATE TYPE "TableStatus" AS ENUM ('AVAILABLE', 'OCCUPIED', 'RESERVED', 'CLEANING', 'OUT_OF_SERVICE');

-- CreateEnum
CREATE TYPE "TableSessionStatus" AS ENUM ('OPEN', 'BILL_REQUESTED', 'CLOSED');

-- CreateTable
CREATE TABLE "restaurant_tables" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "tableNumber" VARCHAR(30) NOT NULL,
    "label" VARCHAR(100),
    "capacity" INTEGER NOT NULL DEFAULT 4,
    "floorArea" VARCHAR(80),
    "status" "TableStatus" NOT NULL DEFAULT 'AVAILABLE',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "restaurant_tables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "table_qr_tokens" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "tableId" UUID NOT NULL,
    "token" VARCHAR(128) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "lastScannedAt" TIMESTAMP(3),
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "table_qr_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "table_sessions" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "tableId" UUID NOT NULL,
    "status" "TableSessionStatus" NOT NULL DEFAULT 'OPEN',
    "guestCount" INTEGER,
    "customerPhone" VARCHAR(20),
    "notes" VARCHAR(500),
    "openedByUserId" UUID,
    "assignedWaiterId" UUID,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "closedByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "table_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "restaurant_tables_restaurantId_branchId_status_isActive_idx" ON "restaurant_tables"("restaurantId", "branchId", "status", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "restaurant_tables_branchId_tableNumber_key" ON "restaurant_tables"("branchId", "tableNumber");

-- CreateIndex
CREATE UNIQUE INDEX "restaurant_tables_id_restaurantId_key" ON "restaurant_tables"("id", "restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "restaurant_tables_id_branchId_restaurantId_key" ON "restaurant_tables"("id", "branchId", "restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "table_qr_tokens_token_key" ON "table_qr_tokens"("token");

-- CreateIndex
CREATE INDEX "table_qr_tokens_restaurantId_branchId_tableId_isActive_idx" ON "table_qr_tokens"("restaurantId", "branchId", "tableId", "isActive");

-- CreateIndex
CREATE INDEX "table_sessions_restaurantId_branchId_status_idx" ON "table_sessions"("restaurantId", "branchId", "status");

-- CreateIndex
CREATE INDEX "table_sessions_tableId_status_idx" ON "table_sessions"("tableId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "table_sessions_id_branchId_restaurantId_key" ON "table_sessions"("id", "branchId", "restaurantId");

-- AddForeignKey
ALTER TABLE "restaurant_tables" ADD CONSTRAINT "restaurant_tables_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "table_qr_tokens" ADD CONSTRAINT "table_qr_tokens_tableId_branchId_restaurantId_fkey" FOREIGN KEY ("tableId", "branchId", "restaurantId") REFERENCES "restaurant_tables"("id", "branchId", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "table_sessions" ADD CONSTRAINT "table_sessions_tableId_branchId_restaurantId_fkey" FOREIGN KEY ("tableId", "branchId", "restaurantId") REFERENCES "restaurant_tables"("id", "branchId", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- Enforce at most one non-closed session per table
CREATE UNIQUE INDEX "table_sessions_one_open_per_table_idx" ON "table_sessions"("tableId") WHERE "status" IN ('OPEN', 'BILL_REQUESTED');
