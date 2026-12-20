import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import type { TenantContext } from '../../common/security/auth-types.js';
import {
  CurrentTenant,
  CurrentUser,
  Public,
  RequirePermissions,
  TenantScope,
} from '../../common/security/decorators.js';
import { Permission } from '../../common/security/permissions.js';
import {
  ListFeedbackQueryDto,
  SubmitCustomerFeedbackDto,
  UpdateFeedbackRecoveryDto,
} from './dto/feedback.dto.js';
import { FeedbackService } from './feedback.service.js';

@ApiTags('Customer Feedback & Google Reviews')
@Controller()
export class FeedbackController {
  constructor(private readonly feedbackService: FeedbackService) {}

  // --------------------------------
  // PUBLIC QR ENDPOINTS (CUSTOMER)
  // --------------------------------

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('qr/resolve/:token/feedback')
  @ApiOperation({
    summary:
      'Submit post-meal rating & comments; invites all customers equally to Google Reviews and alerts owner on negative feedback',
  })
  @ApiCreatedResponse({ description: 'Customer feedback recorded' })
  submitByQr(
    @Param('token') token: string,
    @Body() dto: SubmitCustomerFeedbackDto,
  ) {
    return this.feedbackService.submitFeedbackByQr(token, dto);
  }

  @Public()
  @Post('qr/resolve/:token/feedback/:feedbackId/google-review-click')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Track customer click engagement on Google Review invitation link',
  })
  @ApiOkResponse({ description: 'Google Review click recorded' })
  trackGoogleClick(
    @Param('token') token: string,
    @Param('feedbackId', ParseUUIDPipe) feedbackId: string,
  ) {
    return this.feedbackService.trackGoogleReviewClick(token, feedbackId);
  }

  // --------------------------------
  // RESTAURANT & BRANCH STAFF ENDPOINTS
  // --------------------------------

  @ApiBearerAuth()
  @Get('restaurants/:restaurantId/feedback')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiOperation({ summary: 'List customer feedback across branches' })
  @ApiOkResponse({ description: 'Paginated customer feedback records' })
  listRestaurantFeedback(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ListFeedbackQueryDto,
  ) {
    return this.feedbackService.listFeedback(tenant, query);
  }

  @ApiBearerAuth()
  @Get('restaurants/:restaurantId/feedback/summary')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiOperation({
    summary: 'Get feedback ratings, recovery queue, and Google review CTR metrics',
  })
  @ApiOkResponse({ description: 'Feedback & Google review engagement summary' })
  getRestaurantSummary(
    @CurrentTenant() tenant: TenantContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.feedbackService.getFeedbackSummary(tenant, branchId);
  }

  @ApiBearerAuth()
  @Get('branches/:branchId/feedback')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiOperation({ summary: 'List customer feedback for a specific branch' })
  @ApiOkResponse({ description: 'Paginated branch customer feedback' })
  listBranchFeedback(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ListFeedbackQueryDto,
  ) {
    return this.feedbackService.listFeedback(tenant, query);
  }

  @ApiBearerAuth()
  @Get('branches/:branchId/feedback/summary')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiOperation({ summary: 'Get branch feedback and Google Review CTR summary' })
  @ApiOkResponse({ description: 'Branch feedback summary' })
  getBranchSummary(@CurrentTenant() tenant: TenantContext) {
    return this.feedbackService.getFeedbackSummary(tenant);
  }

  @ApiBearerAuth()
  @Patch('branches/:branchId/feedback/:feedbackId/recovery')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_UPDATE)
  @ApiOperation({
    summary:
      'Assign or update service-recovery status & resolution notes for negative customer feedback',
  })
  @ApiOkResponse({ description: 'Updated customer feedback recovery workflow' })
  updateRecovery(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('feedbackId', ParseUUIDPipe) feedbackId: string,
    @Body() dto: UpdateFeedbackRecoveryDto,
    @Req() req: Request,
  ) {
    return this.feedbackService.updateRecoveryStatus(
      tenant,
      feedbackId,
      actorUserId,
      dto,
      req.ip,
    );
  }
}
