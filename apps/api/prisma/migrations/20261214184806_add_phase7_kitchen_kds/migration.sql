-- CreateEnum
CREATE TYPE "KitchenTicketStatus" AS ENUM ('PENDING', 'PREPARING', 'READY', 'SERVED', 'CANCELLED');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "rejectedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "order_cancellations" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "previousStatus" "OrderStatus" NOT NULL,
    "cancellationType" "OrderStatus" NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "actorUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_cancellations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kitchen_stations" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kitchen_stations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kitchen_tickets" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "stationId" UUID,
    "ticketNumber" VARCHAR(40) NOT NULL,
    "status" "KitchenTicketStatus" NOT NULL DEFAULT 'PENDING',
    "estimatedPrepMinutes" INTEGER,
    "acceptedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "readyAt" TIMESTAMP(3),
    "servedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kitchen_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kitchen_ticket_items" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "ticketId" UUID NOT NULL,
    "orderItemId" UUID NOT NULL,
    "status" "OrderItemStatus" NOT NULL DEFAULT 'PLACED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kitchen_ticket_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "order_cancellations_orderId_key" ON "order_cancellations"("orderId");

-- CreateIndex
CREATE INDEX "order_cancellations_restaurantId_createdAt_idx" ON "order_cancellations"("restaurantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "order_cancellations_orderId_restaurantId_key" ON "order_cancellations"("orderId", "restaurantId");

-- CreateIndex
CREATE INDEX "kitchen_stations_restaurantId_branchId_isActive_idx" ON "kitchen_stations"("restaurantId", "branchId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "kitchen_stations_branchId_code_key" ON "kitchen_stations"("branchId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "kitchen_stations_id_branchId_restaurantId_key" ON "kitchen_stations"("id", "branchId", "restaurantId");

-- CreateIndex
CREATE INDEX "kitchen_tickets_restaurantId_branchId_status_createdAt_idx" ON "kitchen_tickets"("restaurantId", "branchId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "kitchen_tickets_orderId_idx" ON "kitchen_tickets"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "kitchen_tickets_branchId_ticketNumber_key" ON "kitchen_tickets"("branchId", "ticketNumber");

-- CreateIndex
CREATE UNIQUE INDEX "kitchen_tickets_id_restaurantId_key" ON "kitchen_tickets"("id", "restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "kitchen_tickets_id_branchId_restaurantId_key" ON "kitchen_tickets"("id", "branchId", "restaurantId");

-- CreateIndex
CREATE INDEX "kitchen_ticket_items_restaurantId_ticketId_idx" ON "kitchen_ticket_items"("restaurantId", "ticketId");

-- CreateIndex
CREATE UNIQUE INDEX "kitchen_ticket_items_ticketId_orderItemId_key" ON "kitchen_ticket_items"("ticketId", "orderItemId");

-- AddForeignKey
ALTER TABLE "order_cancellations" ADD CONSTRAINT "order_cancellations_orderId_restaurantId_fkey" FOREIGN KEY ("orderId", "restaurantId") REFERENCES "orders"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_stations" ADD CONSTRAINT "kitchen_stations_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_orderId_branchId_restaurantId_fkey" FOREIGN KEY ("orderId", "branchId", "restaurantId") REFERENCES "orders"("id", "branchId", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_stationId_branchId_restaurantId_fkey" FOREIGN KEY ("stationId", "branchId", "restaurantId") REFERENCES "kitchen_stations"("id", "branchId", "restaurantId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_ticket_items" ADD CONSTRAINT "kitchen_ticket_items_ticketId_restaurantId_fkey" FOREIGN KEY ("ticketId", "restaurantId") REFERENCES "kitchen_tickets"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_ticket_items" ADD CONSTRAINT "kitchen_ticket_items_orderItemId_restaurantId_fkey" FOREIGN KEY ("orderItemId", "restaurantId") REFERENCES "order_items"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;
