import { randomBytes } from 'node:crypto';
import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  SendWhatsAppTemplateInput,
  SendWhatsAppTemplateResult,
  WhatsAppTransport,
} from './whatsapp-transport.interface.js';

export interface RecordedDevWhatsAppMessage extends SendWhatsAppTemplateInput {
  providerMessageId: string;
  recordedAt: string;
}

/**
 * Development & automated-test WhatsApp adapter.
 * Strictly disabled in production so production never fakes WhatsApp delivery.
 */
@Injectable()
export class DevWhatsAppProvider implements WhatsAppTransport {
  readonly mode = 'DEV_SANDBOX' as const;
  private readonly logger = new Logger(DevWhatsAppProvider.name);
  private readonly outbox: RecordedDevWhatsAppMessage[] = [];
  private forceTransientErrorForPhone: string | null = null;

  constructor(private readonly config: ConfigService) {}

  private assertNotProduction(): void {
    if (this.config.get<string>('NODE_ENV') === 'production') {
      throw new ForbiddenException(
        'DEV_SANDBOX WhatsApp adapter is disabled in production; configure Meta Cloud API credentials',
      );
    }
  }

  async sendTemplateMessage(
    input: SendWhatsAppTemplateInput,
  ): Promise<SendWhatsAppTemplateResult> {
    this.assertNotProduction();

    if (
      this.forceTransientErrorForPhone &&
      this.forceTransientErrorForPhone === input.toPhoneNumber
    ) {
      throw new Error('Simulated transient WhatsApp API failure for retry test');
    }

    const providerMessageId = `wamid.dev.${randomBytes(8).toString('hex')}`;
    this.outbox.push({
      ...input,
      providerMessageId,
      recordedAt: new Date().toISOString(),
    });
    this.logger.debug(
      `[DEV_SANDBOX] Queued WhatsApp "${input.templateName}" to ${input.toPhoneNumber}`,
    );

    return {
      providerMessageId,
      providerMode: this.mode,
    };
  }

  setSimulatedFailurePhone(phone: string | null): void {
    this.forceTransientErrorForPhone = phone;
  }

  getOutbox(): readonly RecordedDevWhatsAppMessage[] {
    return this.outbox;
  }

  clearOutbox(): void {
    this.outbox.length = 0;
  }
}
