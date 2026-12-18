import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  InventoryUnit,
  Prisma,
  PurchaseOrderStatus,
  StockMovementType,
  StockReversalPolicy,
  StockShortagePolicy,
} from '../../generated/prisma/client.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type {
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
import {
  assertUnitsCompatible,
  calculateOrderIngredientRequirements,
  canFulfillSinglePortion,
  convertQuantity,
  shouldAutoReverseOnCancel,
  type RecipeDefinitionInput,
} from './inventory-units.js';

export interface LowStockNotificationPayload {
  restaurantId: string;
  branchId: string;
  branchName: string;
  inventoryItemId: string;
  itemName: string;
  quantity: string;
  reorderLevel: string;
  unit: InventoryUnit;
  dedupKey: string;
}

export interface OrderStockMutationResult {
  applied: boolean;
  alerts: LowStockNotificationPayload[];
  soldOutMenuItemIds: string[];
  restockedMenuItemIds: string[];
}

const PURCHASE_ORDER_SELECT = {
  id: true,
  restaurantId: true,
  branchId: true,
  supplierId: true,
  idempotencyKey: true,
  invoiceNumber: true,
  status: true,
  notes: true,
  totalCost: true,
  orderedAt: true,
  receivedAt: true,
  createdAt: true,
  supplier: {
    select: { id: true, name: true },
  },
  items: {
    select: {
      id: true,
      inventoryItemId: true,
      quantity: true,
      unit: true,
      unitCost: true,
      lineTotal: true,
      inventoryItem: {
        select: { id: true, name: true, unit: true },
      },
    },
  },
} satisfies Prisma.PurchaseOrderSelect;

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  // --------------------------------
  // CATEGORIES & INGREDIENTS
  // --------------------------------

  async listCategories(restaurantId: string) {
    return this.prisma.inventoryCategory.findMany({
      where: { restaurantId },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async createCategory(
    restaurantId: string,
    actorUserId: string,
    dto: CreateInventoryCategoryDto,
    ipAddress?: string,
  ) {
    try {
      const category = await this.prisma.inventoryCategory.create({
        data: {
          restaurantId,
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
          displayOrder: dto.displayOrder ?? 0,
        },
      });

      await this.auditService.record({
        restaurantId,
        actorUserId,
        action: 'INVENTORY_CATEGORY_CREATED',
        entityType: 'InventoryCategory',
        entityId: category.id,
        metadata: { name: category.name },
        ipAddress,
      });

      return category;
    } catch (error) {
      this.handleUniqueError(
        error,
        'An inventory category with that name already exists',
      );
    }
  }

  async updateCategory(
    restaurantId: string,
    categoryId: string,
    dto: UpdateInventoryCategoryDto,
  ) {
    const existing = await this.prisma.inventoryCategory.findFirst({
      where: { id: categoryId, restaurantId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Inventory category not found');
    }

    try {
      return await this.prisma.inventoryCategory.update({
        where: { id: categoryId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || null }
            : {}),
          ...(dto.displayOrder !== undefined
            ? { displayOrder: dto.displayOrder }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
    } catch (error) {
      this.handleUniqueError(
        error,
        'An inventory category with that name already exists',
      );
    }
  }

  async listItems(restaurantId: string) {
    return this.prisma.inventoryItem.findMany({
      where: { restaurantId },
      include: {
        category: { select: { id: true, name: true } },
      },
      orderBy: [{ name: 'asc' }],
    });
  }

  async createItem(
    restaurantId: string,
    actorUserId: string,
    dto: CreateInventoryItemDto,
    ipAddress?: string,
  ) {
    if (dto.categoryId) {
      await this.assertCategoryInRestaurant(restaurantId, dto.categoryId);
    }

    try {
      const item = await this.prisma.inventoryItem.create({
        data: {
          restaurantId,
          categoryId: dto.categoryId ?? null,
          name: dto.name.trim(),
          sku: dto.sku?.trim() || null,
          unit: dto.unit,
          defaultReorderLevel: new Prisma.Decimal(
            (dto.defaultReorderLevel ?? 0).toFixed(3),
          ),
        },
        include: {
          category: { select: { id: true, name: true } },
        },
      });

      await this.auditService.record({
        restaurantId,
        actorUserId,
        action: 'INVENTORY_ITEM_CREATED',
        entityType: 'InventoryItem',
        entityId: item.id,
        metadata: { name: item.name, unit: item.unit },
        ipAddress,
      });

      return item;
    } catch (error) {
      this.handleUniqueError(
        error,
        'An inventory ingredient with that name already exists',
      );
    }
  }

  async updateItem(
    restaurantId: string,
    itemId: string,
    dto: UpdateInventoryItemDto,
  ) {
    const existing = await this.prisma.inventoryItem.findFirst({
      where: { id: itemId, restaurantId },
      select: { id: true, unit: true },
    });
    if (!existing) {
      throw new NotFoundException('Inventory item not found');
    }
    if (dto.categoryId) {
      await this.assertCategoryInRestaurant(restaurantId, dto.categoryId);
    }
    if (dto.unit && dto.unit !== existing.unit) {
      const existingRefs = await this.prisma.stockMovement.count({
        where: { restaurantId, inventoryItemId: itemId },
      });
      if (existingRefs > 0) {
        throw new BadRequestException(
          'Cannot change the base unit of an ingredient that already has stock movements',
        );
      }
    }

    try {
      return await this.prisma.inventoryItem.update({
        where: { id: itemId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
          ...(dto.sku !== undefined ? { sku: dto.sku?.trim() || null } : {}),
          ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
          ...(dto.defaultReorderLevel !== undefined
            ? {
                defaultReorderLevel: new Prisma.Decimal(
                  dto.defaultReorderLevel.toFixed(3),
                ),
              }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: { category: { select: { id: true, name: true } } },
      });
    } catch (error) {
      this.handleUniqueError(
        error,
        'An inventory ingredient with that name already exists',
      );
    }
  }

  // --------------------------------
  // SUPPLIERS & STOCK POLICY
  // --------------------------------

  async listSuppliers(restaurantId: string) {
    return this.prisma.supplier.findMany({
      where: { restaurantId },
      orderBy: [{ name: 'asc' }],
    });
  }

  async createSupplier(
    restaurantId: string,
    actorUserId: string,
    dto: CreateSupplierDto,
    ipAddress?: string,
  ) {
    try {
      const supplier = await this.prisma.supplier.create({
        data: {
          restaurantId,
          name: dto.name.trim(),
          contactName: dto.contactName?.trim() || null,
          phone: dto.phone?.trim() || null,
          email: dto.email?.trim() || null,
          gstin: dto.gstin?.trim() || null,
          address: dto.address?.trim() || null,
        },
      });

      await this.auditService.record({
        restaurantId,
        actorUserId,
        action: 'SUPPLIER_CREATED',
        entityType: 'Supplier',
        entityId: supplier.id,
        metadata: { name: supplier.name },
        ipAddress,
      });

      return supplier;
    } catch (error) {
      this.handleUniqueError(error, 'A supplier with that name already exists');
    }
  }

  async updateSupplier(
    restaurantId: string,
    supplierId: string,
    dto: UpdateSupplierDto,
  ) {
    const existing = await this.prisma.supplier.findFirst({
      where: { id: supplierId, restaurantId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Supplier not found');
    }

    try {
      return await this.prisma.supplier.update({
        where: { id: supplierId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.contactName !== undefined
            ? { contactName: dto.contactName.trim() || null }
            : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
          ...(dto.email !== undefined ? { email: dto.email.trim() || null } : {}),
          ...(dto.gstin !== undefined ? { gstin: dto.gstin.trim() || null } : {}),
          ...(dto.address !== undefined
            ? { address: dto.address.trim() || null }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
    } catch (error) {
      this.handleUniqueError(error, 'A supplier with that name already exists');
    }
  }

  async getPolicy(restaurantId: string) {
    const settings = await this.prisma.restaurantSettings.findUnique({
      where: { restaurantId },
      select: {
        stockShortagePolicy: true,
        cancelStockReversalPolicy: true,
        autoMarkSoldOutOnLowStock: true,
      },
    });
    return (
      settings ?? {
        stockShortagePolicy: StockShortagePolicy.BLOCK_ORDER_ACCEPTANCE,
        cancelStockReversalPolicy: StockReversalPolicy.ALWAYS_REVERSE,
        autoMarkSoldOutOnLowStock: true,
      }
    );
  }

  async updatePolicy(
    restaurantId: string,
    actorUserId: string,
    dto: UpdateInventoryPolicyDto,
    ipAddress?: string,
  ) {
    const updated = await this.prisma.restaurantSettings.upsert({
      where: { restaurantId },
      create: {
        restaurantId,
        stockShortagePolicy:
          dto.stockShortagePolicy ?? StockShortagePolicy.BLOCK_ORDER_ACCEPTANCE,
        cancelStockReversalPolicy:
          dto.cancelStockReversalPolicy ?? StockReversalPolicy.ALWAYS_REVERSE,
        autoMarkSoldOutOnLowStock: dto.autoMarkSoldOutOnLowStock ?? true,
      },
      update: {
        ...(dto.stockShortagePolicy !== undefined
          ? { stockShortagePolicy: dto.stockShortagePolicy }
          : {}),
        ...(dto.cancelStockReversalPolicy !== undefined
          ? { cancelStockReversalPolicy: dto.cancelStockReversalPolicy }
          : {}),
        ...(dto.autoMarkSoldOutOnLowStock !== undefined
          ? { autoMarkSoldOutOnLowStock: dto.autoMarkSoldOutOnLowStock }
          : {}),
      },
      select: {
        stockShortagePolicy: true,
        cancelStockReversalPolicy: true,
        autoMarkSoldOutOnLowStock: true,
      },
    });

    await this.auditService.record({
      restaurantId,
      actorUserId,
      action: 'INVENTORY_POLICY_UPDATED',
      entityType: 'RestaurantSettings',
      entityId: restaurantId,
      metadata: updated,
      ipAddress,
    });

    return updated;
  }

  // --------------------------------
  // RECIPES (MENU ITEM -> INGREDIENTS)
  // --------------------------------

  async listRecipes(restaurantId: string, menuItemId?: string) {
    return this.prisma.recipe.findMany({
      where: {
        restaurantId,
        ...(menuItemId ? { menuItemId } : {}),
      },
      include: {
        menuItem: { select: { id: true, name: true } },
        variant: { select: { id: true, name: true } },
        items: {
          include: {
            inventoryItem: { select: { id: true, name: true, unit: true } },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async upsertRecipe(
    restaurantId: string,
    actorUserId: string,
    dto: UpsertRecipeDto,
    ipAddress?: string,
  ) {
    const menuItem = await this.prisma.menuItem.findFirst({
      where: { id: dto.menuItemId, restaurantId },
      select: { id: true, name: true },
    });
    if (!menuItem) {
      throw new NotFoundException('Menu item not found in this restaurant');
    }

    if (dto.variantId) {
      const variant = await this.prisma.menuItemVariant.findFirst({
        where: { id: dto.variantId, menuItemId: dto.menuItemId, restaurantId },
        select: { id: true },
      });
      if (!variant) {
        throw new NotFoundException('Menu item variant not found for this item');
      }
    }

    const itemIds = [...new Set(dto.ingredients.map((i) => i.inventoryItemId))];
    if (itemIds.length !== dto.ingredients.length) {
      throw new BadRequestException(
        'Duplicate ingredient entries are not allowed in the same recipe',
      );
    }

    const inventoryItems = await this.prisma.inventoryItem.findMany({
      where: { id: { in: itemIds }, restaurantId },
      select: { id: true, name: true, unit: true },
    });
    if (inventoryItems.length !== itemIds.length) {
      throw new NotFoundException(
        'One or more inventory ingredients do not belong to this restaurant',
      );
    }

    const itemMap = new Map(inventoryItems.map((i) => [i.id, i]));
    for (const ing of dto.ingredients) {
      const item = itemMap.get(ing.inventoryItemId)!;
      assertUnitsCompatible(ing.unit, item.unit, item.name);
    }

    const scopeKey = dto.variantId ?? 'DEFAULT';
    const yieldQty = new Prisma.Decimal((dto.yieldQuantity ?? 1).toFixed(3));

    const saved = await this.prisma.$transaction(async (tx) => {
      const recipe = await tx.recipe.upsert({
        where: {
          menuItemId_scopeKey: {
            menuItemId: dto.menuItemId,
            scopeKey,
          },
        },
        create: {
          restaurantId,
          menuItemId: dto.menuItemId,
          variantId: dto.variantId ?? null,
          scopeKey,
          yieldQuantity: yieldQty,
          notes: dto.notes?.trim() || null,
          isActive: dto.isActive ?? true,
        },
        update: {
          yieldQuantity: yieldQty,
          notes: dto.notes?.trim() || null,
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        select: { id: true },
      });

      await tx.recipeItem.deleteMany({
        where: { recipeId: recipe.id, restaurantId },
      });

      await tx.recipeItem.createMany({
        data: dto.ingredients.map((ing) => ({
          restaurantId,
          recipeId: recipe.id,
          inventoryItemId: ing.inventoryItemId,
          quantityRequired: new Prisma.Decimal(ing.quantityRequired.toFixed(3)),
          unit: ing.unit,
        })),
      });

      await this.auditService.record(
        {
          restaurantId,
          actorUserId,
          action: 'RECIPE_UPSERTED',
          entityType: 'Recipe',
          entityId: recipe.id,
          metadata: {
            menuItemId: dto.menuItemId,
            variantId: dto.variantId ?? null,
            ingredientCount: dto.ingredients.length,
          },
          ipAddress,
        },
        tx,
      );

      return tx.recipe.findUniqueOrThrow({
        where: { id: recipe.id },
        include: {
          menuItem: { select: { id: true, name: true } },
          variant: { select: { id: true, name: true } },
          items: {
            include: {
              inventoryItem: { select: { id: true, name: true, unit: true } },
            },
          },
        },
      });
    });

    return saved;
  }

  async deleteRecipe(
    restaurantId: string,
    recipeId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.recipe.findFirst({
      where: { id: recipeId, restaurantId },
      select: { id: true, menuItemId: true },
    });
    if (!existing) {
      throw new NotFoundException('Recipe not found');
    }

    await this.prisma.recipe.delete({ where: { id: recipeId } });
    await this.auditService.record({
      restaurantId,
      actorUserId,
      action: 'RECIPE_DELETED',
      entityType: 'Recipe',
      entityId: recipeId,
      metadata: { menuItemId: existing.menuItemId },
      ipAddress,
    });

    return { deleted: true, id: recipeId };
  }

  // --------------------------------
  // BRANCH STOCK, LOW-STOCK & ADJUSTMENTS
  // --------------------------------

  async getBranchStock(tenant: TenantContext) {
    const branchId = this.requireBranchId(tenant);
    const items = await this.prisma.inventoryItem.findMany({
      where: { restaurantId: tenant.restaurantId, isActive: true },
      include: {
        category: { select: { id: true, name: true } },
        branchStocks: {
          where: { branchId, restaurantId: tenant.restaurantId },
          take: 1,
        },
      },
      orderBy: [{ name: 'asc' }],
    });

    return items.map((item) => {
      const stock = item.branchStocks[0];
      const currentQuantity = stock
        ? new Prisma.Decimal(stock.currentQuantity)
        : new Prisma.Decimal(0);
      const reorderLevel = stock
        ? new Prisma.Decimal(stock.reorderLevel)
        : new Prisma.Decimal(item.defaultReorderLevel);
      const isLowStock =
        reorderLevel.gt(0) && currentQuantity.lte(reorderLevel);

      return {
        inventoryItemId: item.id,
        name: item.name,
        sku: item.sku,
        unit: item.unit,
        category: item.category,
        currentQuantity: currentQuantity.toFixed(3),
        reorderLevel: reorderLevel.toFixed(3),
        lastUnitCost: stock?.lastUnitCost ? stock.lastUnitCost.toFixed(2) : null,
        isLowStock,
        lowStockAlertActive: stock?.lowStockAlertActive ?? false,
        lastLowStockAlertAt: stock?.lastLowStockAlertAt ?? null,
      };
    });
  }

  async getLowStockItems(tenant: TenantContext) {
    const all = await this.getBranchStock(tenant);
    return all.filter((entry) => entry.isLowStock);
  }

  async updateBranchReorderLevel(
    tenant: TenantContext,
    inventoryItemId: string,
    actorUserId: string,
    dto: UpdateReorderLevelDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    const item = await this.prisma.inventoryItem.findFirst({
      where: { id: inventoryItemId, restaurantId: tenant.restaurantId },
      select: { id: true, unit: true },
    });
    if (!item) {
      throw new NotFoundException('Inventory item not found');
    }

    const level = new Prisma.Decimal(dto.reorderLevel.toFixed(3));
    const stock = await this.prisma.branchInventoryStock.upsert({
      where: {
        branchId_inventoryItemId: {
          branchId,
          inventoryItemId,
        },
      },
      create: {
        restaurantId: tenant.restaurantId,
        branchId,
        inventoryItemId,
        currentQuantity: new Prisma.Decimal(0),
        reorderLevel: level,
      },
      update: {
        reorderLevel: level,
      },
    });

    await this.auditService.record({
      restaurantId: tenant.restaurantId,
      branchId,
      actorUserId,
      action: 'INVENTORY_REORDER_LEVEL_UPDATED',
      entityType: 'BranchInventoryStock',
      entityId: stock.id,
      metadata: {
        inventoryItemId,
        reorderLevel: level.toFixed(3),
      },
      ipAddress,
    });

    return stock;
  }

  async adjustStock(
    tenant: TenantContext,
    actorUserId: string,
    dto: StockAdjustmentDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    const item = await this.prisma.inventoryItem.findFirst({
      where: { id: dto.inventoryItemId, restaurantId: tenant.restaurantId },
      select: { id: true, name: true, unit: true },
    });
    if (!item) {
      throw new NotFoundException('Inventory item not found');
    }

    if (dto.quantity === 0) {
      throw new BadRequestException('Adjustment quantity must not be zero');
    }

    const sourceUnit = dto.unit ?? item.unit;
    let delta = convertQuantity(dto.quantity, sourceUnit, item.unit);
    if (dto.movementType === StockMovementType.WASTAGE) {
      delta = delta.abs().neg();
    } else if (dto.movementType === StockMovementType.OPENING_STOCK && delta.lt(0)) {
      throw new BadRequestException('Opening stock quantity cannot be negative');
    }

    const txResult = await this.prisma.$transaction(async (tx) => {
      const mutation = await this.applyBranchStockDeltasTx(tx, {
        restaurantId: tenant.restaurantId,
        branchId,
        actorUserId,
        movementType: dto.movementType,
        deltas: [{ inventoryItemId: item.id, deltaInStockUnit: delta }],
        reason: dto.reason.trim(),
        allowNegative: Boolean(dto.allowNegativeOverride),
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action:
            dto.movementType === StockMovementType.WASTAGE
              ? 'INVENTORY_WASTAGE_RECORDED'
              : 'INVENTORY_STOCK_ADJUSTED',
          entityType: 'StockMovement',
          entityId: mutation.movements[0]?.id ?? item.id,
          metadata: {
            inventoryItemId: item.id,
            movementType: dto.movementType,
            delta: delta.toFixed(3),
            reason: dto.reason.trim(),
            allowNegativeOverride: Boolean(dto.allowNegativeOverride),
          },
          ipAddress,
        },
        tx,
      );

      return mutation;
    });

    await this.dispatchLowStockNotifications(txResult.alerts);

    return {
      movement: txResult.movements[0],
      stock: txResult.updatedStocks[0],
      soldOutMenuItemIds: txResult.soldOutMenuItemIds,
      restockedMenuItemIds: txResult.restockedMenuItemIds,
    };
  }

  async listMovements(tenant: TenantContext, query: ListStockMovementsQueryDto) {
    const branchId = this.requireBranchId(tenant);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 30, 100);
    const skip = (page - 1) * limit;

    const where: Prisma.StockMovementWhereInput = {
      restaurantId: tenant.restaurantId,
      branchId,
      ...(query.inventoryItemId
        ? { inventoryItemId: query.inventoryItemId }
        : {}),
      ...(query.movementType ? { movementType: query.movementType } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.stockMovement.findMany({
        where,
        include: {
          inventoryItem: { select: { id: true, name: true, unit: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.stockMovement.count({ where }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // --------------------------------
  // PURCHASE ORDERS & RECEIPTS
  // --------------------------------

  async listPurchaseOrders(tenant: TenantContext) {
    const branchId = this.requireBranchId(tenant);
    return this.prisma.purchaseOrder.findMany({
      where: { restaurantId: tenant.restaurantId, branchId },
      select: PURCHASE_ORDER_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async createPurchaseOrder(
    tenant: TenantContext,
    actorUserId: string,
    dto: CreatePurchaseOrderDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    const restaurantId = tenant.restaurantId;

    if (dto.idempotencyKey?.trim()) {
      const existing = await this.prisma.purchaseOrder.findUnique({
        where: {
          branchId_idempotencyKey: {
            branchId,
            idempotencyKey: dto.idempotencyKey.trim(),
          },
        },
        select: PURCHASE_ORDER_SELECT,
      });
      if (existing) {
        return existing;
      }
    }

    if (dto.supplierId) {
      const supplier = await this.prisma.supplier.findFirst({
        where: { id: dto.supplierId, restaurantId },
        select: { id: true },
      });
      if (!supplier) {
        throw new NotFoundException('Supplier not found in this restaurant');
      }
    }

    const itemIds = [...new Set(dto.items.map((i) => i.inventoryItemId))];
    if (itemIds.length !== dto.items.length) {
      throw new BadRequestException(
        'Duplicate ingredients are not allowed in a single purchase order',
      );
    }

    const invItems = await this.prisma.inventoryItem.findMany({
      where: { id: { in: itemIds }, restaurantId },
      select: { id: true, name: true, unit: true },
    });
    if (invItems.length !== itemIds.length) {
      throw new NotFoundException(
        'One or more inventory items do not belong to this restaurant',
      );
    }
    const invMap = new Map(invItems.map((i) => [i.id, i]));

    let totalCost = new Prisma.Decimal(0);
    const preparedItems = dto.items.map((entry) => {
      const inv = invMap.get(entry.inventoryItemId)!;
      const unit = entry.unit ?? inv.unit;
      assertUnitsCompatible(unit, inv.unit, inv.name);
      const qty = new Prisma.Decimal(entry.quantity.toFixed(3));
      const unitCost = new Prisma.Decimal(entry.unitCost.toFixed(2));
      const lineTotal = qty.mul(unitCost).toDecimalPlaces(2);
      totalCost = totalCost.add(lineTotal);
      return {
        inventoryItemId: entry.inventoryItemId,
        stockUnit: inv.unit,
        quantity: qty,
        unit,
        unitCost,
        lineTotal,
        deltaInStockUnit: convertQuantity(qty, unit, inv.unit),
      };
    });

    const receiveNow = dto.receiveImmediately ?? true;

    const txResult = await this.prisma.$transaction(async (tx) => {
      const created = await tx.purchaseOrder.create({
        data: {
          restaurantId,
          branchId,
          supplierId: dto.supplierId ?? null,
          createdByUserId: actorUserId,
          idempotencyKey: dto.idempotencyKey?.trim() || null,
          invoiceNumber: dto.invoiceNumber?.trim() || null,
          status: receiveNow
            ? PurchaseOrderStatus.RECEIVED
            : PurchaseOrderStatus.DRAFT,
          notes: dto.notes?.trim() || null,
          totalCost,
          ...(receiveNow
            ? { receivedAt: new Date(), receivedByUserId: actorUserId }
            : {}),
        },
        select: { id: true },
      });

      await tx.purchaseOrderItem.createMany({
        data: preparedItems.map((p) => ({
          restaurantId,
          purchaseOrderId: created.id,
          inventoryItemId: p.inventoryItemId,
          quantity: p.quantity,
          unit: p.unit,
          unitCost: p.unitCost,
          lineTotal: p.lineTotal,
        })),
      });

      if (receiveNow) {
        const unitCostMap = new Map(
          preparedItems.map((p) => [p.inventoryItemId, p.unitCost]),
        );
        await this.applyBranchStockDeltasTx(tx, {
          restaurantId,
          branchId,
          actorUserId,
          movementType: StockMovementType.PURCHASE_RECEIPT,
          deltas: preparedItems.map((p) => ({
            inventoryItemId: p.inventoryItemId,
            deltaInStockUnit: p.deltaInStockUnit,
          })),
          purchaseOrderId: created.id,
          referenceNumber: dto.invoiceNumber?.trim() || undefined,
          reason: `Purchase order received${dto.invoiceNumber ? ` (${dto.invoiceNumber.trim()})` : ''}`,
          unitCostByItemId: unitCostMap,
        });
      }

      await this.auditService.record(
        {
          restaurantId,
          branchId,
          actorUserId,
          action: receiveNow
            ? 'PURCHASE_ORDER_RECEIVED'
            : 'PURCHASE_ORDER_CREATED',
          entityType: 'PurchaseOrder',
          entityId: created.id,
          metadata: {
            totalCost: totalCost.toFixed(2),
            itemCount: preparedItems.length,
            received: receiveNow,
          },
          ipAddress,
        },
        tx,
      );

      return tx.purchaseOrder.findUniqueOrThrow({
        where: { id: created.id },
        select: PURCHASE_ORDER_SELECT,
      });
    });

    return txResult;
  }

  async receivePurchaseOrder(
    tenant: TenantContext,
    purchaseOrderId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    return this.prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findFirst({
        where: {
          id: purchaseOrderId,
          branchId,
          restaurantId: tenant.restaurantId,
        },
        include: {
          items: {
            include: {
              inventoryItem: { select: { id: true, unit: true } },
            },
          },
        },
      });
      if (!po) {
        throw new NotFoundException('Purchase order not found in this branch');
      }
      if (po.status === PurchaseOrderStatus.RECEIVED) {
        throw new ConflictException('Purchase order is already received');
      }
      if (po.status === PurchaseOrderStatus.CANCELLED) {
        throw new BadRequestException('Cancelled purchase order cannot be received');
      }

      const unitCostMap = new Map(
        po.items.map((item) => [item.inventoryItemId, item.unitCost]),
      );

      await this.applyBranchStockDeltasTx(tx, {
        restaurantId: tenant.restaurantId,
        branchId,
        actorUserId,
        movementType: StockMovementType.PURCHASE_RECEIPT,
        deltas: po.items.map((item) => ({
          inventoryItemId: item.inventoryItemId,
          deltaInStockUnit: convertQuantity(
            item.quantity,
            item.unit,
            item.inventoryItem.unit,
          ),
        })),
        purchaseOrderId: po.id,
        referenceNumber: po.invoiceNumber ?? undefined,
        reason: `Purchase order ${po.invoiceNumber ?? po.id} received`,
        unitCostByItemId: unitCostMap,
      });

      const updated = await tx.purchaseOrder.update({
        where: { id: po.id },
        data: {
          status: PurchaseOrderStatus.RECEIVED,
          receivedAt: new Date(),
          receivedByUserId: actorUserId,
        },
        select: PURCHASE_ORDER_SELECT,
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'PURCHASE_ORDER_RECEIVED',
          entityType: 'PurchaseOrder',
          entityId: po.id,
          ipAddress,
        },
        tx,
      );

      return updated;
    });
  }

  // --------------------------------
  // CONCURRENCY-SAFE ORDER DEDUCTIONS & REVERSALS
  // --------------------------------

  async deductForOrderTx(
    tx: Prisma.TransactionClient,
    params: {
      restaurantId: string;
      branchId: string;
      orderId: string;
      orderNumber: string;
      actorUserId?: string;
      lines: Array<{
        menuItemId: string;
        variantId: string | null;
        quantity: number;
      }>;
      reason?: string;
    },
  ): Promise<OrderStockMutationResult> {
    if (params.lines.length === 0) {
      return {
        applied: false,
        alerts: [],
        soldOutMenuItemIds: [],
        restockedMenuItemIds: [],
      };
    }

    const settings = await this.getPolicyTx(tx, params.restaurantId);
    if (settings.stockShortagePolicy === StockShortagePolicy.DISABLED) {
      return {
        applied: false,
        alerts: [],
        soldOutMenuItemIds: [],
        restockedMenuItemIds: [],
      };
    }

    const menuItemIds = [...new Set(params.lines.map((l) => l.menuItemId))];
    const recipes = await tx.recipe.findMany({
      where: {
        restaurantId: params.restaurantId,
        menuItemId: { in: menuItemIds },
        isActive: true,
      },
      include: {
        items: {
          include: {
            inventoryItem: { select: { id: true, name: true, unit: true } },
          },
        },
      },
    });

    if (recipes.length === 0) {
      return {
        applied: false,
        alerts: [],
        soldOutMenuItemIds: [],
        restockedMenuItemIds: [],
      };
    }

    const recipeDefs: RecipeDefinitionInput[] = recipes.map((r) => ({
      menuItemId: r.menuItemId,
      variantId: r.variantId,
      yieldQuantity: new Prisma.Decimal(r.yieldQuantity),
      items: r.items.map((ri) => ({
        inventoryItemId: ri.inventoryItemId,
        inventoryItemName: ri.inventoryItem.name,
        stockUnit: ri.inventoryItem.unit,
        quantityRequired: new Prisma.Decimal(ri.quantityRequired),
        recipeUnit: ri.unit,
      })),
    }));

    const requirements = calculateOrderIngredientRequirements(
      params.lines,
      recipeDefs,
    );
    if (requirements.length === 0) {
      return {
        applied: false,
        alerts: [],
        soldOutMenuItemIds: [],
        restockedMenuItemIds: [],
      };
    }

    const allowNegative =
      settings.stockShortagePolicy ===
      StockShortagePolicy.ALLOW_NEGATIVE_WITH_ALERT;

    const mutation = await this.applyBranchStockDeltasTx(tx, {
      restaurantId: params.restaurantId,
      branchId: params.branchId,
      actorUserId: params.actorUserId,
      movementType: StockMovementType.ORDER_DEDUCTION,
      deltas: requirements.map((req) => ({
        inventoryItemId: req.inventoryItemId,
        deltaInStockUnit: req.requiredQuantity.neg(),
      })),
      orderId: params.orderId,
      referenceNumber: params.orderNumber,
      reason: params.reason ?? `Stock deducted for order ${params.orderNumber}`,
      allowNegative,
      autoMarkSoldOutOnLowStock: settings.autoMarkSoldOutOnLowStock,
    });

    if (mutation.negativeOverrides.length > 0) {
      await this.auditService.record(
        {
          restaurantId: params.restaurantId,
          branchId: params.branchId,
          actorUserId: params.actorUserId,
          action: 'NEGATIVE_STOCK_OVERRIDE',
          entityType: 'Order',
          entityId: params.orderId,
          metadata: {
            orderNumber: params.orderNumber,
            items: mutation.negativeOverrides,
          },
        },
        tx,
      );
    }

    return {
      applied: true,
      alerts: mutation.alerts,
      soldOutMenuItemIds: mutation.soldOutMenuItemIds,
      restockedMenuItemIds: mutation.restockedMenuItemIds,
    };
  }

  async reverseForOrderTx(
    tx: Prisma.TransactionClient,
    params: {
      restaurantId: string;
      branchId: string;
      orderId: string;
      orderNumber: string;
      previousOrderStatus: string;
      actorUserId?: string;
      reason?: string;
      forceManual?: boolean;
    },
  ): Promise<OrderStockMutationResult> {
    const settings = await this.getPolicyTx(tx, params.restaurantId);
    if (
      !params.forceManual &&
      !shouldAutoReverseOnCancel(
        settings.cancelStockReversalPolicy,
        params.previousOrderStatus,
      )
    ) {
      return {
        applied: false,
        alerts: [],
        soldOutMenuItemIds: [],
        restockedMenuItemIds: [],
      };
    }

    const priorMovements = await tx.stockMovement.findMany({
      where: {
        restaurantId: params.restaurantId,
        branchId: params.branchId,
        orderId: params.orderId,
        movementType: {
          in: [
            StockMovementType.ORDER_DEDUCTION,
            StockMovementType.ORDER_REVERSAL,
          ],
        },
      },
      select: {
        inventoryItemId: true,
        quantityDelta: true,
      },
    });

    if (priorMovements.length === 0) {
      return {
        applied: false,
        alerts: [],
        soldOutMenuItemIds: [],
        restockedMenuItemIds: [],
      };
    }

    // Net deducted amount: deductions are negative deltas, reversals are positive deltas.
    const netDeltaByItem = new Map<string, Prisma.Decimal>();
    for (const mov of priorMovements) {
      const prev = netDeltaByItem.get(mov.inventoryItemId) ?? new Prisma.Decimal(0);
      netDeltaByItem.set(mov.inventoryItemId, prev.add(mov.quantityDelta));
    }

    const reversalDeltas = Array.from(netDeltaByItem.entries())
      .filter(([, net]) => net.lt(0))
      .map(([inventoryItemId, net]) => ({
        inventoryItemId,
        deltaInStockUnit: net.neg().toDecimalPlaces(3),
      }));

    if (reversalDeltas.length === 0) {
      return {
        applied: false,
        alerts: [],
        soldOutMenuItemIds: [],
        restockedMenuItemIds: [],
      };
    }

    const mutation = await this.applyBranchStockDeltasTx(tx, {
      restaurantId: params.restaurantId,
      branchId: params.branchId,
      actorUserId: params.actorUserId,
      movementType: StockMovementType.ORDER_REVERSAL,
      deltas: reversalDeltas,
      orderId: params.orderId,
      referenceNumber: params.orderNumber,
      reason:
        params.reason ??
        `Stock reversed for cancelled order ${params.orderNumber}`,
      autoMarkSoldOutOnLowStock: settings.autoMarkSoldOutOnLowStock,
    });

    await this.auditService.record(
      {
        restaurantId: params.restaurantId,
        branchId: params.branchId,
        actorUserId: params.actorUserId,
        action: 'ORDER_STOCK_REVERSED',
        entityType: 'Order',
        entityId: params.orderId,
        metadata: {
          orderNumber: params.orderNumber,
          reversedCount: reversalDeltas.length,
        },
      },
      tx,
    );

    return {
      applied: true,
      alerts: [],
      soldOutMenuItemIds: mutation.soldOutMenuItemIds,
      restockedMenuItemIds: mutation.restockedMenuItemIds,
    };
  }

  async reverseOrderStockManually(
    tenant: TenantContext,
    orderId: string,
    actorUserId: string,
    reason?: string,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    const txResult = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, branchId, restaurantId: tenant.restaurantId },
        select: { id: true, orderNumber: true, status: true },
      });
      if (!order) {
        throw new NotFoundException('Order not found in this branch');
      }
      if (order.status !== 'CANCELLED' && order.status !== 'REJECTED') {
        throw new BadRequestException(
          'Manual stock reversal is only allowed for cancelled or rejected orders',
        );
      }

      const result = await this.reverseForOrderTx(tx, {
        restaurantId: tenant.restaurantId,
        branchId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        previousOrderStatus: order.status,
        actorUserId,
        reason: reason?.trim() || `Manual staff reversal for ${order.orderNumber}`,
        forceManual: true,
      });

      if (result.applied) {
        await this.auditService.record(
          {
            restaurantId: tenant.restaurantId,
            branchId,
            actorUserId,
            action: 'MANUAL_ORDER_STOCK_REVERSAL',
            entityType: 'Order',
            entityId: order.id,
            metadata: { orderNumber: order.orderNumber },
            ipAddress,
          },
          tx,
        );
      }

      return result;
    });

    return txResult;
  }

  async dispatchLowStockNotifications(
    alerts: readonly LowStockNotificationPayload[],
  ): Promise<void> {
    if (!alerts.length) return;
    for (const alert of alerts) {
      await this.auditService.record({
        restaurantId: alert.restaurantId,
        branchId: alert.branchId,
        action: 'LOW_STOCK_ALERT_TRIGGERED',
        entityType: 'InventoryItem',
        entityId: alert.inventoryItemId,
        metadata: {
          itemName: alert.itemName,
          quantity: alert.quantity,
          reorderLevel: alert.reorderLevel,
          unit: alert.unit,
        },
      });
      await this.notificationsService?.triggerLowStockAlert(alert);
    }
  }

  // --------------------------------
  // CORE CONCURRENCY-SAFE LEDGER MUTATOR
  // --------------------------------

  private async applyBranchStockDeltasTx(
    tx: Prisma.TransactionClient,
    params: {
      restaurantId: string;
      branchId: string;
      actorUserId?: string;
      movementType: StockMovementType;
      deltas: Array<{
        inventoryItemId: string;
        deltaInStockUnit: Prisma.Decimal;
      }>;
      orderId?: string;
      purchaseOrderId?: string;
      referenceNumber?: string;
      reason?: string;
      allowNegative?: boolean;
      autoMarkSoldOutOnLowStock?: boolean;
      unitCostByItemId?: Map<string, Prisma.Decimal>;
    },
  ) {
    const mergedMap = new Map<string, Prisma.Decimal>();
    for (const d of params.deltas) {
      const existing = mergedMap.get(d.inventoryItemId) ?? new Prisma.Decimal(0);
      mergedMap.set(
        d.inventoryItemId,
        existing.add(d.deltaInStockUnit).toDecimalPlaces(3),
      );
    }

    const sortedItemIds = Array.from(mergedMap.keys()).sort((a, b) =>
      a.localeCompare(b),
    );
    if (sortedItemIds.length === 0) {
      return {
        movements: [],
        updatedStocks: [],
        alerts: [] as LowStockNotificationPayload[],
        negativeOverrides: [] as Array<{
          inventoryItemId: string;
          name: string;
          balanceAfter: string;
        }>,
        soldOutMenuItemIds: [] as string[],
        restockedMenuItemIds: [] as string[],
      };
    }

    const items = await tx.inventoryItem.findMany({
      where: {
        id: { in: sortedItemIds },
        restaurantId: params.restaurantId,
      },
      select: {
        id: true,
        name: true,
        unit: true,
        defaultReorderLevel: true,
      },
    });
    if (items.length !== sortedItemIds.length) {
      throw new NotFoundException(
        'One or more inventory items do not belong to this restaurant',
      );
    }
    const itemMap = new Map(items.map((i) => [i.id, i]));

    // Ensure stock row exists before acquiring deterministic FOR UPDATE locks
    await tx.branchInventoryStock.createMany({
      data: sortedItemIds.map((inventoryItemId) => ({
        restaurantId: params.restaurantId,
        branchId: params.branchId,
        inventoryItemId,
        currentQuantity: new Prisma.Decimal(0),
        reorderLevel: new Prisma.Decimal(
          itemMap.get(inventoryItemId)!.defaultReorderLevel,
        ),
      })),
      skipDuplicates: true,
    });

    const lockedRows = await tx.$queryRaw<
      Array<{
        id: string;
        inventoryItemId: string;
        currentQuantity: string | Prisma.Decimal;
        reorderLevel: string | Prisma.Decimal;
        lowStockAlertActive: boolean;
      }>
    >(Prisma.sql`
      SELECT "id", "inventoryItemId", "currentQuantity", "reorderLevel", "lowStockAlertActive"
      FROM "branch_inventory_stocks"
      WHERE "branchId" = ${params.branchId}::uuid
        AND "restaurantId" = ${params.restaurantId}::uuid
        AND "inventoryItemId" IN (${Prisma.join(sortedItemIds.map((id) => Prisma.sql`${id}::uuid`))})
      ORDER BY "inventoryItemId" ASC
      FOR UPDATE
    `);

    const lockedMap = new Map(lockedRows.map((r) => [r.inventoryItemId, r]));
    const branchInfo = await tx.branch.findUnique({
      where: { id: params.branchId },
      select: { name: true },
    });

    const now = new Date();
    const movements = [];
    const updatedStocks = [];
    const alerts: LowStockNotificationPayload[] = [];
    const negativeOverrides: Array<{
      inventoryItemId: string;
      name: string;
      balanceAfter: string;
    }> = [];

    for (const inventoryItemId of sortedItemIds) {
      const delta = mergedMap.get(inventoryItemId)!;
      const item = itemMap.get(inventoryItemId)!;
      const locked = lockedMap.get(inventoryItemId);
      if (!locked) {
        throw new NotFoundException(
          `Branch stock row missing for inventory item ${inventoryItemId}`,
        );
      }

      const balanceBefore = new Prisma.Decimal(String(locked.currentQuantity));
      const balanceAfter = balanceBefore.add(delta).toDecimalPlaces(3);
      const reorderLevel = new Prisma.Decimal(String(locked.reorderLevel));

      let isNegativeOverride = false;
      if (delta.lt(0) && balanceAfter.lt(0)) {
        if (!params.allowNegative) {
          throw new ConflictException(
            `Insufficient stock for ${item.name}: available ${balanceBefore.toFixed(3)} ${item.unit}, required ${delta.abs().toFixed(3)} ${item.unit}`,
          );
        }
        isNegativeOverride = true;
        negativeOverrides.push({
          inventoryItemId: item.id,
          name: item.name,
          balanceAfter: balanceAfter.toFixed(3),
        });
      }

      let nextLowAlertActive = locked.lowStockAlertActive;
      let nextAlertAt: Date | undefined;
      if (reorderLevel.gt(0) && balanceAfter.lte(reorderLevel)) {
        if (!locked.lowStockAlertActive) {
          nextLowAlertActive = true;
          nextAlertAt = now;
          alerts.push({
            restaurantId: params.restaurantId,
            branchId: params.branchId,
            branchName: branchInfo?.name ?? 'Branch',
            inventoryItemId: item.id,
            itemName: item.name,
            quantity: balanceAfter.toFixed(3),
            reorderLevel: reorderLevel.toFixed(3),
            unit: item.unit,
            dedupKey: `${params.branchId}_${item.id}_${now.getTime()}`,
          });
        }
      } else if (balanceAfter.gt(reorderLevel) && locked.lowStockAlertActive) {
        nextLowAlertActive = false;
      }

      const newUnitCost = params.unitCostByItemId?.get(inventoryItemId);

      const updatedStock = await tx.branchInventoryStock.update({
        where: { id: locked.id },
        data: {
          currentQuantity: balanceAfter,
          lowStockAlertActive: nextLowAlertActive,
          ...(nextAlertAt ? { lastLowStockAlertAt: nextAlertAt } : {}),
          ...(newUnitCost !== undefined ? { lastUnitCost: newUnitCost } : {}),
        },
      });
      updatedStocks.push(updatedStock);

      const movement = await tx.stockMovement.create({
        data: {
          restaurantId: params.restaurantId,
          branchId: params.branchId,
          inventoryItemId,
          orderId: params.orderId ?? null,
          purchaseOrderId: params.purchaseOrderId ?? null,
          actorUserId: params.actorUserId ?? null,
          movementType: params.movementType,
          quantityDelta: delta,
          unit: item.unit,
          balanceBefore,
          balanceAfter,
          isNegativeOverride,
          referenceNumber: params.referenceNumber ?? null,
          reason: params.reason ?? null,
        },
      });
      movements.push(movement);
    }

    let autoMarkSoldOut = params.autoMarkSoldOutOnLowStock;
    if (autoMarkSoldOut === undefined) {
      const policy = await this.getPolicyTx(tx, params.restaurantId);
      autoMarkSoldOut = policy.autoMarkSoldOutOnLowStock;
    }

    let soldOutMenuItemIds: string[] = [];
    let restockedMenuItemIds: string[] = [];
    if (autoMarkSoldOut) {
      const syncResult = await this.syncMenuItemsSoldOutTx(
        tx,
        params.restaurantId,
        params.branchId,
        sortedItemIds,
      );
      soldOutMenuItemIds = syncResult.soldOutMenuItemIds;
      restockedMenuItemIds = syncResult.restockedMenuItemIds;
    }

    return {
      movements,
      updatedStocks,
      alerts,
      negativeOverrides,
      soldOutMenuItemIds,
      restockedMenuItemIds,
    };
  }

  private async syncMenuItemsSoldOutTx(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    branchId: string,
    affectedInventoryItemIds: readonly string[],
  ): Promise<{
    soldOutMenuItemIds: string[];
    restockedMenuItemIds: string[];
  }> {
    const matchingRecipes = await tx.recipe.findMany({
      where: {
        restaurantId,
        isActive: true,
        items: {
          some: { inventoryItemId: { in: [...affectedInventoryItemIds] } },
        },
      },
      select: { menuItemId: true },
    });

    const affectedMenuItemIds = [
      ...new Set(matchingRecipes.map((r) => r.menuItemId)),
    ];
    if (affectedMenuItemIds.length === 0) {
      return { soldOutMenuItemIds: [], restockedMenuItemIds: [] };
    }

    const fullRecipes = await tx.recipe.findMany({
      where: {
        restaurantId,
        menuItemId: { in: affectedMenuItemIds },
        isActive: true,
      },
      include: {
        items: {
          include: {
            inventoryItem: { select: { id: true, name: true, unit: true } },
          },
        },
      },
    });

    const allRequiredItemIds = [
      ...new Set(
        fullRecipes.flatMap((r) => r.items.map((ri) => ri.inventoryItemId)),
      ),
    ];

    const branchStocks = await tx.branchInventoryStock.findMany({
      where: {
        restaurantId,
        branchId,
        inventoryItemId: { in: allRequiredItemIds },
      },
      select: { inventoryItemId: true, currentQuantity: true },
    });
    const stockMap = new Map(
      branchStocks.map((s) => [
        s.inventoryItemId,
        new Prisma.Decimal(s.currentQuantity),
      ]),
    );

    const existingAvailabilities =
      await tx.menuItemBranchAvailability.findMany({
        where: {
          restaurantId,
          branchId,
          menuItemId: { in: affectedMenuItemIds },
        },
      });
    const availMap = new Map(
      existingAvailabilities.map((a) => [a.menuItemId, a]),
    );

    const soldOutMenuItemIds: string[] = [];
    const restockedMenuItemIds: string[] = [];

    for (const menuItemId of affectedMenuItemIds) {
      const recipesForDish = fullRecipes
        .filter((r) => r.menuItemId === menuItemId)
        .map<RecipeDefinitionInput>((r) => ({
          menuItemId: r.menuItemId,
          variantId: r.variantId,
          yieldQuantity: new Prisma.Decimal(r.yieldQuantity),
          items: r.items.map((ri) => ({
            inventoryItemId: ri.inventoryItemId,
            inventoryItemName: ri.inventoryItem.name,
            stockUnit: ri.inventoryItem.unit,
            quantityRequired: new Prisma.Decimal(ri.quantityRequired),
            recipeUnit: ri.unit,
          })),
        }));

      if (recipesForDish.length === 0) continue;

      const defaultRecipe = recipesForDish.find((r) => !r.variantId);
      const canFulfill = defaultRecipe
        ? canFulfillSinglePortion(defaultRecipe, stockMap)
        : recipesForDish.some((r) => canFulfillSinglePortion(r, stockMap));

      const currentAvail = availMap.get(menuItemId);

      if (!canFulfill) {
        if (!currentAvail) {
          await tx.menuItemBranchAvailability.create({
            data: {
              restaurantId,
              branchId,
              menuItemId,
              isAvailable: true,
              isSoldOut: true,
              autoSoldOutByInventory: true,
            },
          });
          soldOutMenuItemIds.push(menuItemId);
        } else if (!currentAvail.isSoldOut) {
          await tx.menuItemBranchAvailability.update({
            where: { id: currentAvail.id },
            data: {
              isSoldOut: true,
              autoSoldOutByInventory: true,
            },
          });
          soldOutMenuItemIds.push(menuItemId);
        }
      } else if (
        currentAvail?.isSoldOut &&
        currentAvail.autoSoldOutByInventory
      ) {
        await tx.menuItemBranchAvailability.update({
          where: { id: currentAvail.id },
          data: {
            isSoldOut: false,
            autoSoldOutByInventory: false,
          },
        });
        restockedMenuItemIds.push(menuItemId);
      }
    }

    return { soldOutMenuItemIds, restockedMenuItemIds };
  }

  private async getPolicyTx(
    tx: Prisma.TransactionClient,
    restaurantId: string,
  ) {
    const settings = await tx.restaurantSettings.findUnique({
      where: { restaurantId },
      select: {
        stockShortagePolicy: true,
        cancelStockReversalPolicy: true,
        autoMarkSoldOutOnLowStock: true,
      },
    });
    return (
      settings ?? {
        stockShortagePolicy: StockShortagePolicy.BLOCK_ORDER_ACCEPTANCE,
        cancelStockReversalPolicy: StockReversalPolicy.ALWAYS_REVERSE,
        autoMarkSoldOutOnLowStock: true,
      }
    );
  }

  private async assertCategoryInRestaurant(
    restaurantId: string,
    categoryId: string,
  ): Promise<void> {
    const category = await this.prisma.inventoryCategory.findFirst({
      where: { id: categoryId, restaurantId },
      select: { id: true },
    });
    if (!category) {
      throw new NotFoundException(
        'Inventory category not found in this restaurant',
      );
    }
  }

  private requireBranchId(tenant: TenantContext): string {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is required');
    }
    return tenant.branchId;
  }

  private handleUniqueError(error: unknown, message: string): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(message);
    }
    throw error;
  }
}
