import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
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
  AddonInputDto,
  AdminMenuItemsQueryDto,
  CreateCategoryDto,
  CreateMenuDto,
  CreateMenuItemDto,
  ImageInputDto,
  PublicBranchMenuQueryDto,
  PublishToggleDto,
  SetItemAllergensDto,
  UpdateAddonDto,
  UpdateCategoryDto,
  UpdateMenuDto,
  UpdateMenuItemDto,
  UpdateVariantDto,
  UpsertBranchItemAvailabilityDto,
  VariantInputDto,
} from './dto/menu.dto.js';
import { MenuService } from './menu.service.js';

@ApiTags('Menu Management')
@Controller()
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  // --------------------------------
  // PUBLIC CUSTOMER MENU
  // --------------------------------

  @Public()
  @Get('branches/:branchId/menu/public')
  @ApiOperation({
    summary:
      'Get published, available customer menu for an active branch (no auth required)',
  })
  @ApiOkResponse({ description: 'Published customer branch menu' })
  getPublicBranchMenu(
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Query() query: PublicBranchMenuQueryDto,
  ) {
    return this.menuService.getPublicBranchMenu(branchId, query);
  }

  // --------------------------------
  // BRANCH-LEVEL MENU & AVAILABILITY
  // --------------------------------

  @ApiBearerAuth()
  @Get('branches/:branchId/menu')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.MENU_READ)
  @ApiOperation({
    summary: 'Get full branch menu with branch pricing and availability status',
  })
  @ApiOkResponse({ description: 'Branch menu with overrides' })
  getBranchAdminMenu(@CurrentTenant() tenant: TenantContext) {
    return this.menuService.getBranchAdminMenu(tenant);
  }

  @ApiBearerAuth()
  @Patch('branches/:branchId/menu/items/:itemId/availability')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({
    summary: 'Set branch-specific availability, sold-out status, and price override',
  })
  @ApiOkResponse({ description: 'Branch item availability updated' })
  upsertBranchItemAvailability(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpsertBranchItemAvailabilityDto,
    @Req() req: Request,
  ) {
    return this.menuService.upsertBranchItemAvailability(
      tenant,
      itemId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  // --------------------------------
  // RESTAURANT MENUS & PUBLISHING
  // --------------------------------

  @ApiBearerAuth()
  @Get('restaurants/:restaurantId/menus')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_READ)
  @ApiOperation({ summary: 'List menus for a restaurant' })
  @ApiOkResponse({ description: 'Restaurant menus' })
  listMenus(@CurrentTenant() tenant: TenantContext) {
    return this.menuService.listMenus(tenant.restaurantId);
  }

  @ApiBearerAuth()
  @Post('restaurants/:restaurantId/menus')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Create a restaurant menu' })
  @ApiCreatedResponse({ description: 'Menu created' })
  createMenu(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateMenuDto,
    @Req() req: Request,
  ) {
    return this.menuService.createMenu(
      tenant.restaurantId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Patch('restaurants/:restaurantId/menus/:menuId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Update a restaurant menu' })
  @ApiOkResponse({ description: 'Menu updated' })
  updateMenu(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('menuId', ParseUUIDPipe) menuId: string,
    @Body() dto: UpdateMenuDto,
    @Req() req: Request,
  ) {
    return this.menuService.updateMenu(
      tenant.restaurantId,
      menuId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Patch('restaurants/:restaurantId/menus/:menuId/publish')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Publish or unpublish a restaurant menu' })
  @ApiOkResponse({ description: 'Menu publish state updated' })
  setMenuPublished(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('menuId', ParseUUIDPipe) menuId: string,
    @Body() dto: PublishToggleDto,
    @Req() req: Request,
  ) {
    return this.menuService.setMenuPublished(
      tenant.restaurantId,
      menuId,
      actorUserId,
      dto.isPublished,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Post('restaurants/:restaurantId/menu/templates/multi-cuisine')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({
    summary:
      'Populate a complete multi-cuisine starter menu (categories, dishes, variants, add-ons, allergens)',
  })
  @ApiCreatedResponse({ description: 'Multi-cuisine template menu applied' })
  applyMultiCuisineTemplate(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Req() req: Request,
  ) {
    return this.menuService.applyMultiCuisineTemplate(
      tenant.restaurantId,
      actorUserId,
      req.ip,
    );
  }

  // --------------------------------
  // CATEGORIES
  // --------------------------------

  @ApiBearerAuth()
  @Get('restaurants/:restaurantId/menu/categories')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_READ)
  @ApiOperation({ summary: 'List food categories for a restaurant' })
  @ApiOkResponse({ description: 'Menu categories' })
  listCategories(@CurrentTenant() tenant: TenantContext) {
    return this.menuService.listCategories(tenant.restaurantId);
  }

  @ApiBearerAuth()
  @Post('restaurants/:restaurantId/menu/categories')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Create a food category' })
  @ApiCreatedResponse({ description: 'Menu category created' })
  createCategory(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateCategoryDto,
    @Req() req: Request,
  ) {
    return this.menuService.createCategory(
      tenant.restaurantId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Patch('restaurants/:restaurantId/menu/categories/:categoryId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Update a food category' })
  @ApiOkResponse({ description: 'Menu category updated' })
  updateCategory(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body() dto: UpdateCategoryDto,
    @Req() req: Request,
  ) {
    return this.menuService.updateCategory(
      tenant.restaurantId,
      categoryId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Delete('restaurants/:restaurantId/menu/categories/:categoryId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an empty food category' })
  @ApiNoContentResponse({ description: 'Menu category deleted' })
  async deleteCategory(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.menuService.deleteCategory(
      tenant.restaurantId,
      categoryId,
      actorUserId,
      req.ip,
    );
  }

  // --------------------------------
  // MENU ITEMS & SUB-RESOURCES
  // --------------------------------

  @ApiBearerAuth()
  @Get('restaurants/:restaurantId/menu/items')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_READ)
  @ApiOperation({ summary: 'List restaurant menu items with filters' })
  @ApiOkResponse({ description: 'Menu items list' })
  listItems(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: AdminMenuItemsQueryDto,
  ) {
    return this.menuService.listRestaurantItems(tenant.restaurantId, query);
  }

  @ApiBearerAuth()
  @Post('restaurants/:restaurantId/menu/items')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({
    summary:
      'Create a menu item with optional variants, add-ons, images, and allergens',
  })
  @ApiCreatedResponse({ description: 'Menu item created' })
  createItem(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateMenuItemDto,
    @Req() req: Request,
  ) {
    return this.menuService.createItem(
      tenant.restaurantId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Get('restaurants/:restaurantId/menu/items/:itemId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_READ)
  @ApiOperation({ summary: 'Get a single menu item by ID' })
  @ApiOkResponse({ description: 'Menu item details' })
  getItem(
    @CurrentTenant() tenant: TenantContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.menuService.getItem(tenant.restaurantId, itemId);
  }

  @ApiBearerAuth()
  @Patch('restaurants/:restaurantId/menu/items/:itemId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Update menu item fields and pricing' })
  @ApiOkResponse({ description: 'Menu item updated' })
  updateItem(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateMenuItemDto,
    @Req() req: Request,
  ) {
    return this.menuService.updateItem(
      tenant.restaurantId,
      itemId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Patch('restaurants/:restaurantId/menu/items/:itemId/publish')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Publish or unpublish a menu item' })
  @ApiOkResponse({ description: 'Menu item publish status updated' })
  setItemPublished(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: PublishToggleDto,
    @Req() req: Request,
  ) {
    return this.menuService.setItemPublished(
      tenant.restaurantId,
      itemId,
      actorUserId,
      dto.isPublished,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Delete('restaurants/:restaurantId/menu/items/:itemId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a dish from the restaurant menu' })
  @ApiNoContentResponse({ description: 'Menu item deleted' })
  async deleteItem(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.menuService.deleteItem(
      tenant.restaurantId,
      itemId,
      actorUserId,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Post('restaurants/:restaurantId/menu/items/:itemId/variants')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Add a variant or size to a menu item' })
  @ApiCreatedResponse({ description: 'Variant added' })
  addVariant(
    @CurrentTenant() tenant: TenantContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: VariantInputDto,
  ) {
    return this.menuService.addVariant(tenant.restaurantId, itemId, dto);
  }

  @ApiBearerAuth()
  @Patch('restaurants/:restaurantId/menu/items/:itemId/variants/:variantId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Update a menu item variant' })
  @ApiOkResponse({ description: 'Variant updated' })
  updateVariant(
    @CurrentTenant() tenant: TenantContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: UpdateVariantDto,
  ) {
    return this.menuService.updateVariant(
      tenant.restaurantId,
      itemId,
      variantId,
      dto,
    );
  }

  @ApiBearerAuth()
  @Delete('restaurants/:restaurantId/menu/items/:itemId/variants/:variantId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a menu item variant' })
  @ApiNoContentResponse({ description: 'Variant removed' })
  async removeVariant(
    @CurrentTenant() tenant: TenantContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ): Promise<void> {
    await this.menuService.removeVariant(
      tenant.restaurantId,
      itemId,
      variantId,
    );
  }

  @ApiBearerAuth()
  @Post('restaurants/:restaurantId/menu/items/:itemId/addons')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Add an add-on to a menu item' })
  @ApiCreatedResponse({ description: 'Add-on added' })
  addAddon(
    @CurrentTenant() tenant: TenantContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: AddonInputDto,
  ) {
    return this.menuService.addAddon(tenant.restaurantId, itemId, dto);
  }

  @ApiBearerAuth()
  @Patch('restaurants/:restaurantId/menu/items/:itemId/addons/:addonId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Update a menu item add-on' })
  @ApiOkResponse({ description: 'Add-on updated' })
  updateAddon(
    @CurrentTenant() tenant: TenantContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('addonId', ParseUUIDPipe) addonId: string,
    @Body() dto: UpdateAddonDto,
  ) {
    return this.menuService.updateAddon(
      tenant.restaurantId,
      itemId,
      addonId,
      dto,
    );
  }

  @ApiBearerAuth()
  @Delete('restaurants/:restaurantId/menu/items/:itemId/addons/:addonId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a menu item add-on' })
  @ApiNoContentResponse({ description: 'Add-on removed' })
  async removeAddon(
    @CurrentTenant() tenant: TenantContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('addonId', ParseUUIDPipe) addonId: string,
  ): Promise<void> {
    await this.menuService.removeAddon(tenant.restaurantId, itemId, addonId);
  }

  @ApiBearerAuth()
  @Post('restaurants/:restaurantId/menu/items/:itemId/images')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Attach an image to a menu item' })
  @ApiCreatedResponse({ description: 'Image added' })
  addImage(
    @CurrentTenant() tenant: TenantContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: ImageInputDto,
  ) {
    return this.menuService.addImage(tenant.restaurantId, itemId, dto);
  }

  @ApiBearerAuth()
  @Delete('restaurants/:restaurantId/menu/items/:itemId/images/:imageId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove an image from a menu item' })
  @ApiNoContentResponse({ description: 'Image removed' })
  async removeImage(
    @CurrentTenant() tenant: TenantContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ): Promise<void> {
    await this.menuService.removeImage(tenant.restaurantId, itemId, imageId);
  }

  @ApiBearerAuth()
  @Put('restaurants/:restaurantId/menu/items/:itemId/allergens')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MENU_MANAGE)
  @ApiOperation({ summary: 'Replace allergen tags for a menu item' })
  @ApiOkResponse({ description: 'Allergens updated' })
  setAllergens(
    @CurrentTenant() tenant: TenantContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: SetItemAllergensDto,
  ) {
    return this.menuService.setAllergens(tenant.restaurantId, itemId, dto);
  }
}
