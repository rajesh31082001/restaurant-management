import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BranchStatus,
  Prisma,
  RestaurantStatus,
} from '../../generated/prisma/client.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import type {
  AddonInputDto,
  AdminMenuItemsQueryDto,
  CreateCategoryDto,
  CreateMenuDto,
  CreateMenuItemDto,
  ImageInputDto,
  PublicBranchMenuQueryDto,
  SetItemAllergensDto,
  UpdateAddonDto,
  UpdateCategoryDto,
  UpdateMenuDto,
  UpdateMenuItemDto,
  UpdateVariantDto,
  UpsertBranchItemAvailabilityDto,
  VariantInputDto,
} from './dto/menu.dto.js';
import {
  MENU_ITEM_FULL_SELECT,
  formatMoney,
  serializeMenuItem,
} from './menu.mapper.js';
import { MULTI_CUISINE_MENU_TEMPLATE } from './multi-cuisine-template.js';

export interface OrderableSelectionInput {
  menuItemId: string;
  variantId?: string;
  addons?: { addonId: string; quantity: number }[];
}

export interface ValidatedOrderItemPrice {
  menuItemId: string;
  itemName: string;
  variantId: string | null;
  variantName: string | null;
  unitPrice: Prisma.Decimal;
  addons: {
    addonId: string;
    name: string;
    unitPrice: Prisma.Decimal;
    quantity: number;
  }[];
}

@Injectable()
export class MenuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // --------------------------------
  // MENUS & PUBLISHING
  // --------------------------------

  async listMenus(restaurantId: string) {
    return this.prisma.menu.findMany({
      where: { restaurantId },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        restaurantId: true,
        name: true,
        description: true,
        isDefault: true,
        isPublished: true,
        publishedAt: true,
        displayOrder: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { categories: true } },
      },
    });
  }

  async createMenu(
    restaurantId: string,
    actorUserId: string,
    dto: CreateMenuDto,
    ipAddress?: string,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (dto.isDefault) {
          await tx.menu.updateMany({
            where: { restaurantId, isDefault: true },
            data: { isDefault: false },
          });
        }

        const menu = await tx.menu.create({
          data: {
            restaurantId,
            name: dto.name.trim(),
            description: dto.description?.trim() || null,
            isDefault: dto.isDefault ?? false,
            displayOrder: dto.displayOrder ?? 0,
          },
        });

        await this.auditService.record(
          {
            restaurantId,
            actorUserId,
            action: 'MENU_CREATED',
            entityType: 'Menu',
            entityId: menu.id,
            metadata: { name: menu.name },
            ipAddress,
          },
          tx,
        );

        return menu;
      });
    } catch (error) {
      this.handleUniqueError(error, 'Menu with that name already exists');
    }
  }

  async updateMenu(
    restaurantId: string,
    menuId: string,
    actorUserId: string,
    dto: UpdateMenuDto,
    ipAddress?: string,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.menu.findFirst({
          where: { id: menuId, restaurantId },
          select: { id: true },
        });
        if (!existing) {
          throw new NotFoundException('Menu not found');
        }

        if (dto.isDefault) {
          await tx.menu.updateMany({
            where: { restaurantId, isDefault: true, id: { not: menuId } },
            data: { isDefault: false },
          });
        }

        const updated = await tx.menu.update({
          where: { id: menuId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
            ...(dto.description !== undefined
              ? { description: dto.description.trim() }
              : {}),
            ...(dto.isDefault !== undefined
              ? { isDefault: dto.isDefault }
              : {}),
            ...(dto.displayOrder !== undefined
              ? { displayOrder: dto.displayOrder }
              : {}),
          },
        });

        await this.auditService.record(
          {
            restaurantId,
            actorUserId,
            action: 'MENU_UPDATED',
            entityType: 'Menu',
            entityId: menuId,
            ipAddress,
          },
          tx,
        );

        return updated;
      });
    } catch (error) {
      this.handleUniqueError(error, 'Menu with that name already exists');
    }
  }

  async setMenuPublished(
    restaurantId: string,
    menuId: string,
    actorUserId: string,
    isPublished: boolean,
    ipAddress?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.menu.findFirst({
        where: { id: menuId, restaurantId },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundException('Menu not found');
      }

      const updated = await tx.menu.update({
        where: { id: menuId },
        data: {
          isPublished,
          publishedAt: isPublished ? new Date() : null,
        },
      });

      await this.auditService.record(
        {
          restaurantId,
          actorUserId,
          action: isPublished ? 'MENU_PUBLISHED' : 'MENU_UNPUBLISHED',
          entityType: 'Menu',
          entityId: menuId,
          ipAddress,
        },
        tx,
      );

      return updated;
    });
  }

  // --------------------------------
  // CATEGORIES
  // --------------------------------

  async listCategories(restaurantId: string) {
    return this.prisma.menuCategory.findMany({
      where: { restaurantId },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        restaurantId: true,
        menuId: true,
        name: true,
        description: true,
        displayOrder: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { items: true } },
      },
    });
  }

  async createCategory(
    restaurantId: string,
    actorUserId: string,
    dto: CreateCategoryDto,
    ipAddress?: string,
  ) {
    if (dto.menuId) {
      await this.assertMenuInRestaurant(restaurantId, dto.menuId);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const category = await tx.menuCategory.create({
          data: {
            restaurantId,
            menuId: dto.menuId ?? null,
            name: dto.name.trim(),
            description: dto.description?.trim() || null,
            displayOrder: dto.displayOrder ?? 0,
            isActive: dto.isActive ?? true,
          },
        });

        await this.auditService.record(
          {
            restaurantId,
            actorUserId,
            action: 'MENU_CATEGORY_CREATED',
            entityType: 'MenuCategory',
            entityId: category.id,
            metadata: { name: category.name },
            ipAddress,
          },
          tx,
        );

        return category;
      });
    } catch (error) {
      this.handleUniqueError(error, 'Category with that name already exists');
    }
  }

  async updateCategory(
    restaurantId: string,
    categoryId: string,
    actorUserId: string,
    dto: UpdateCategoryDto,
    ipAddress?: string,
  ) {
    if (dto.menuId) {
      await this.assertMenuInRestaurant(restaurantId, dto.menuId);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.menuCategory.findFirst({
          where: { id: categoryId, restaurantId },
          select: { id: true },
        });
        if (!existing) {
          throw new NotFoundException('Menu category not found');
        }

        const updated = await tx.menuCategory.update({
          where: { id: categoryId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
            ...(dto.description !== undefined
              ? { description: dto.description.trim() }
              : {}),
            ...(dto.menuId !== undefined ? { menuId: dto.menuId } : {}),
            ...(dto.displayOrder !== undefined
              ? { displayOrder: dto.displayOrder }
              : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          },
        });

        await this.auditService.record(
          {
            restaurantId,
            actorUserId,
            action: 'MENU_CATEGORY_UPDATED',
            entityType: 'MenuCategory',
            entityId: categoryId,
            ipAddress,
          },
          tx,
        );

        return updated;
      });
    } catch (error) {
      this.handleUniqueError(error, 'Category with that name already exists');
    }
  }

  async deleteCategory(
    restaurantId: string,
    categoryId: string,
    actorUserId: string,
    ipAddress?: string,
  ): Promise<void> {
    await this.assertCategoryInRestaurant(restaurantId, categoryId);

    const itemCount = await this.prisma.menuItem.count({
      where: { restaurantId, categoryId },
    });
    if (itemCount > 0) {
      throw new BadRequestException(
        'Remove all dishes in this category before deleting it',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.menuCategory.delete({
        where: { id: categoryId },
      });

      await this.auditService.record(
        {
          restaurantId,
          actorUserId,
          action: 'MENU_CATEGORY_DELETED',
          entityType: 'MenuCategory',
          entityId: categoryId,
          ipAddress,
        },
        tx,
      );
    });
  }

  // --------------------------------
  // MENU ITEMS
  // --------------------------------

  async listRestaurantItems(
    restaurantId: string,
    query: AdminMenuItemsQueryDto,
  ) {
    const items = await this.prisma.menuItem.findMany({
      where: {
        restaurantId,
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.isPublished !== undefined
          ? { isPublished: query.isPublished }
          : {}),
        ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
        ...(query.dietaryType ? { dietaryType: query.dietaryType } : {}),
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: 'insensitive' } },
                {
                  description: {
                    contains: query.search,
                    mode: 'insensitive',
                  },
                },
              ],
            }
          : {}),
      },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      select: MENU_ITEM_FULL_SELECT,
    });

    return items.map((item) => serializeMenuItem(item));
  }

  async createItem(
    restaurantId: string,
    actorUserId: string,
    dto: CreateMenuItemDto,
    ipAddress?: string,
  ) {
    await this.assertCategoryInRestaurant(restaurantId, dto.categoryId);

    const isPublished = dto.isPublished ?? false;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.menuItem.create({
          data: {
            restaurantId,
            categoryId: dto.categoryId,
            name: dto.name.trim(),
            description: dto.description?.trim() || null,
            basePrice: new Prisma.Decimal(dto.basePrice.toFixed(2)),
            dietaryType: dto.dietaryType,
            spiceLevel: dto.spiceLevel,
            prepTimeMinutes: dto.prepTimeMinutes ?? null,
            isPublished,
            publishedAt: isPublished ? new Date() : null,
            isActive: dto.isActive ?? true,
            displayOrder: dto.displayOrder ?? 0,
          },
          select: { id: true },
        });

        if (dto.variants && dto.variants.length > 0) {
          await tx.menuItemVariant.createMany({
            data: dto.variants.map((v, idx) => ({
              restaurantId,
              menuItemId: created.id,
              name: v.name.trim(),
              price: new Prisma.Decimal(v.price.toFixed(2)),
              isDefault: v.isDefault ?? false,
              isAvailable: v.isAvailable ?? true,
              displayOrder: v.displayOrder ?? idx,
            })),
          });
        }

        if (dto.addons && dto.addons.length > 0) {
          await tx.menuItemAddon.createMany({
            data: dto.addons.map((a, idx) => ({
              restaurantId,
              menuItemId: created.id,
              name: a.name.trim(),
              price: new Prisma.Decimal(a.price.toFixed(2)),
              isAvailable: a.isAvailable ?? true,
              maxQuantity: a.maxQuantity ?? 5,
              displayOrder: a.displayOrder ?? idx,
            })),
          });
        }

        if (dto.images && dto.images.length > 0) {
          await tx.menuItemImage.createMany({
            data: dto.images.map((img, idx) => ({
              restaurantId,
              menuItemId: created.id,
              url: img.url.trim(),
              altText: img.altText?.trim() || null,
              isPrimary: img.isPrimary ?? idx === 0,
              displayOrder: img.displayOrder ?? idx,
            })),
          });
        }

        if (dto.allergens && dto.allergens.length > 0) {
          await tx.menuItemAllergen.createMany({
            data: dto.allergens.map((alg) => ({
              restaurantId,
              menuItemId: created.id,
              allergen: alg.allergen,
              notes: alg.notes?.trim() || null,
            })),
          });
        }

        await this.auditService.record(
          {
            restaurantId,
            actorUserId,
            action: 'MENU_ITEM_CREATED',
            entityType: 'MenuItem',
            entityId: created.id,
            metadata: { name: dto.name.trim(), basePrice: dto.basePrice },
            ipAddress,
          },
          tx,
        );

        const full = await tx.menuItem.findUniqueOrThrow({
          where: { id: created.id },
          select: MENU_ITEM_FULL_SELECT,
        });
        return serializeMenuItem(full);
      });
    } catch (error) {
      this.handleUniqueError(
        error,
        'Duplicate variant, add-on, or allergen entry on menu item',
      );
    }
  }

  async getItem(restaurantId: string, itemId: string) {
    const item = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId },
      select: MENU_ITEM_FULL_SELECT,
    });
    if (!item) {
      throw new NotFoundException('Menu item not found');
    }
    return serializeMenuItem(item);
  }

  async updateItem(
    restaurantId: string,
    itemId: string,
    actorUserId: string,
    dto: UpdateMenuItemDto,
    ipAddress?: string,
  ) {
    if (dto.categoryId) {
      await this.assertCategoryInRestaurant(restaurantId, dto.categoryId);
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.menuItem.findFirst({
        where: { id: itemId, restaurantId },
        select: { id: true, isPublished: true, publishedAt: true },
      });
      if (!existing) {
        throw new NotFoundException('Menu item not found');
      }

      const publishedAt =
        dto.isPublished === undefined
          ? existing.publishedAt
          : dto.isPublished
            ? existing.publishedAt ?? new Date()
            : null;

      const updated = await tx.menuItem.update({
        where: { id: itemId },
        data: {
          ...(dto.categoryId !== undefined
            ? { categoryId: dto.categoryId }
            : {}),
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() }
            : {}),
          ...(dto.basePrice !== undefined
            ? { basePrice: new Prisma.Decimal(dto.basePrice.toFixed(2)) }
            : {}),
          ...(dto.dietaryType !== undefined
            ? { dietaryType: dto.dietaryType }
            : {}),
          ...(dto.spiceLevel !== undefined
            ? { spiceLevel: dto.spiceLevel }
            : {}),
          ...(dto.prepTimeMinutes !== undefined
            ? { prepTimeMinutes: dto.prepTimeMinutes }
            : {}),
          ...(dto.isPublished !== undefined
            ? { isPublished: dto.isPublished, publishedAt }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.displayOrder !== undefined
            ? { displayOrder: dto.displayOrder }
            : {}),
        },
        select: MENU_ITEM_FULL_SELECT,
      });

      await this.auditService.record(
        {
          restaurantId,
          actorUserId,
          action: 'MENU_ITEM_UPDATED',
          entityType: 'MenuItem',
          entityId: itemId,
          metadata: { updatedFields: Object.keys(dto) },
          ipAddress,
        },
        tx,
      );

      return serializeMenuItem(updated);
    });
  }

  async setItemPublished(
    restaurantId: string,
    itemId: string,
    actorUserId: string,
    isPublished: boolean,
    ipAddress?: string,
  ) {
    return this.updateItem(
      restaurantId,
      itemId,
      actorUserId,
      { isPublished },
      ipAddress,
    );
  }

  async deleteItem(
    restaurantId: string,
    itemId: string,
    actorUserId: string,
    ipAddress?: string,
  ): Promise<void> {
    const existing = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId },
      select: { id: true, name: true },
    });
    if (!existing) {
      throw new NotFoundException('Menu item not found in this restaurant');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.menuItem.delete({
        where: { id: itemId },
      });

      await this.auditService.record(
        {
          restaurantId,
          actorUserId,
          action: 'MENU_ITEM_DELETED',
          entityType: 'MenuItem',
          entityId: itemId,
          metadata: { name: existing.name },
          ipAddress,
        },
        tx,
      );
    });
  }

  async applyMultiCuisineTemplate(
    restaurantId: string,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      let menu = await tx.menu.findFirst({
        where: { restaurantId },
        orderBy: [{ isDefault: 'desc' }, { displayOrder: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, name: true, isPublished: true },
      });

      if (!menu) {
        menu = await tx.menu.create({
          data: {
            restaurantId,
            name: 'All-Day Multi-Cuisine Menu',
            description:
              'Complete Indian, Oriental, Continental & Beverage dining menu.',
            isDefault: true,
            isPublished: true,
            displayOrder: 0,
          },
          select: { id: true, name: true, isPublished: true },
        });
      } else if (!menu.isPublished) {
        menu = await tx.menu.update({
          where: { id: menu.id },
          data: { isPublished: true },
          select: { id: true, name: true, isPublished: true },
        });
      }

      const existingCategories = await tx.menuCategory.findMany({
        where: { restaurantId },
        select: { id: true, name: true },
      });
      const categoryByName = new Map(
        existingCategories.map((c) => [c.name.trim().toLowerCase(), c]),
      );

      const existingItems = await tx.menuItem.findMany({
        where: { restaurantId },
        select: { categoryId: true, name: true },
      });
      const existingItemKeys = new Set(
        existingItems.map(
          (i) => `${i.categoryId}:${i.name.trim().toLowerCase()}`,
        ),
      );

      let categoriesCreated = 0;
      let itemsCreated = 0;
      let skippedItems = 0;
      const now = new Date();

      for (const [catIdx, catSpec] of MULTI_CUISINE_MENU_TEMPLATE.entries()) {
        const key = catSpec.name.trim().toLowerCase();
        let category = categoryByName.get(key);
        if (!category) {
          category = await tx.menuCategory.create({
            data: {
              restaurantId,
              menuId: menu.id,
              name: catSpec.name,
              description: catSpec.description,
              displayOrder: existingCategories.length + catIdx,
              isActive: true,
            },
            select: { id: true, name: true },
          });
          categoryByName.set(key, category);
          categoriesCreated += 1;
        }

        for (const [itemIdx, itemSpec] of catSpec.items.entries()) {
          const itemKey = `${category.id}:${itemSpec.name.trim().toLowerCase()}`;
          if (existingItemKeys.has(itemKey)) {
            skippedItems += 1;
            continue;
          }

          await tx.menuItem.create({
            data: {
              restaurantId,
              categoryId: category.id,
              name: itemSpec.name,
              description: itemSpec.description,
              basePrice: new Prisma.Decimal(itemSpec.basePrice.toFixed(2)),
              dietaryType: itemSpec.dietaryType,
              spiceLevel: itemSpec.spiceLevel,
              prepTimeMinutes: itemSpec.prepTimeMinutes,
              isPublished: true,
              publishedAt: now,
              isActive: true,
              displayOrder: itemIdx,
              ...(itemSpec.variants?.length
                ? {
                    variants: {
                      create: itemSpec.variants.map((v, vIdx) => ({
                        name: v.name,
                        price: new Prisma.Decimal(v.price.toFixed(2)),
                        isDefault: v.isDefault ?? vIdx === 0,
                        isAvailable: true,
                        displayOrder: vIdx,
                      })),
                    },
                  }
                : {}),
              ...(itemSpec.addons?.length
                ? {
                    addons: {
                      create: itemSpec.addons.map((a, aIdx) => ({
                        name: a.name,
                        price: new Prisma.Decimal(a.price.toFixed(2)),
                        isAvailable: true,
                        maxQuantity: 5,
                        displayOrder: aIdx,
                      })),
                    },
                  }
                : {}),
              ...(itemSpec.allergens?.length
                ? {
                    allergens: {
                      create: itemSpec.allergens.map((allergen) => ({
                        allergen,
                      })),
                    },
                  }
                : {}),
            },
          });

          existingItemKeys.add(itemKey);
          itemsCreated += 1;
        }
      }

      await this.auditService.record(
        {
          restaurantId,
          actorUserId,
          action: 'MULTI_CUISINE_MENU_APPLIED',
          entityType: 'Menu',
          entityId: menu.id,
          metadata: { categoriesCreated, itemsCreated, skippedItems },
          ipAddress,
        },
        tx,
      );

      return {
        menuId: menu.id,
        menuName: menu.name,
        categoriesCreated,
        itemsCreated,
        skippedItems,
      };
    });

    return result;
  }

  // --------------------------------
  // VARIANTS, ADD-ONS, IMAGES, ALLERGENS
  // --------------------------------

  async addVariant(
    restaurantId: string,
    itemId: string,
    dto: VariantInputDto,
  ) {
    await this.assertItemInRestaurant(restaurantId, itemId);
    try {
      const created = await this.prisma.menuItemVariant.create({
        data: {
          restaurantId,
          menuItemId: itemId,
          name: dto.name.trim(),
          price: new Prisma.Decimal(dto.price.toFixed(2)),
          isDefault: dto.isDefault ?? false,
          isAvailable: dto.isAvailable ?? true,
          displayOrder: dto.displayOrder ?? 0,
        },
      });
      return { ...created, price: formatMoney(created.price) };
    } catch (error) {
      this.handleUniqueError(
        error,
        'Variant with that name already exists on this item',
      );
    }
  }

  async updateVariant(
    restaurantId: string,
    itemId: string,
    variantId: string,
    dto: UpdateVariantDto,
  ) {
    const existing = await this.prisma.menuItemVariant.findFirst({
      where: { id: variantId, menuItemId: itemId, restaurantId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Menu item variant not found');
    }

    try {
      const updated = await this.prisma.menuItemVariant.update({
        where: { id: variantId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.price !== undefined
            ? { price: new Prisma.Decimal(dto.price.toFixed(2)) }
            : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          ...(dto.isAvailable !== undefined
            ? { isAvailable: dto.isAvailable }
            : {}),
          ...(dto.displayOrder !== undefined
            ? { displayOrder: dto.displayOrder }
            : {}),
        },
      });
      return { ...updated, price: formatMoney(updated.price) };
    } catch (error) {
      this.handleUniqueError(
        error,
        'Variant with that name already exists on this item',
      );
    }
  }

  async removeVariant(
    restaurantId: string,
    itemId: string,
    variantId: string,
  ): Promise<void> {
    const deleted = await this.prisma.menuItemVariant.deleteMany({
      where: { id: variantId, menuItemId: itemId, restaurantId },
    });
    if (deleted.count === 0) {
      throw new NotFoundException('Menu item variant not found');
    }
  }

  async addAddon(restaurantId: string, itemId: string, dto: AddonInputDto) {
    await this.assertItemInRestaurant(restaurantId, itemId);
    try {
      const created = await this.prisma.menuItemAddon.create({
        data: {
          restaurantId,
          menuItemId: itemId,
          name: dto.name.trim(),
          price: new Prisma.Decimal(dto.price.toFixed(2)),
          isAvailable: dto.isAvailable ?? true,
          maxQuantity: dto.maxQuantity ?? 5,
          displayOrder: dto.displayOrder ?? 0,
        },
      });
      return { ...created, price: formatMoney(created.price) };
    } catch (error) {
      this.handleUniqueError(
        error,
        'Add-on with that name already exists on this item',
      );
    }
  }

  async updateAddon(
    restaurantId: string,
    itemId: string,
    addonId: string,
    dto: UpdateAddonDto,
  ) {
    const existing = await this.prisma.menuItemAddon.findFirst({
      where: { id: addonId, menuItemId: itemId, restaurantId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Menu item add-on not found');
    }

    try {
      const updated = await this.prisma.menuItemAddon.update({
        where: { id: addonId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.price !== undefined
            ? { price: new Prisma.Decimal(dto.price.toFixed(2)) }
            : {}),
          ...(dto.isAvailable !== undefined
            ? { isAvailable: dto.isAvailable }
            : {}),
          ...(dto.maxQuantity !== undefined
            ? { maxQuantity: dto.maxQuantity }
            : {}),
          ...(dto.displayOrder !== undefined
            ? { displayOrder: dto.displayOrder }
            : {}),
        },
      });
      return { ...updated, price: formatMoney(updated.price) };
    } catch (error) {
      this.handleUniqueError(
        error,
        'Add-on with that name already exists on this item',
      );
    }
  }

  async removeAddon(
    restaurantId: string,
    itemId: string,
    addonId: string,
  ): Promise<void> {
    const deleted = await this.prisma.menuItemAddon.deleteMany({
      where: { id: addonId, menuItemId: itemId, restaurantId },
    });
    if (deleted.count === 0) {
      throw new NotFoundException('Menu item add-on not found');
    }
  }

  async addImage(restaurantId: string, itemId: string, dto: ImageInputDto) {
    await this.assertItemInRestaurant(restaurantId, itemId);
    return this.prisma.$transaction(async (tx) => {
      if (dto.isPrimary) {
        await tx.menuItemImage.updateMany({
          where: { restaurantId, menuItemId: itemId, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      return tx.menuItemImage.create({
        data: {
          restaurantId,
          menuItemId: itemId,
          url: dto.url.trim(),
          altText: dto.altText?.trim() || null,
          isPrimary: dto.isPrimary ?? false,
          displayOrder: dto.displayOrder ?? 0,
        },
      });
    });
  }

  async removeImage(
    restaurantId: string,
    itemId: string,
    imageId: string,
  ): Promise<void> {
    const deleted = await this.prisma.menuItemImage.deleteMany({
      where: { id: imageId, menuItemId: itemId, restaurantId },
    });
    if (deleted.count === 0) {
      throw new NotFoundException('Menu item image not found');
    }
  }

  async setAllergens(
    restaurantId: string,
    itemId: string,
    dto: SetItemAllergensDto,
  ) {
    await this.assertItemInRestaurant(restaurantId, itemId);

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.menuItemAllergen.deleteMany({
          where: { restaurantId, menuItemId: itemId },
        });
        if (dto.allergens.length > 0) {
          await tx.menuItemAllergen.createMany({
            data: dto.allergens.map((alg) => ({
              restaurantId,
              menuItemId: itemId,
              allergen: alg.allergen,
              notes: alg.notes?.trim() || null,
            })),
          });
        }
        return tx.menuItemAllergen.findMany({
          where: { restaurantId, menuItemId: itemId },
          orderBy: { allergen: 'asc' },
        });
      });
    } catch (error) {
      this.handleUniqueError(error, 'Duplicate allergen on menu item');
    }
  }

  // --------------------------------
  // BRANCH PRICING, AVAILABILITY & SOLD-OUT
  // --------------------------------

  async getBranchAdminMenu(tenant: TenantContext) {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }
    const branchId = tenant.branchId;

    const [categories, items, availabilities] = await Promise.all([
      this.prisma.menuCategory.findMany({
        where: { restaurantId: tenant.restaurantId },
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.menuItem.findMany({
        where: { restaurantId: tenant.restaurantId },
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
        select: MENU_ITEM_FULL_SELECT,
      }),
      this.prisma.menuItemBranchAvailability.findMany({
        where: { restaurantId: tenant.restaurantId, branchId },
        select: {
          menuItemId: true,
          isAvailable: true,
          isSoldOut: true,
          priceOverride: true,
        },
      }),
    ]);

    const overrideMap = new Map(
      availabilities.map((entry) => [entry.menuItemId, entry]),
    );

    return {
      branchId,
      categories,
      items: items.map((item) =>
        serializeMenuItem(item, overrideMap.get(item.id)),
      ),
    };
  }

  async upsertBranchItemAvailability(
    tenant: TenantContext,
    itemId: string,
    actorUserId: string,
    dto: UpsertBranchItemAvailabilityDto,
    ipAddress?: string,
  ) {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }
    const branchId = tenant.branchId;

    await this.assertItemInRestaurant(tenant.restaurantId, itemId);

    const priceOverrideDecimal =
      dto.priceOverride === undefined
        ? undefined
        : dto.priceOverride === null
          ? null
          : new Prisma.Decimal(dto.priceOverride.toFixed(2));

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.menuItemBranchAvailability.upsert({
        where: {
          branchId_menuItemId: {
            branchId,
            menuItemId: itemId,
          },
        },
        create: {
          restaurantId: tenant.restaurantId,
          branchId,
          menuItemId: itemId,
          isAvailable: dto.isAvailable ?? true,
          isSoldOut: dto.isSoldOut ?? false,
          priceOverride: priceOverrideDecimal ?? null,
        },
        update: {
          ...(dto.isAvailable !== undefined
            ? { isAvailable: dto.isAvailable }
            : {}),
          ...(dto.isSoldOut !== undefined ? { isSoldOut: dto.isSoldOut } : {}),
          ...(priceOverrideDecimal !== undefined
            ? { priceOverride: priceOverrideDecimal }
            : {}),
        },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'BRANCH_MENU_AVAILABILITY_UPDATED',
          entityType: 'MenuItemBranchAvailability',
          entityId: record.id,
          metadata: {
            menuItemId: itemId,
            isAvailable: record.isAvailable,
            isSoldOut: record.isSoldOut,
            priceOverride: record.priceOverride
              ? formatMoney(record.priceOverride)
              : null,
          },
          ipAddress,
        },
        tx,
      );

      return record;
    });

    const fullItem = await this.prisma.menuItem.findUniqueOrThrow({
      where: { id: itemId },
      select: MENU_ITEM_FULL_SELECT,
    });

    return serializeMenuItem(fullItem, updated);
  }

  // --------------------------------
  // PUBLIC CUSTOMER BRANCH MENU & ORDERABILITY CHECK
  // --------------------------------

  async getPublicBranchMenu(
    branchId: string,
    query: PublicBranchMenuQueryDto,
  ) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: {
        id: true,
        name: true,
        code: true,
        timezone: true,
        status: true,
        restaurantId: true,
        restaurant: {
          select: {
            id: true,
            name: true,
            slug: true,
            logoUrl: true,
            status: true,
            settings: {
              select: {
                currency: true,
                taxInclusivePrices: true,
              },
            },
          },
        },
      },
    });

    if (
      !branch ||
      branch.status !== BranchStatus.ACTIVE ||
      branch.restaurant.status === RestaurantStatus.SUSPENDED ||
      branch.restaurant.status === RestaurantStatus.CANCELLED
    ) {
      throw new NotFoundException('Active restaurant branch not found');
    }

    const [categories, items, availabilities] = await Promise.all([
      this.prisma.menuCategory.findMany({
        where: {
          restaurantId: branch.restaurantId,
          isActive: true,
          OR: [{ menuId: null }, { menu: { isPublished: true } }],
        },
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          name: true,
          description: true,
          displayOrder: true,
        },
      }),
      this.prisma.menuItem.findMany({
        where: {
          restaurantId: branch.restaurantId,
          isActive: true,
          isPublished: true,
          category: {
            isActive: true,
            OR: [{ menuId: null }, { menu: { isPublished: true } }],
          },
          ...(query.categoryId ? { categoryId: query.categoryId } : {}),
          ...(query.dietaryType ? { dietaryType: query.dietaryType } : {}),
          ...(query.spiceLevel ? { spiceLevel: query.spiceLevel } : {}),
          ...(query.search
            ? {
                OR: [
                  { name: { contains: query.search, mode: 'insensitive' } },
                  {
                    description: {
                      contains: query.search,
                      mode: 'insensitive',
                    },
                  },
                ],
              }
            : {}),
        },
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
        select: MENU_ITEM_FULL_SELECT,
      }),
      this.prisma.menuItemBranchAvailability.findMany({
        where: {
          restaurantId: branch.restaurantId,
          branchId: branch.id,
        },
        select: {
          menuItemId: true,
          isAvailable: true,
          isSoldOut: true,
          priceOverride: true,
        },
      }),
    ]);

    const overrideMap = new Map(
      availabilities.map((entry) => [entry.menuItemId, entry]),
    );

    const visibleItems = items
      .map((item) => serializeMenuItem(item, overrideMap.get(item.id)))
      .filter((item) => {
        if (!item.isAvailable) {
          return false;
        }
        if (!query.includeSoldOut && item.isSoldOut) {
          return false;
        }
        return true;
      })
      .map((item) => ({
        ...item,
        variants: item.variants.filter((v) => v.isAvailable),
        addons: item.addons.filter((a) => a.isAvailable),
      }));

    return {
      restaurant: {
        id: branch.restaurant.id,
        name: branch.restaurant.name,
        slug: branch.restaurant.slug,
        logoUrl: branch.restaurant.logoUrl,
        currency: branch.restaurant.settings?.currency ?? 'INR',
        taxInclusivePrices:
          branch.restaurant.settings?.taxInclusivePrices ?? false,
      },
      branch: {
        id: branch.id,
        name: branch.name,
        code: branch.code,
        timezone: branch.timezone,
      },
      categories,
      items: visibleItems,
    };
  }

  /**
   * Validates that requested menu items, variants, and add-ons belong to the branch's
   * restaurant, are published and available, and are not sold out. Returns authoritative DB pricing.
   */
  async validateItemsForBranchOrder(
    restaurantId: string,
    branchId: string,
    selections: OrderableSelectionInput[],
  ): Promise<ValidatedOrderItemPrice[]> {
    if (selections.length === 0) {
      throw new BadRequestException('At least one menu item is required');
    }

    const itemIds = [...new Set(selections.map((s) => s.menuItemId))];

    const [items, availabilities] = await Promise.all([
      this.prisma.menuItem.findMany({
        where: { id: { in: itemIds }, restaurantId },
        select: MENU_ITEM_FULL_SELECT,
      }),
      this.prisma.menuItemBranchAvailability.findMany({
        where: {
          restaurantId,
          branchId,
          menuItemId: { in: itemIds },
        },
        select: {
          menuItemId: true,
          isAvailable: true,
          isSoldOut: true,
          priceOverride: true,
        },
      }),
    ]);

    const itemMap = new Map(items.map((item) => [item.id, item]));
    const availMap = new Map(availabilities.map((a) => [a.menuItemId, a]));

    return selections.map((selection) => {
      const item = itemMap.get(selection.menuItemId);
      if (!item) {
        throw new NotFoundException(
          `Menu item ${selection.menuItemId} not found in this restaurant`,
        );
      }

      const branchAvail = availMap.get(item.id);
      const isAvailable = branchAvail ? branchAvail.isAvailable : true;
      const isSoldOut = branchAvail ? branchAvail.isSoldOut : false;
      const menuPublished = item.category.menu
        ? item.category.menu.isPublished
        : true;

      if (
        !item.isActive ||
        !item.isPublished ||
        !item.category.isActive ||
        !menuPublished ||
        !isAvailable
      ) {
        throw new BadRequestException(
          `Menu item "${item.name}" is not available for ordering`,
        );
      }

      if (isSoldOut) {
        throw new ConflictException(
          `Menu item "${item.name}" is currently sold out`,
        );
      }

      let variantId: string | null = null;
      let variantName: string | null = null;
      let unitPrice = branchAvail?.priceOverride ?? item.basePrice;

      if (selection.variantId) {
        const variant = item.variants.find((v) => v.id === selection.variantId);
        if (!variant || !variant.isAvailable) {
          throw new BadRequestException(
            `Selected variant is unavailable for "${item.name}"`,
          );
        }
        variantId = variant.id;
        variantName = variant.name;
        unitPrice = variant.price;
      }

      const resolvedAddons = (selection.addons ?? []).map((reqAddon) => {
        const addon = item.addons.find((a) => a.id === reqAddon.addonId);
        if (!addon || !addon.isAvailable) {
          throw new BadRequestException(
            `Selected add-on is unavailable for "${item.name}"`,
          );
        }
        if (reqAddon.quantity < 1 || reqAddon.quantity > addon.maxQuantity) {
          throw new BadRequestException(
            `Quantity for add-on "${addon.name}" must be between 1 and ${addon.maxQuantity}`,
          );
        }
        return {
          addonId: addon.id,
          name: addon.name,
          unitPrice: addon.price,
          quantity: reqAddon.quantity,
        };
      });

      return {
        menuItemId: item.id,
        itemName: item.name,
        variantId,
        variantName,
        unitPrice,
        addons: resolvedAddons,
      };
    });
  }

  private async assertMenuInRestaurant(
    restaurantId: string,
    menuId: string,
  ): Promise<void> {
    const found = await this.prisma.menu.findFirst({
      where: { id: menuId, restaurantId },
      select: { id: true },
    });
    if (!found) {
      throw new NotFoundException('Menu not found in this restaurant');
    }
  }

  private async assertCategoryInRestaurant(
    restaurantId: string,
    categoryId: string,
  ): Promise<void> {
    const found = await this.prisma.menuCategory.findFirst({
      where: { id: categoryId, restaurantId },
      select: { id: true },
    });
    if (!found) {
      throw new NotFoundException('Menu category not found in this restaurant');
    }
  }

  private async assertItemInRestaurant(
    restaurantId: string,
    itemId: string,
  ): Promise<void> {
    const found = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId },
      select: { id: true },
    });
    if (!found) {
      throw new NotFoundException('Menu item not found in this restaurant');
    }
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
