export interface SendWhatsAppTemplateInput {
  toPhoneNumber: string;
  templateName: string;
  languageCode: string;
  bodyParameters: string[];
  metaPhoneNumberId?: string | null;
}

export interface SendWhatsAppTemplateResult {
  providerMessageId: string;
  providerMode: 'META_CLOUD_API' | 'DEV_SANDBOX';
}

export interface WhatsAppWebhookStatusUpdate {
  providerMessageId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  errorMessage?: string;
}

export interface WhatsAppWebhookInboundText {
  fromPhone: string;
  textBody: string;
  externalMessageId: string;
}

export interface ParsedWhatsAppWebhook {
  statuses: WhatsAppWebhookStatusUpdate[];
  inboundTexts: WhatsAppWebhookInboundText[];
}

export interface WhatsAppTransport {
  readonly mode: 'META_CLOUD_API' | 'DEV_SANDBOX';

  sendTemplateMessage(
    input: SendWhatsAppTemplateInput,
  ): Promise<SendWhatsAppTemplateResult>;
}
