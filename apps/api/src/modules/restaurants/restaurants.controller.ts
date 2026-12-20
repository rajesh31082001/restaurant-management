import { Body, Controller, Get, Patch, Post, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type {
  AuthenticatedUser,
  TenantContext,
} from '../../common/security/auth-types.js';
import {
  CurrentTenant,
  CurrentUser,
  RequirePermissions,
  TenantScope,
} from '../../common/security/decorators.js';
import { Permission } from '../../common/security/permissions.js';
import {
  CreateRestaurantDto,
  UpdateRestaurantDto,
} from './dto/restaurants.dto.js';
import { RestaurantsService } from './restaurants.service.js';

@ApiTags('Restaurants')
@ApiBearerAuth()
@Controller('restaurants')
export class RestaurantsController {
  constructor(private readonly restaurantsService: RestaurantsService) {}

  @Get()
  @ApiOperation({ summary: 'List restaurants accessible to the current user' })
  @ApiOkResponse({ description: 'List of user restaurant memberships' })
  listMyRestaurants(@CurrentUser() user: AuthenticatedUser) {
    return this.restaurantsService.listUserRestaurants(user);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a new restaurant owned by the authenticated user',
  })
  @ApiCreatedResponse({ description: 'Restaurant created with initial branch' })
  createRestaurant(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateRestaurantDto,
    @Req() req: Request,
  ) {
    return this.restaurantsService.createRestaurant(userId, dto, req.ip);
  }

  @Get(':restaurantId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.RESTAURANT_READ)
  @ApiOperation({ summary: 'Get restaurant profile and settings' })
  @ApiOkResponse({ description: 'Restaurant profile details' })
  getRestaurant(@CurrentTenant() tenant: TenantContext) {
    return this.restaurantsService.getRestaurant(tenant.restaurantId);
  }

  @Patch(':restaurantId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.RESTAURANT_UPDATE)
  @ApiOperation({
    summary: 'Update restaurant profile, legal/GSTIN info, logo, and settings',
  })
  @ApiOkResponse({ description: 'Updated restaurant profile' })
  updateRestaurant(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: UpdateRestaurantDto,
    @Req() req: Request,
  ) {
    return this.restaurantsService.updateRestaurant(
      tenant.restaurantId,
      actorUserId,
      dto,
      req.ip,
    );
  }
}
