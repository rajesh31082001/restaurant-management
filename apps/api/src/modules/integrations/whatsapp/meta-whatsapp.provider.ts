import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  ParsedWhatsAppWebhook,
  SendWhatsAppTemplateInput,
  SendWhatsAppTemplateResult,
  WhatsAppTransport,
} from './whatsapp-transport.interface.js';

@Injectable()
export class MetaWhatsAppProvider implements WhatsAppTransport {
  readonly mode = 'META_CLOUD_API' as const;

  constructor(private readonly config: ConfigService) {}

  async sendTemplateMessage(
    input: SendWhatsAppTemplateInput,
  ): Promise<SendWhatsAppTemplateResult> {
    const accessToken = this.config.get<string>('WHATSAPP_ACCESS_TOKEN')?.trim();
    const phoneNumberId =
      input.metaPhoneNumberId?.trim() ||
      this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID')?.trim();
    const version =
      this.config.get<string>('WHATSAPP_GRAPH_API_VERSION')?.trim() || 'v21.0';

    if (!accessToken || !phoneNumberId) {
      throw new ServiceUnavailableException(
        'Meta WhatsApp Business Cloud API credentials (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID) are not configured',
      );
    }

    const to = input.toPhoneNumber.replace(/^\+/, '').replace(/\s+/g, '');
    const components =
      input.bodyParameters.length > 0
        ? [
            {
              type: 'body',
              parameters: input.bodyParameters.map((text) => ({
                type: 'text',
                text,
              })),
            },
          ]
        : [];

    const response = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          type: 'template',
          template: {
            name: input.templateName,
            language: { code: input.languageCode || 'en' },
            ...(components.length > 0 ? { components } : {}),
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new BadGatewayException(
        `Meta WhatsApp API failed (${response.status}): ${errorText}`,
      );
    }

    const payload = (await response.json()) as {
      messages?: Array<{ id?: string }>;
    };
    const messageId = payload.messages?.[0]?.id;
    if (!messageId) {
      throw new BadGatewayException(
        'Meta WhatsApp API response missing message ID',
      );
    }

    return {
      providerMessageId: messageId,
      providerMode: this.mode,
    };
  }

  verifyWebhookSignature(
    rawBody: Buffer,
    signatureHeader: string | undefined,
  ): void {
    const appSecret = this.config.get<string>('WHATSAPP_APP_SECRET')?.trim();
    const effectiveSecret =
      appSecret ||
      (this.config.get<string>('NODE_ENV') === 'test'
        ? 'test_only_whatsapp_app_secret_32'
        : '');

    if (!effectiveSecret) {
      throw new ServiceUnavailableException(
        'WHATSAPP_APP_SECRET is not configured for webhook verification',
      );
    }

    if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
      throw new UnauthorizedException(
        'Missing or malformed x-hub-signature-256 header',
      );
    }

    const presentedHex = signatureHeader.slice(7).trim().toLowerCase();
    const expectedHex = createHmac('sha256', effectiveSecret)
      .update(rawBody)
      .digest('hex');

    const a = Buffer.from(presentedHex, 'utf8');
    const b = Buffer.from(expectedHex, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid Meta WhatsApp webhook signature');
    }
  }

  parseWebhookPayload(rawPayload: unknown): ParsedWhatsAppWebhook {
    const statuses: ParsedWhatsAppWebhook['statuses'] = [];
    const inboundTexts: ParsedWhatsAppWebhook['inboundTexts'] = [];

    const root = rawPayload as {
      entry?: Array<{
        changes?: Array<{
          value?: {
            statuses?: Array<{
              id?: string;
              status?: string;
              errors?: Array<{ message?: string; title?: string }>;
            }>;
            messages?: Array<{
              id?: string;
              from?: string;
              type?: string;
              text?: { body?: string };
            }>;
          };
        }>;
      }>;
    };

    for (const entry of root?.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (!value) continue;

        for (const st of value.statuses ?? []) {
          if (
            st.id &&
            (st.status === 'sent' ||
              st.status === 'delivered' ||
              st.status === 'read' ||
              st.status === 'failed')
          ) {
            statuses.push({
              providerMessageId: st.id,
              status: st.status,
              errorMessage:
                st.errors?.[0]?.message ?? st.errors?.[0]?.title ?? undefined,
            });
          }
        }

        for (const msg of value.messages ?? []) {
          if (msg.id && msg.from && msg.type === 'text' && msg.text?.body) {
            inboundTexts.push({
              externalMessageId: msg.id,
              fromPhone: msg.from.startsWith('+') ? msg.from : `+${msg.from}`,
              textBody: msg.text.body,
            });
          }
        }
      }
    }

    return { statuses, inboundTexts };
  }
}
