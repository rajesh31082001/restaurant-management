-- CreateEnum
CREATE TYPE "OrderType" AS ENUM ('DINE_IN', 'DELIVERY');

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "allowDeliveryOrders" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "deliveryMaxDistanceKm" DECIMAL(6,2) NOT NULL DEFAULT 5.00,
ADD COLUMN     "dineInMaxDistanceMeters" INTEGER NOT NULL DEFAULT 150,
ADD COLUMN     "latitude" DECIMAL(9,6),
ADD COLUMN     "longitude" DECIMAL(9,6);

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "customerLatitude" DECIMAL(9,6),
ADD COLUMN     "customerLongitude" DECIMAL(9,6),
ADD COLUMN     "deliveryAddress" VARCHAR(500),
ADD COLUMN     "distanceMeters" INTEGER,
ADD COLUMN     "orderType" "OrderType" NOT NULL DEFAULT 'DINE_IN';
