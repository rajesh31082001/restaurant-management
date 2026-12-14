import { Prisma } from '../../generated/prisma/client.js';

export function formatMoney(value: Prisma.Decimal | number | string): string {
  return new Prisma.Decimal(value).toFixed(2);
}

export const MENU_ITEM_FULL_SELECT = {
  id: true,
  restaurantId: true,
  categoryId: true,
  name: true,
  description: true,
  basePrice: true,
  dietaryType: true,
  spiceLevel: true,
  prepTimeMinutes: true,
  isPublished: true,
  publishedAt: true,
  isActive: true,
  displayOrder: true,
  createdAt: true,
  updatedAt: true,
  category: {
    select: {
      id: true,
      name: true,
      displayOrder: true,
      isActive: true,
      menuId: true,
      menu: {
        select: {
          id: true,
          name: true,
          isPublished: true,
        },
      },
    },
  },
  variants: {
    orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      name: true,
      price: true,
      isDefault: true,
      isAvailable: true,
      displayOrder: true,
    },
  },
  addons: {
    orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      name: true,
      price: true,
      isAvailable: true,
      maxQuantity: true,
      displayOrder: true,
    },
  },
  images: {
    orderBy: [{ isPrimary: 'desc' }, { displayOrder: 'asc' }],
    select: {
      id: true,
      url: true,
      altText: true,
      isPrimary: true,
      displayOrder: true,
    },
  },
  allergens: {
    orderBy: { allergen: 'asc' },
    select: {
      id: true,
      allergen: true,
      notes: true,
    },
  },
} satisfies Prisma.MenuItemSelect;

export type SelectedMenuItem = Prisma.MenuItemGetPayload<{
  select: typeof MENU_ITEM_FULL_SELECT;
}>;

export interface BranchAvailabilitySnapshot {
  isAvailable: boolean;
  isSoldOut: boolean;
  priceOverride: Prisma.Decimal | null;
}

export function serializeMenuItem(
  item: SelectedMenuItem,
  branchOverride?: BranchAvailabilitySnapshot,
) {
  const effectivePrice = branchOverride?.priceOverride ?? item.basePrice;
  const isAvailable = branchOverride ? branchOverride.isAvailable : true;
  const isSoldOut = branchOverride ? branchOverride.isSoldOut : false;

  return {
    id: item.id,
    restaurantId: item.restaurantId,
    categoryId: item.categoryId,
    category: {
      id: item.category.id,
      name: item.category.name,
      displayOrder: item.category.displayOrder,
      isActive: item.category.isActive,
      menuId: item.category.menuId,
    },
    name: item.name,
    description: item.description,
    basePrice: formatMoney(item.basePrice),
    effectivePrice: formatMoney(effectivePrice),
    priceOverride: branchOverride?.priceOverride
      ? formatMoney(branchOverride.priceOverride)
      : null,
    dietaryType: item.dietaryType,
    spiceLevel: item.spiceLevel,
    prepTimeMinutes: item.prepTimeMinutes,
    isPublished: item.isPublished,
    publishedAt: item.publishedAt,
    isActive: item.isActive,
    isAvailable,
    isSoldOut,
    isOrderable:
      item.isActive &&
      item.isPublished &&
      item.category.isActive &&
      (item.category.menu ? item.category.menu.isPublished : true) &&
      isAvailable &&
      !isSoldOut,
    displayOrder: item.displayOrder,
    variants: item.variants.map((v) => ({
      ...v,
      price: formatMoney(v.price),
    })),
    addons: item.addons.map((a) => ({
      ...a,
      price: formatMoney(a.price),
    })),
    images: item.images,
    allergens: item.allergens,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
