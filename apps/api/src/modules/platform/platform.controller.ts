import {
  Body,
  Controller,
  Get,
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
import {
  CurrentUser,
  RequirePlatformAdmin,
} from '../../common/security/decorators.js';
import {
  CreatePlatformRestaurantWithOwnerDto,
  ListPlatformRestaurantsQueryDto,
  PaginationQueryDto,
  UpdateRestaurantStatusDto,
} from './dto/platform.dto.js';
import { PlatformService } from './platform.service.js';

@ApiTags('Platform Admin')
@ApiBearerAuth()
@RequirePlatformAdmin()
@Controller('platform')
export class PlatformController {
  constructor(private readonly platformService: PlatformService) {}

  @Get('restaurants')
  @ApiOperation({ summary: 'List all restaurants on the platform' })
  @ApiOkResponse({ description: 'Paginated restaurants list' })
  listRestaurants(@Query() query: ListPlatformRestaurantsQueryDto) {
    return this.platformService.listRestaurants(query);
  }

  @Post('restaurants')
  @ApiOperation({
    summary:
      'Provision a new restaurant tenant, initial branch, and Owner login credential (Top Admin only)',
  })
  @ApiCreatedResponse({
    description: 'Restaurant, initial branch, and owner account created',
  })
  createRestaurantWithOwner(
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreatePlatformRestaurantWithOwnerDto,
    @Req() req: Request,
  ) {
    return this.platformService.createRestaurantWithOwner(
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Patch('restaurants/:restaurantId/status')
  @ApiOperation({ summary: 'Update a restaurant lifecycle status' })
  @ApiOkResponse({ description: 'Restaurant status updated' })
  updateRestaurantStatus(
    @Param('restaurantId', ParseUUIDPipe) restaurantId: string,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: UpdateRestaurantStatusDto,
    @Req() req: Request,
  ) {
    return this.platformService.updateRestaurantStatus(
      restaurantId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Get('users')
  @ApiOperation({ summary: 'List platform user accounts' })
  @ApiOkResponse({ description: 'Paginated users list' })
  listUsers(@Query() query: PaginationQueryDto) {
    return this.platformService.listUsers(query);
  }
}
