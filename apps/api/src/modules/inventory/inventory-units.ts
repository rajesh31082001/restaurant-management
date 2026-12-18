import { BadRequestException } from '@nestjs/common';
import {
  InventoryUnit,
  Prisma,
  StockReversalPolicy,
} from '../../generated/prisma/client.js';

const UNIT_FAMILY: Record<
  InventoryUnit,
  { family: 'MASS' | 'VOLUME' | 'COUNT'; baseMultiplier: number }
> = {
  [InventoryUnit.GRAM]: { family: 'MASS', baseMultiplier: 1 },
  [InventoryUnit.KILOGRAM]: { family: 'MASS', baseMultiplier: 1000 },
  [InventoryUnit.MILLILITER]: { family: 'VOLUME', baseMultiplier: 1 },
  [InventoryUnit.LITER]: { family: 'VOLUME', baseMultiplier: 1000 },
  [InventoryUnit.PIECE]: { family: 'COUNT', baseMultiplier: 1 },
  [InventoryUnit.PACKET]: { family: 'COUNT', baseMultiplier: 1 },
};

export function areUnitsCompatible(
  fromUnit: InventoryUnit,
  toUnit: InventoryUnit,
): boolean {
  if (fromUnit === toUnit) return true;
  const from = UNIT_FAMILY[fromUnit];
  const to = UNIT_FAMILY[toUnit];
  if (from.family === 'COUNT' || to.family === 'COUNT') {
    return fromUnit === toUnit;
  }
  return from.family === to.family;
}

export function assertUnitsCompatible(
  fromUnit: InventoryUnit,
  toUnit: InventoryUnit,
  contextLabel?: string,
): void {
  if (!areUnitsCompatible(fromUnit, toUnit)) {
    throw new BadRequestException(
      `Incompatible inventory units${contextLabel ? ` for ${contextLabel}` : ''}: cannot convert ${fromUnit} to ${toUnit}`,
    );
  }
}

export function convertQuantity(
  amount: Prisma.Decimal | number | string,
  fromUnit: InventoryUnit,
  toUnit: InventoryUnit,
): Prisma.Decimal {
  const dec = new Prisma.Decimal(amount);
  if (fromUnit === toUnit) {
    return dec.toDecimalPlaces(3);
  }
  assertUnitsCompatible(fromUnit, toUnit);
  const fromFactor = UNIT_FAMILY[fromUnit].baseMultiplier;
  const toFactor = UNIT_FAMILY[toUnit].baseMultiplier;
  return dec.mul(fromFactor).div(toFactor).toDecimalPlaces(3);
}

export interface OrderLineRecipeInput {
  menuItemId: string;
  variantId: string | null;
  quantity: number;
}

export interface RecipeDefinitionInput {
  menuItemId: string;
  variantId: string | null;
  yieldQuantity: Prisma.Decimal;
  items: Array<{
    inventoryItemId: string;
    inventoryItemName: string;
    stockUnit: InventoryUnit;
    quantityRequired: Prisma.Decimal;
    recipeUnit: InventoryUnit;
  }>;
}

export interface AggregatedIngredientRequirement {
  inventoryItemId: string;
  inventoryItemName: string;
  stockUnit: InventoryUnit;
  requiredQuantity: Prisma.Decimal;
}

export function calculateOrderIngredientRequirements(
  orderLines: readonly OrderLineRecipeInput[],
  recipes: readonly RecipeDefinitionInput[],
): AggregatedIngredientRequirement[] {
  const totals = new Map<string, AggregatedIngredientRequirement>();

  for (const line of orderLines) {
    if (line.quantity <= 0) continue;
    const recipe =
      (line.variantId
        ? recipes.find(
            (r) =>
              r.menuItemId === line.menuItemId &&
              r.variantId === line.variantId,
          )
        : undefined) ??
      recipes.find((r) => r.menuItemId === line.menuItemId && !r.variantId);

    if (!recipe || recipe.items.length === 0) {
      continue;
    }

    const yieldQty = recipe.yieldQuantity.gt(0)
      ? recipe.yieldQuantity
      : new Prisma.Decimal(1);

    for (const ingredient of recipe.items) {
      const convertedPerBatch = convertQuantity(
        ingredient.quantityRequired,
        ingredient.recipeUnit,
        ingredient.stockUnit,
      );
      const totalForLine = convertedPerBatch
        .mul(line.quantity)
        .div(yieldQty)
        .toDecimalPlaces(3);

      if (totalForLine.lte(0)) continue;

      const existing = totals.get(ingredient.inventoryItemId);
      if (existing) {
        existing.requiredQuantity = existing.requiredQuantity
          .add(totalForLine)
          .toDecimalPlaces(3);
      } else {
        totals.set(ingredient.inventoryItemId, {
          inventoryItemId: ingredient.inventoryItemId,
          inventoryItemName: ingredient.inventoryItemName,
          stockUnit: ingredient.stockUnit,
          requiredQuantity: totalForLine,
        });
      }
    }
  }

  return Array.from(totals.values()).sort((a, b) =>
    a.inventoryItemId.localeCompare(b.inventoryItemId),
  );
}

export function shouldAutoReverseOnCancel(
  policy: StockReversalPolicy,
  previousOrderStatus: string,
): boolean {
  switch (policy) {
    case StockReversalPolicy.ALWAYS_REVERSE:
      return true;
    case StockReversalPolicy.REVERSE_BEFORE_PREPARING_ONLY:
      return previousOrderStatus === 'ACCEPTED';
    case StockReversalPolicy.NEVER_AUTO_REVERSE:
      return false;
    default:
      return false;
  }
}

export function canFulfillSinglePortion(
  recipe: RecipeDefinitionInput,
  stockByItemId: ReadonlyMap<string, Prisma.Decimal>,
): boolean {
  if (recipe.items.length === 0) return true;
  const yieldQty = recipe.yieldQuantity.gt(0)
    ? recipe.yieldQuantity
    : new Prisma.Decimal(1);

  for (const item of recipe.items) {
    const needed = convertQuantity(
      item.quantityRequired,
      item.recipeUnit,
      item.stockUnit,
    )
      .div(yieldQty)
      .toDecimalPlaces(3);
    const available =
      stockByItemId.get(item.inventoryItemId) ?? new Prisma.Decimal(0);
    if (available.lt(needed)) {
      return false;
    }
  }
  return true;
}
