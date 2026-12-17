-- CreateEnum
CREATE TYPE "GstType" AS ENUM ('CGST_SGST', 'IGST', 'EXEMPT');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOID', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CARD', 'UPI_INTENT', 'UPI_QR', 'GATEWAY_LINK', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentProviderType" AS ENUM ('RAZORPAY', 'CASHFREE', 'UPI_DEEP_LINK', 'MANUAL_CASH', 'DEV_SANDBOX');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('CREATED', 'PENDING', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'PROCESSED', 'FAILED');

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "gstin" VARCHAR(15),
ADD COLUMN     "upiPayeeName" VARCHAR(120),
ADD COLUMN     "upiVpa" VARCHAR(120);

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "invoiceId" UUID;

-- AlterTable
ALTER TABLE "restaurant_settings" ADD COLUMN     "defaultGstType" "GstType" NOT NULL DEFAULT 'CGST_SGST',
ADD COLUMN     "invoicePrefix" VARCHAR(20) NOT NULL DEFAULT 'INV',
ADD COLUMN     "upiPayeeName" VARCHAR(120),
ADD COLUMN     "upiVpa" VARCHAR(120);

-- CreateTable
CREATE TABLE "tax_rates" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID,
    "name" VARCHAR(120) NOT NULL,
    "ratePercent" DECIMAL(5,2) NOT NULL,
    "gstType" "GstType" NOT NULL DEFAULT 'CGST_SGST',
    "hsnSacCode" VARCHAR(20),
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "tableSessionId" UUID NOT NULL,
    "customerId" UUID,
    "issuedByUserId" UUID,
    "invoiceNumber" VARCHAR(40) NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "sellerLegalName" VARCHAR(200) NOT NULL,
    "sellerTradeName" VARCHAR(150) NOT NULL,
    "sellerGstin" VARCHAR(15),
    "branchName" VARCHAR(150) NOT NULL,
    "branchAddress" VARCHAR(500),
    "branchState" VARCHAR(100),
    "branchPhone" VARCHAR(20),
    "tableNumber" VARCHAR(30),
    "customerName" VARCHAR(150),
    "customerPhone" VARCHAR(20),
    "customerGstin" VARCHAR(15),
    "placeOfSupply" VARCHAR(100),
    "taxRateNameSnapshot" VARCHAR(120),
    "taxRatePercentSnapshot" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "gstType" "GstType" NOT NULL DEFAULT 'CGST_SGST',
    "subtotalAmount" DECIMAL(10,2) NOT NULL,
    "discountAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "taxableAmount" DECIMAL(10,2) NOT NULL,
    "cgstAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "sgstAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "igstAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "tipAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "roundOffAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(10,2) NOT NULL,
    "paidAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "refundedAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "notes" VARCHAR(500),
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_items" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "orderId" UUID,
    "orderItemId" UUID,
    "description" VARCHAR(300) NOT NULL,
    "hsnSacCode" VARCHAR(20),
    "quantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(10,2) NOT NULL,
    "discountAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "taxableAmount" DECIMAL(10,2) NOT NULL,
    "taxRatePercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "cgstAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "sgstAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "igstAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "initiatedByUserId" UUID,
    "idempotencyKey" VARCHAR(120) NOT NULL,
    "provider" "PaymentProviderType" NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'CREATED',
    "amount" DECIMAL(10,2) NOT NULL,
    "tipAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "providerOrderId" VARCHAR(120),
    "providerPaymentId" VARCHAR(120),
    "paymentLinkUrl" VARCHAR(500),
    "upiUri" VARCHAR(500),
    "upiQrDataUrl" TEXT,
    "referenceNumber" VARCHAR(120),
    "failureReason" VARCHAR(300),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_transactions" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "eventType" VARCHAR(60) NOT NULL,
    "status" "PaymentStatus" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "providerTransactionId" VARCHAR(120),
    "rawPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "initiatedByUserId" UUID,
    "idempotencyKey" VARCHAR(120) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "providerRefundId" VARCHAR(120),
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_webhook_events" (
    "id" UUID NOT NULL,
    "provider" "PaymentProviderType" NOT NULL,
    "externalEventId" VARCHAR(150) NOT NULL,
    "signatureVerified" BOOLEAN NOT NULL,
    "status" VARCHAR(40) NOT NULL,
    "errorMessage" VARCHAR(300),
    "payload" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tax_rates_restaurantId_branchId_isActive_isDefault_idx" ON "tax_rates"("restaurantId", "branchId", "isActive", "isDefault");

-- CreateIndex
CREATE INDEX "invoices_restaurantId_branchId_status_issuedAt_idx" ON "invoices"("restaurantId", "branchId", "status", "issuedAt");

-- CreateIndex
CREATE INDEX "invoices_tableSessionId_idx" ON "invoices"("tableSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_branchId_invoiceNumber_key" ON "invoices"("branchId", "invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_id_restaurantId_key" ON "invoices"("id", "restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_id_branchId_restaurantId_key" ON "invoices"("id", "branchId", "restaurantId");

-- CreateIndex
CREATE INDEX "invoice_items_restaurantId_invoiceId_idx" ON "invoice_items"("restaurantId", "invoiceId");

-- CreateIndex
CREATE INDEX "payments_provider_providerOrderId_idx" ON "payments"("provider", "providerOrderId");

-- CreateIndex
CREATE INDEX "payments_restaurantId_branchId_invoiceId_status_idx" ON "payments"("restaurantId", "branchId", "invoiceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payments_branchId_idempotencyKey_key" ON "payments"("branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "payments_id_restaurantId_key" ON "payments"("id", "restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "payments_id_branchId_restaurantId_key" ON "payments"("id", "branchId", "restaurantId");

-- CreateIndex
CREATE INDEX "payment_transactions_restaurantId_paymentId_createdAt_idx" ON "payment_transactions"("restaurantId", "paymentId", "createdAt");

-- CreateIndex
CREATE INDEX "refunds_restaurantId_branchId_invoiceId_idx" ON "refunds"("restaurantId", "branchId", "invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_branchId_idempotencyKey_key" ON "refunds"("branchId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "payment_webhook_events_processedAt_idx" ON "payment_webhook_events"("processedAt");

-- CreateIndex
CREATE UNIQUE INDEX "payment_webhook_events_provider_externalEventId_key" ON "payment_webhook_events"("provider", "externalEventId");

-- CreateIndex
CREATE INDEX "orders_invoiceId_idx" ON "orders"("invoiceId");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_invoiceId_branchId_restaurantId_fkey" FOREIGN KEY ("invoiceId", "branchId", "restaurantId") REFERENCES "invoices"("id", "branchId", "restaurantId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_tableSessionId_branchId_restaurantId_fkey" FOREIGN KEY ("tableSessionId", "branchId", "restaurantId") REFERENCES "table_sessions"("id", "branchId", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_customerId_restaurantId_fkey" FOREIGN KEY ("customerId", "restaurantId") REFERENCES "customers"("id", "restaurantId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_invoiceId_restaurantId_fkey" FOREIGN KEY ("invoiceId", "restaurantId") REFERENCES "invoices"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_invoiceId_branchId_restaurantId_fkey" FOREIGN KEY ("invoiceId", "branchId", "restaurantId") REFERENCES "invoices"("id", "branchId", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_paymentId_restaurantId_fkey" FOREIGN KEY ("paymentId", "restaurantId") REFERENCES "payments"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_invoiceId_branchId_restaurantId_fkey" FOREIGN KEY ("invoiceId", "branchId", "restaurantId") REFERENCES "invoices"("id", "branchId", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_paymentId_branchId_restaurantId_fkey" FOREIGN KEY ("paymentId", "branchId", "restaurantId") REFERENCES "payments"("id", "branchId", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;
