import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/security/decorators.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payment Webhooks')
@Public()
@SkipThrottle()
@Controller('webhooks/payments')
export class PaymentWebhooksController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post(':provider')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Receive and cryptographically verify payment gateway webhooks (razorpay, cashfree, dev_sandbox)',
  })
  handleWebhook(
    @Param('provider') provider: string,
    @Req() req: RawBodyRequest<Request>,
  ) {
    const rawBody =
      req.rawBody ??
      (req.body !== undefined
        ? Buffer.from(JSON.stringify(req.body), 'utf8')
        : null);
    if (!rawBody) {
      throw new BadRequestException('Empty webhook body');
    }

    return this.paymentsService.handleWebhook({
      providerParam: provider,
      rawBody,
      headers: req.headers,
      ipAddress: req.ip,
    });
  }
}
