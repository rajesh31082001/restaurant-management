import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  DietaryType,
  Prisma,
  SpiceLevel,
} from '../../generated/prisma/client.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { MenuService } from './menu.service.js';

function makeMenuItem(overrides: Record<string, unknown> = {}) {
  return {
    id: 'item-1',
    restaurantId: 'rest-1',
    categoryId: 'cat-1',
    name: 'Chicken Biryani',
    description: 'Hyderabadi dum biryani',
    basePrice: new Prisma.Decimal('320.00'),
    dietaryType: DietaryType.NON_VEG,
    spiceLevel: SpiceLevel.MEDIUM,
    prepTimeMinutes: 20,
    isPublished: true,
    publishedAt: new Date(),
    isActive: true,
    displayOrder: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    category: {
      id: 'cat-1',
      name: 'Mains',
      displayOrder: 0,
      isActive: true,
      menuId: 'menu-1',
      menu: { id: 'menu-1', name: 'All Day', isPublished: true },
    },
    variants: [
      {
        id: 'var-half',
        name: 'Half',
        price: new Prisma.Decimal('210.00'),
        isDefault: false,
        isAvailable: true,
        displayOrder: 0,
      },
    ],
    addons: [
      {
        id: 'add-raita',
        name: 'Extra Raita',
        price: new Prisma.Decimal('40.00'),
        isAvailable: true,
        maxQuantity: 3,
        displayOrder: 0,
      },
    ],
    images: [],
    allergens: [],
    ...overrides,
  };
}

describe('MenuService.validateItemsForBranchOrder', () => {
  let prisma: {
    menuItem: { findMany: ReturnType<typeof vi.fn> };
    menuItemBranchAvailability: { findMany: ReturnType<typeof vi.fn> };
  };
  let auditService: { record: ReturnType<typeof vi.fn> };
  let service: MenuService;

  beforeEach(() => {
    prisma = {
      menuItem: { findMany: vi.fn() },
      menuItemBranchAvailability: { findMany: vi.fn().mockResolvedValue([]) },
    };
    auditService = { record: vi.fn() };
    service = new MenuService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
    );
  });

  it('rejects sold-out items with ConflictException', async () => {
    prisma.menuItem.findMany.mockResolvedValueOnce([makeMenuItem()]);
    prisma.menuItemBranchAvailability.findMany.mockResolvedValueOnce([
      {
        menuItemId: 'item-1',
        isAvailable: true,
        isSoldOut: true,
        priceOverride: null,
      },
    ]);

    await expect(
      service.validateItemsForBranchOrder('rest-1', 'branch-1', [
        { menuItemId: 'item-1' },
      ]),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects unpublished items with BadRequestException', async () => {
    prisma.menuItem.findMany.mockResolvedValueOnce([
      makeMenuItem({ isPublished: false }),
    ]);

    await expect(
      service.validateItemsForBranchOrder('rest-1', 'branch-1', [
        { menuItemId: 'item-1' },
      ]),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('uses branch priceOverride when no variant is selected and variant price when variant is selected', async () => {
    prisma.menuItem.findMany.mockResolvedValue([makeMenuItem()]);
    prisma.menuItemBranchAvailability.findMany.mockResolvedValue([
      {
        menuItemId: 'item-1',
        isAvailable: true,
        isSoldOut: false,
        priceOverride: new Prisma.Decimal('299.00'),
      },
    ]);

    const baseRes = await service.validateItemsForBranchOrder(
      'rest-1',
      'branch-1',
      [{ menuItemId: 'item-1', addons: [{ addonId: 'add-raita', quantity: 2 }] }],
    );
    expect(baseRes[0].unitPrice.toFixed(2)).toBe('299.00');
    expect(baseRes[0].addons[0].quantity).toBe(2);

    const variantRes = await service.validateItemsForBranchOrder(
      'rest-1',
      'branch-1',
      [{ menuItemId: 'item-1', variantId: 'var-half' }],
    );
    expect(variantRes[0].unitPrice.toFixed(2)).toBe('210.00');
    expect(variantRes[0].variantName).toBe('Half');
  });
});
