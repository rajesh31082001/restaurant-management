import {
  Body,
  Controller,
  Delete,
  Get,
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
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { TenantContext } from '../../common/security/auth-types.js';
import {
  CurrentTenant,
  CurrentUser,
  RequirePermissions,
  TenantScope,
} from '../../common/security/decorators.js';
import { Permission } from '../../common/security/permissions.js';
import {
  CreateInventoryCategoryDto,
  CreateInventoryItemDto,
  CreatePurchaseOrderDto,
  CreateSupplierDto,
  ListStockMovementsQueryDto,
  StockAdjustmentDto,
  UpdateInventoryCategoryDto,
  UpdateInventoryItemDto,
  UpdateInventoryPolicyDto,
  UpdateReorderLevelDto,
  UpdateSupplierDto,
  UpsertRecipeDto,
} from './dto/inventory.dto.js';
import { InventoryService } from './inventory.service.js';

@ApiTags('Inventory & Recipes')
@ApiBearerAuth()
@Controller()
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  // --------------------------------
  // CATEGORIES
  // --------------------------------

  @Get('restaurants/:restaurantId/inventory/categories')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_READ)
  @ApiOperation({ summary: 'List inventory categories' })
  @ApiOkResponse({ description: 'Inventory categories list' })
  listCategories(@CurrentTenant() tenant: TenantContext) {
    return this.inventoryService.listCategories(tenant.restaurantId);
  }

  @Post('restaurants/:restaurantId/inventory/categories')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({ summary: 'Create an inventory category' })
  @ApiCreatedResponse({ description: 'Inventory category created' })
  createCategory(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateInventoryCategoryDto,
    @Req() req: Request,
  ) {
    return this.inventoryService.createCategory(
      tenant.restaurantId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Patch('restaurants/:restaurantId/inventory/categories/:categoryId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({ summary: 'Update an inventory category' })
  @ApiOkResponse({ description: 'Inventory category updated' })
  updateCategory(
    @CurrentTenant() tenant: TenantContext,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body() dto: UpdateInventoryCategoryDto,
  ) {
    return this.inventoryService.updateCategory(
      tenant.restaurantId,
      categoryId,
      dto,
    );
  }

  // --------------------------------
  // INGREDIENTS / ITEMS
  // --------------------------------

  @Get('restaurants/:restaurantId/inventory/items')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_READ)
  @ApiOperation({ summary: 'List tenant inventory ingredients and units' })
  @ApiOkResponse({ description: 'Inventory items list' })
  listItems(@CurrentTenant() tenant: TenantContext) {
    return this.inventoryService.listItems(tenant.restaurantId);
  }

  @Post('restaurants/:restaurantId/inventory/items')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({ summary: 'Create an inventory ingredient' })
  @ApiCreatedResponse({ description: 'Inventory item created' })
  createItem(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateInventoryItemDto,
    @Req() req: Request,
  ) {
    return this.inventoryService.createItem(
      tenant.restaurantId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Patch('restaurants/:restaurantId/inventory/items/:itemId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({ summary: 'Update an inventory ingredient' })
  @ApiOkResponse({ description: 'Inventory item updated' })
  updateItem(
    @CurrentTenant() tenant: TenantContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateInventoryItemDto,
  ) {
    return this.inventoryService.updateItem(tenant.restaurantId, itemId, dto);
  }

  // --------------------------------
  // SUPPLIERS & STOCK POLICY
  // --------------------------------

  @Get('restaurants/:restaurantId/inventory/suppliers')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_READ)
  @ApiOperation({ summary: 'List ingredient suppliers' })
  @ApiOkResponse({ description: 'Suppliers list' })
  listSuppliers(@CurrentTenant() tenant: TenantContext) {
    return this.inventoryService.listSuppliers(tenant.restaurantId);
  }

  @Post('restaurants/:restaurantId/inventory/suppliers')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({ summary: 'Create an ingredient supplier' })
  @ApiCreatedResponse({ description: 'Supplier created' })
  createSupplier(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateSupplierDto,
    @Req() req: Request,
  ) {
    return this.inventoryService.createSupplier(
      tenant.restaurantId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Patch('restaurants/:restaurantId/inventory/suppliers/:supplierId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({ summary: 'Update supplier details' })
  @ApiOkResponse({ description: 'Supplier updated' })
  updateSupplier(
    @CurrentTenant() tenant: TenantContext,
    @Param('supplierId', ParseUUIDPipe) supplierId: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.inventoryService.updateSupplier(
      tenant.restaurantId,
      supplierId,
      dto,
    );
  }

  @Get('restaurants/:restaurantId/inventory/policy')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_READ)
  @ApiOperation({ summary: 'Get restaurant inventory deduction and reversal policy' })
  @ApiOkResponse({ description: 'Restaurant inventory policy' })
  getPolicy(@CurrentTenant() tenant: TenantContext) {
    return this.inventoryService.getPolicy(tenant.restaurantId);
  }

  @Put('restaurants/:restaurantId/inventory/policy')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.RESTAURANT_UPDATE)
  @ApiOperation({ summary: 'Update restaurant inventory deduction and reversal policy' })
  @ApiOkResponse({ description: 'Updated restaurant inventory policy' })
  updatePolicy(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: UpdateInventoryPolicyDto,
    @Req() req: Request,
  ) {
    return this.inventoryService.updatePolicy(
      tenant.restaurantId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  // --------------------------------
  // RECIPES
  // --------------------------------

  @Get('restaurants/:restaurantId/inventory/recipes')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_READ)
  @ApiOperation({ summary: 'List menu item recipes and ingredient ratios' })
  @ApiOkResponse({ description: 'Recipes list' })
  listRecipes(
    @CurrentTenant() tenant: TenantContext,
    @Query('menuItemId') menuItemId?: string,
  ) {
    return this.inventoryService.listRecipes(tenant.restaurantId, menuItemId);
  }

  @Put('restaurants/:restaurantId/inventory/recipes')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({ summary: 'Create or replace recipe ingredient mapping for a menu item/variant' })
  @ApiOkResponse({ description: 'Recipe saved' })
  upsertRecipe(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: UpsertRecipeDto,
    @Req() req: Request,
  ) {
    return this.inventoryService.upsertRecipe(
      tenant.restaurantId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Delete('restaurants/:restaurantId/inventory/recipes/:recipeId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({ summary: 'Delete a recipe mapping' })
  @ApiOkResponse({ description: 'Recipe deleted' })
  deleteRecipe(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('recipeId', ParseUUIDPipe) recipeId: string,
    @Req() req: Request,
  ) {
    return this.inventoryService.deleteRecipe(
      tenant.restaurantId,
      recipeId,
      actorUserId,
      req.ip,
    );
  }

  // --------------------------------
  // BRANCH STOCK, PURCHASES, ADJUSTMENTS & MOVEMENTS
  // --------------------------------

  @Get('branches/:branchId/inventory/catalog')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.INVENTORY_READ)
  @ApiOperation({
    summary:
      'Get tenant inventory categories, ingredients, suppliers, recipes, and policy scoped cleanly via branch access',
  })
  @ApiOkResponse({ description: 'Branch inventory catalog overview' })
  async getBranchCatalog(@CurrentTenant() tenant: TenantContext) {
    const [categories, items, suppliers, recipes, policy] = await Promise.all([
      this.inventoryService.listCategories(tenant.restaurantId),
      this.inventoryService.listItems(tenant.restaurantId),
      this.inventoryService.listSuppliers(tenant.restaurantId),
      this.inventoryService.listRecipes(tenant.restaurantId),
      this.inventoryService.getPolicy(tenant.restaurantId),
    ]);
    return { categories, items, suppliers, recipes, policy };
  }

  @Get('branches/:branchId/inventory/stock')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.INVENTORY_READ)
  @ApiOperation({ summary: 'Get branch-specific ingredient stock levels' })
  @ApiOkResponse({ description: 'Branch stock summary' })
  getBranchStock(@CurrentTenant() tenant: TenantContext) {
    return this.inventoryService.getBranchStock(tenant);
  }

  @Get('branches/:branchId/inventory/low-stock')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.INVENTORY_READ)
  @ApiOperation({ summary: 'List branch ingredients at or below reorder threshold' })
  @ApiOkResponse({ description: 'Low stock items' })
  getLowStockItems(@CurrentTenant() tenant: TenantContext) {
    return this.inventoryService.getLowStockItems(tenant);
  }

  @Patch('branches/:branchId/inventory/stock/:inventoryItemId/reorder-level')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({ summary: 'Update branch-specific reorder threshold for an ingredient' })
  @ApiOkResponse({ description: 'Branch reorder level updated' })
  updateReorderLevel(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('inventoryItemId', ParseUUIDPipe) inventoryItemId: string,
    @Body() dto: UpdateReorderLevelDto,
    @Req() req: Request,
  ) {
    return this.inventoryService.updateBranchReorderLevel(
      tenant,
      inventoryItemId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Post('branches/:branchId/inventory/adjustments')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({
    summary:
      'Record opening stock, wastage, or authorized manual adjustment (never silent negative)',
  })
  @ApiCreatedResponse({ description: 'Stock adjustment recorded' })
  adjustStock(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: StockAdjustmentDto,
    @Req() req: Request,
  ) {
    return this.inventoryService.adjustStock(tenant, actorUserId, dto, req.ip);
  }

  @Get('branches/:branchId/inventory/movements')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.INVENTORY_READ)
  @ApiOperation({ summary: 'List auditable branch stock movement ledger' })
  @ApiOkResponse({ description: 'Paginated stock movements' })
  listMovements(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ListStockMovementsQueryDto,
  ) {
    return this.inventoryService.listMovements(tenant, query);
  }

  @Get('branches/:branchId/inventory/purchases')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.INVENTORY_READ)
  @ApiOperation({ summary: 'List branch purchase orders' })
  @ApiOkResponse({ description: 'Purchase orders list' })
  listPurchaseOrders(@CurrentTenant() tenant: TenantContext) {
    return this.inventoryService.listPurchaseOrders(tenant);
  }

  @Post('branches/:branchId/inventory/purchases')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({
    summary: 'Create a purchase entry and optionally receive stock immediately',
  })
  @ApiCreatedResponse({ description: 'Purchase order recorded' })
  createPurchaseOrder(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreatePurchaseOrderDto,
    @Req() req: Request,
  ) {
    return this.inventoryService.createPurchaseOrder(
      tenant,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Post('branches/:branchId/inventory/purchases/:purchaseOrderId/receive')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({ summary: 'Mark a DRAFT purchase order RECEIVED and increment stock' })
  @ApiCreatedResponse({ description: 'Purchase order received' })
  receivePurchaseOrder(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('purchaseOrderId', ParseUUIDPipe) purchaseOrderId: string,
    @Req() req: Request,
  ) {
    return this.inventoryService.receivePurchaseOrder(
      tenant,
      purchaseOrderId,
      actorUserId,
      req.ip,
    );
  }

  @Post('branches/:branchId/inventory/orders/:orderId/reverse-stock')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.INVENTORY_MANAGE)
  @ApiOperation({
    summary:
      'Manually reverse deducted stock for a cancelled/rejected order when policy prevented auto-reversal',
  })
  @ApiCreatedResponse({ description: 'Order stock reversal processed' })
  reverseOrderStockManually(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body('reason') reason?: string,
    @Req() req?: Request,
  ) {
    return this.inventoryService.reverseOrderStockManually(
      tenant,
      orderId,
      actorUserId,
      reason,
      req?.ip,
    );
  }
}
