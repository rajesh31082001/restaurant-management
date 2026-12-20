-- CreateEnum
CREATE TYPE "ServiceRecoveryStatus" AS ENUM ('NONE', 'PENDING', 'IN_PROGRESS', 'RESOLVED');

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "googleReviewUrl" VARCHAR(500);

-- AlterTable
ALTER TABLE "restaurant_settings" ADD COLUMN     "feedbackLowRatingThreshold" SMALLINT NOT NULL DEFAULT 3;

-- CreateTable
CREATE TABLE "customer_feedback" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "tableSessionId" UUID,
    "customerId" UUID,
    "idempotencyKey" VARCHAR(120),
    "rating" SMALLINT NOT NULL,
    "foodRating" SMALLINT,
    "serviceRating" SMALLINT,
    "comment" VARCHAR(1000),
    "customerName" VARCHAR(150),
    "customerPhone" VARCHAR(20),
    "tableNumberSnapshot" VARCHAR(30),
    "googleReviewUrlShown" VARCHAR(500),
    "googleReviewInvitedAt" TIMESTAMP(3),
    "googleReviewClickedAt" TIMESTAMP(3),
    "recoveryStatus" "ServiceRecoveryStatus" NOT NULL DEFAULT 'NONE',
    "ownerAlertTriggeredAt" TIMESTAMP(3),
    "assignedToUserId" UUID,
    "recoveryNotes" VARCHAR(1000),
    "resolvedByUserId" UUID,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customer_feedback_restaurantId_branchId_createdAt_idx" ON "customer_feedback"("restaurantId", "branchId", "createdAt");

-- CreateIndex
CREATE INDEX "customer_feedback_restaurantId_branchId_recoveryStatus_idx" ON "customer_feedback"("restaurantId", "branchId", "recoveryStatus");

-- CreateIndex
CREATE INDEX "customer_feedback_restaurantId_rating_idx" ON "customer_feedback"("restaurantId", "rating");

-- CreateIndex
CREATE UNIQUE INDEX "customer_feedback_branchId_idempotencyKey_key" ON "customer_feedback"("branchId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "customer_feedback" ADD CONSTRAINT "customer_feedback_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_feedback" ADD CONSTRAINT "customer_feedback_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_feedback" ADD CONSTRAINT "customer_feedback_tableSessionId_branchId_restaurantId_fkey" FOREIGN KEY ("tableSessionId", "branchId", "restaurantId") REFERENCES "table_sessions"("id", "branchId", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_feedback" ADD CONSTRAINT "customer_feedback_customerId_restaurantId_fkey" FOREIGN KEY ("customerId", "restaurantId") REFERENCES "customers"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;
