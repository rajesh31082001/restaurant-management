-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('WHATSAPP', 'EMAIL', 'SMS');

-- CreateEnum
CREATE TYPE "NotificationCategory" AS ENUM ('UTILITY', 'MARKETING', 'SERVICE_RECOVERY', 'STAFF_ALERT');

-- CreateEnum
CREATE TYPE "NotificationEventType" AS ENUM ('ORDER_CONFIRMATION', 'ORDER_ACCEPTED', 'ORDER_PREPARING', 'ORDER_READY', 'WAITER_ALERT', 'BILL_NOTIFICATION', 'PAYMENT_CONFIRMATION', 'RECEIPT_DELIVERY', 'FEEDBACK_REQUEST', 'SERVICE_RECOVERY_ALERT', 'PROMOTIONAL_CAMPAIGN');

-- CreateEnum
CREATE TYPE "NotificationTemplateStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SKIPPED_NO_CONSENT', 'SKIPPED_OPTED_OUT');

-- CreateTable
CREATE TABLE "notification_templates" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID,
    "eventType" "NotificationEventType" NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "channel" "NotificationChannel" NOT NULL DEFAULT 'WHATSAPP',
    "metaTemplateName" VARCHAR(120) NOT NULL,
    "languageCode" VARCHAR(15) NOT NULL DEFAULT 'en',
    "bodyText" VARCHAR(1024) NOT NULL,
    "variableOrder" JSONB,
    "approvalStatus" "NotificationTemplateStatus" NOT NULL DEFAULT 'APPROVED',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID,
    "scopeKey" VARCHAR(60) NOT NULL,
    "whatsappEnabled" BOOLEAN NOT NULL DEFAULT true,
    "notifyOrderConfirmation" BOOLEAN NOT NULL DEFAULT true,
    "notifyOrderAccepted" BOOLEAN NOT NULL DEFAULT true,
    "notifyOrderPreparing" BOOLEAN NOT NULL DEFAULT true,
    "notifyOrderReady" BOOLEAN NOT NULL DEFAULT true,
    "notifyWaiterAlert" BOOLEAN NOT NULL DEFAULT true,
    "notifyBill" BOOLEAN NOT NULL DEFAULT true,
    "notifyPaymentReceipt" BOOLEAN NOT NULL DEFAULT true,
    "notifyFeedbackRequest" BOOLEAN NOT NULL DEFAULT true,
    "notifyServiceRecovery" BOOLEAN NOT NULL DEFAULT true,
    "marketingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "staffAlertWhatsappNumber" VARCHAR(20),
    "ownerAlertWhatsappNumber" VARCHAR(20),
    "metaPhoneNumberId" VARCHAR(60),
    "metaWabaId" VARCHAR(60),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_logs" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID,
    "customerId" UUID,
    "idempotencyKey" VARCHAR(180) NOT NULL,
    "eventType" "NotificationEventType" NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "channel" "NotificationChannel" NOT NULL DEFAULT 'WHATSAPP',
    "recipientPhone" VARCHAR(20) NOT NULL,
    "templateName" VARCHAR(120),
    "renderedBody" VARCHAR(1500) NOT NULL,
    "variables" JSONB,
    "status" "NotificationStatus" NOT NULL DEFAULT 'QUEUED',
    "providerMessageId" VARCHAR(150),
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" VARCHAR(500),
    "skipReason" VARCHAR(200),
    "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notification_templates_restaurantId_branchId_eventType_isAc_idx" ON "notification_templates"("restaurantId", "branchId", "eventType", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "notification_templates_restaurantId_eventType_languageCode_key" ON "notification_templates"("restaurantId", "eventType", "languageCode");

-- CreateIndex
CREATE INDEX "notification_preferences_restaurantId_branchId_idx" ON "notification_preferences"("restaurantId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_restaurantId_scopeKey_key" ON "notification_preferences"("restaurantId", "scopeKey");

-- CreateIndex
CREATE INDEX "notification_logs_restaurantId_branchId_status_createdAt_idx" ON "notification_logs"("restaurantId", "branchId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "notification_logs_providerMessageId_idx" ON "notification_logs"("providerMessageId");

-- CreateIndex
CREATE INDEX "notification_logs_customerId_eventType_idx" ON "notification_logs"("customerId", "eventType");

-- CreateIndex
CREATE UNIQUE INDEX "notification_logs_restaurantId_idempotencyKey_key" ON "notification_logs"("restaurantId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "notification_templates" ADD CONSTRAINT "notification_templates_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_templates" ADD CONSTRAINT "notification_templates_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_customerId_restaurantId_fkey" FOREIGN KEY ("customerId", "restaurantId") REFERENCES "customers"("id", "restaurantId") ON DELETE SET NULL ON UPDATE CASCADE;
