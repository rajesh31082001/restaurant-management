-- CreateEnum
CREATE TYPE "InventoryUnit" AS ENUM ('GRAM', 'KILOGRAM', 'MILLILITER', 'LITER', 'PIECE', 'PACKET');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('OPENING_STOCK', 'PURCHASE_RECEIPT', 'ORDER_DEDUCTION', 'ORDER_REVERSAL', 'MANUAL_ADJUSTMENT', 'WASTAGE');

-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StockShortagePolicy" AS ENUM ('BLOCK_ORDER_ACCEPTANCE', 'ALLOW_NEGATIVE_WITH_ALERT', 'DISABLED');

-- CreateEnum
CREATE TYPE "StockReversalPolicy" AS ENUM ('ALWAYS_REVERSE', 'REVERSE_BEFORE_PREPARING_ONLY', 'NEVER_AUTO_REVERSE');

-- AlterEnum
ALTER TYPE "NotificationEventType" ADD VALUE 'LOW_STOCK_ALERT';

-- AlterTable
ALTER TABLE "menu_item_availability" ADD COLUMN     "autoSoldOutByInventory" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "restaurant_settings" ADD COLUMN     "autoMarkSoldOutOnLowStock" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "cancelStockReversalPolicy" "StockReversalPolicy" NOT NULL DEFAULT 'ALWAYS_REVERSE',
ADD COLUMN     "stockShortagePolicy" "StockShortagePolicy" NOT NULL DEFAULT 'BLOCK_ORDER_ACCEPTANCE';

-- CreateTable
CREATE TABLE "inventory_categories" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(400),
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inventory_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_items" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "categoryId" UUID,
    "name" VARCHAR(150) NOT NULL,
    "sku" VARCHAR(60),
    "unit" "InventoryUnit" NOT NULL,
    "defaultReorderLevel" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branch_inventory_stocks" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "inventoryItemId" UUID NOT NULL,
    "currentQuantity" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "reorderLevel" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "lastUnitCost" DECIMAL(10,2),
    "lowStockAlertActive" BOOLEAN NOT NULL DEFAULT false,
    "lastLowStockAlertAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "branch_inventory_stocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "contactName" VARCHAR(120),
    "phone" VARCHAR(20),
    "email" VARCHAR(255),
    "gstin" VARCHAR(15),
    "address" VARCHAR(400),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "supplierId" UUID,
    "createdByUserId" UUID,
    "receivedByUserId" UUID,
    "idempotencyKey" VARCHAR(120),
    "invoiceNumber" VARCHAR(80),
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" VARCHAR(500),
    "totalCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "orderedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "purchaseOrderId" UUID NOT NULL,
    "inventoryItemId" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit" "InventoryUnit" NOT NULL,
    "unitCost" DECIMAL(10,2) NOT NULL,
    "lineTotal" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipes" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "menuItemId" UUID NOT NULL,
    "variantId" UUID,
    "scopeKey" VARCHAR(60) NOT NULL DEFAULT 'DEFAULT',
    "yieldQuantity" DECIMAL(10,3) NOT NULL DEFAULT 1,
    "notes" VARCHAR(400),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recipes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_items" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "recipeId" UUID NOT NULL,
    "inventoryItemId" UUID NOT NULL,
    "quantityRequired" DECIMAL(12,3) NOT NULL,
    "unit" "InventoryUnit" NOT NULL,

    CONSTRAINT "recipe_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "inventoryItemId" UUID NOT NULL,
    "orderId" UUID,
    "purchaseOrderId" UUID,
    "actorUserId" UUID,
    "movementType" "StockMovementType" NOT NULL,
    "quantityDelta" DECIMAL(12,3) NOT NULL,
    "unit" "InventoryUnit" NOT NULL,
    "balanceBefore" DECIMAL(12,3) NOT NULL,
    "balanceAfter" DECIMAL(12,3) NOT NULL,
    "isNegativeOverride" BOOLEAN NOT NULL DEFAULT false,
    "referenceNumber" VARCHAR(100),
    "reason" VARCHAR(400),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inventory_categories_restaurantId_isActive_displayOrder_idx" ON "inventory_categories"("restaurantId", "isActive", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_categories_restaurantId_name_key" ON "inventory_categories"("restaurantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_categories_id_restaurantId_key" ON "inventory_categories"("id", "restaurantId");

-- CreateIndex
CREATE INDEX "inventory_items_restaurantId_categoryId_isActive_idx" ON "inventory_items"("restaurantId", "categoryId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_restaurantId_name_key" ON "inventory_items"("restaurantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_id_restaurantId_key" ON "inventory_items"("id", "restaurantId");

-- CreateIndex
CREATE INDEX "branch_inventory_stocks_restaurantId_branchId_lowStockAlert_idx" ON "branch_inventory_stocks"("restaurantId", "branchId", "lowStockAlertActive");

-- CreateIndex
CREATE UNIQUE INDEX "branch_inventory_stocks_branchId_inventoryItemId_key" ON "branch_inventory_stocks"("branchId", "inventoryItemId");

-- CreateIndex
CREATE INDEX "suppliers_restaurantId_isActive_idx" ON "suppliers"("restaurantId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_restaurantId_name_key" ON "suppliers"("restaurantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_id_restaurantId_key" ON "suppliers"("id", "restaurantId");

-- CreateIndex
CREATE INDEX "purchase_orders_restaurantId_branchId_status_createdAt_idx" ON "purchase_orders"("restaurantId", "branchId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_branchId_idempotencyKey_key" ON "purchase_orders"("branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_id_branchId_restaurantId_key" ON "purchase_orders"("id", "branchId", "restaurantId");

-- CreateIndex
CREATE INDEX "purchase_order_items_restaurantId_inventoryItemId_idx" ON "purchase_order_items"("restaurantId", "inventoryItemId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_purchaseOrderId_inventoryItemId_key" ON "purchase_order_items"("purchaseOrderId", "inventoryItemId");

-- CreateIndex
CREATE INDEX "recipes_restaurantId_menuItemId_isActive_idx" ON "recipes"("restaurantId", "menuItemId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "recipes_menuItemId_scopeKey_key" ON "recipes"("menuItemId", "scopeKey");

-- CreateIndex
CREATE UNIQUE INDEX "recipes_id_restaurantId_key" ON "recipes"("id", "restaurantId");

-- CreateIndex
CREATE INDEX "recipe_items_restaurantId_inventoryItemId_idx" ON "recipe_items"("restaurantId", "inventoryItemId");

-- CreateIndex
CREATE UNIQUE INDEX "recipe_items_recipeId_inventoryItemId_key" ON "recipe_items"("recipeId", "inventoryItemId");

-- CreateIndex
CREATE INDEX "stock_movements_restaurantId_branchId_inventoryItemId_creat_idx" ON "stock_movements"("restaurantId", "branchId", "inventoryItemId", "createdAt");

-- CreateIndex
CREATE INDEX "stock_movements_restaurantId_orderId_movementType_idx" ON "stock_movements"("restaurantId", "orderId", "movementType");

-- CreateIndex
CREATE INDEX "stock_movements_restaurantId_branchId_createdAt_idx" ON "stock_movements"("restaurantId", "branchId", "createdAt");

-- AddForeignKey
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_categoryId_restaurantId_fkey" FOREIGN KEY ("categoryId", "restaurantId") REFERENCES "inventory_categories"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_inventory_stocks" ADD CONSTRAINT "branch_inventory_stocks_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_inventory_stocks" ADD CONSTRAINT "branch_inventory_stocks_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_inventory_stocks" ADD CONSTRAINT "branch_inventory_stocks_inventoryItemId_restaurantId_fkey" FOREIGN KEY ("inventoryItemId", "restaurantId") REFERENCES "inventory_items"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplierId_restaurantId_fkey" FOREIGN KEY ("supplierId", "restaurantId") REFERENCES "suppliers"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_inventoryItemId_restaurantId_fkey" FOREIGN KEY ("inventoryItemId", "restaurantId") REFERENCES "inventory_items"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_menuItemId_restaurantId_fkey" FOREIGN KEY ("menuItemId", "restaurantId") REFERENCES "menu_items"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "menu_item_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_items" ADD CONSTRAINT "recipe_items_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_items" ADD CONSTRAINT "recipe_items_recipeId_restaurantId_fkey" FOREIGN KEY ("recipeId", "restaurantId") REFERENCES "recipes"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_items" ADD CONSTRAINT "recipe_items_inventoryItemId_restaurantId_fkey" FOREIGN KEY ("inventoryItemId", "restaurantId") REFERENCES "inventory_items"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_inventoryItemId_restaurantId_fkey" FOREIGN KEY ("inventoryItemId", "restaurantId") REFERENCES "inventory_items"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_orderId_branchId_restaurantId_fkey" FOREIGN KEY ("orderId", "branchId", "restaurantId") REFERENCES "orders"("id", "branchId", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_purchaseOrderId_branchId_restaurantId_fkey" FOREIGN KEY ("purchaseOrderId", "branchId", "restaurantId") REFERENCES "purchase_orders"("id", "branchId", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;
