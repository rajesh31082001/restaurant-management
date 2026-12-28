import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { TablesModule } from '../tables/tables.module.js';
import { CustomerBillingController } from './customer-billing.controller.js';
import { DeliveryBillingController } from './delivery-billing.controller.js';
import { PaymentWebhooksController } from './payment-webhooks.controller.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { CashfreePaymentProvider } from './providers/cashfree.provider.js';
import { DevSandboxPaymentProvider } from './providers/dev-sandbox.provider.js';
import { RazorpayPaymentProvider } from './providers/razorpay.provider.js';
import { UpiDeepLinkProvider } from './providers/upi-deep-link.provider.js';

@Module({
  imports: [BillingModule, TablesModule],
  controllers: [
    PaymentsController,
    PaymentWebhooksController,
    CustomerBillingController,
    DeliveryBillingController,
  ],
  providers: [
    PaymentsService,
    UpiDeepLinkProvider,
    DevSandboxPaymentProvider,
    RazorpayPaymentProvider,
    CashfreePaymentProvider,
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
