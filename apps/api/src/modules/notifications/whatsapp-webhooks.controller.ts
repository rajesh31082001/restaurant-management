import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/security/decorators.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('WhatsApp Webhooks')
@Public()
@SkipThrottle()
@Controller('webhooks/whatsapp')
export class WhatsAppWebhooksController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Verify Meta WhatsApp Cloud API webhook subscription challenge',
  })
  verifyChallenge(
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') token?: string,
    @Query('hub.challenge') challenge?: string,
    @Res() res?: Response,
  ) {
    const confirmed = this.notificationsService.verifyMetaChallenge({
      mode,
      token,
      challenge,
    });
    res?.status(HttpStatus.OK).type('text/plain').send(confirmed);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Receive Meta WhatsApp delivery/read/failed receipts and inbound STOP opt-outs (HMAC-SHA256 verified)',
  })
  handleWebhook(@Req() req: RawBodyRequest<Request>) {
    const rawBody =
      req.rawBody ??
      (req.body !== undefined
        ? Buffer.from(JSON.stringify(req.body), 'utf8')
        : null);
    if (!rawBody) {
      throw new BadRequestException('Empty webhook body');
    }

    const signatureHeader =
      typeof req.headers['x-hub-signature-256'] === 'string'
        ? req.headers['x-hub-signature-256']
        : undefined;

    return this.notificationsService.handleMetaWebhook({
      rawBody,
      signatureHeader,
      body: req.body,
    });
  }
}
