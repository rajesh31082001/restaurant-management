import { Global, Module } from '@nestjs/common';
import { WhatsAppIntegrationModule } from '../integrations/whatsapp/whatsapp.module.js';
import { TablesModule } from '../tables/tables.module.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsQueueService } from './notifications.queue.js';
import { NotificationsService } from './notifications.service.js';
import { WhatsAppWebhooksController } from './whatsapp-webhooks.controller.js';

@Global()
@Module({
  imports: [WhatsAppIntegrationModule, TablesModule],
  controllers: [NotificationsController, WhatsAppWebhooksController],
  providers: [NotificationsQueueService, NotificationsService],
  exports: [NotificationsService, WhatsAppIntegrationModule],
})
export class NotificationsModule {}
