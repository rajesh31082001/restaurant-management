import { Module } from '@nestjs/common';
import { DevWhatsAppProvider } from './dev-whatsapp.provider.js';
import { MetaWhatsAppProvider } from './meta-whatsapp.provider.js';

@Module({
  providers: [MetaWhatsAppProvider, DevWhatsAppProvider],
  exports: [MetaWhatsAppProvider, DevWhatsAppProvider],
})
export class WhatsAppIntegrationModule {}
