import { describe, expect, it } from 'vitest';
import {
  InventoryUnit,
  Prisma,
  StockReversalPolicy,
} from '../../generated/prisma/client.js';
import {
  calculateOrderIngredientRequirements,
  canFulfillSinglePortion,
  convertQuantity,
  shouldAutoReverseOnCancel,
} from './inventory-units.js';

describe('inventory-units & stock calculations', () => {
  it('converts compatible metric units accurately and rejects incompatible families', () => {
    expect(
      convertQuantity(200, InventoryUnit.GRAM, InventoryUnit.KILOGRAM).toFixed(3),
    ).toBe('0.200');
    expect(
      convertQuantity(1.5, InventoryUnit.LITER, InventoryUnit.MILLILITER).toFixed(
        3,
      ),
    ).toBe('1500.000');

    expect(() =>
      convertQuantity(100, InventoryUnit.GRAM, InventoryUnit.MILLILITER),
    ).toThrow(/Incompatible inventory units/);
    expect(() =>
      convertQuantity(1, InventoryUnit.PIECE, InventoryUnit.PACKET),
    ).toThrow(/Incompatible inventory units/);
  });

  it('aggregates recipe ingredient deductions across multiple dishes and variant overrides', () => {
    const requirements = calculateOrderIngredientRequirements(
      [
        { menuItemId: 'biryani', variantId: 'half', quantity: 2 },
        { menuItemId: 'biryani', variantId: null, quantity: 1 },
      ],
      [
        {
          menuItemId: 'biryani',
          variantId: null,
          yieldQuantity: new Prisma.Decimal(1),
          items: [
            {
              inventoryItemId: 'chicken',
              inventoryItemName: 'Chicken',
              stockUnit: InventoryUnit.KILOGRAM,
              quantityRequired: new Prisma.Decimal(200),
              recipeUnit: InventoryUnit.GRAM,
            },
            {
              inventoryItemId: 'rice',
              inventoryItemName: 'Basmati Rice',
              stockUnit: InventoryUnit.KILOGRAM,
              quantityRequired: new Prisma.Decimal(150),
              recipeUnit: InventoryUnit.GRAM,
            },
          ],
        },
        {
          menuItemId: 'biryani',
          variantId: 'half',
          yieldQuantity: new Prisma.Decimal(1),
          items: [
            {
              inventoryItemId: 'chicken',
              inventoryItemName: 'Chicken',
              stockUnit: InventoryUnit.KILOGRAM,
              quantityRequired: new Prisma.Decimal(120),
              recipeUnit: InventoryUnit.GRAM,
            },
          ],
        },
      ],
    );

    const chicken = requirements.find((r) => r.inventoryItemId === 'chicken');
    const rice = requirements.find((r) => r.inventoryItemId === 'rice');
    expect(chicken?.requiredQuantity.toFixed(3)).toBe('0.440');
    expect(rice?.requiredQuantity.toFixed(3)).toBe('0.150');
  });

  it('enforces cancellation stock reversal policy and sold-out single-portion check', () => {
    expect(
      shouldAutoReverseOnCancel(StockReversalPolicy.ALWAYS_REVERSE, 'PREPARING'),
    ).toBe(true);
    expect(
      shouldAutoReverseOnCancel(
        StockReversalPolicy.REVERSE_BEFORE_PREPARING_ONLY,
        'ACCEPTED',
      ),
    ).toBe(true);
    expect(
      shouldAutoReverseOnCancel(
        StockReversalPolicy.REVERSE_BEFORE_PREPARING_ONLY,
        'PREPARING',
      ),
    ).toBe(false);
    expect(
      shouldAutoReverseOnCancel(StockReversalPolicy.NEVER_AUTO_REVERSE, 'ACCEPTED'),
    ).toBe(false);

    const recipe = {
      menuItemId: 'biryani',
      variantId: null,
      yieldQuantity: new Prisma.Decimal(1),
      items: [
        {
          inventoryItemId: 'chicken',
          inventoryItemName: 'Chicken',
          stockUnit: InventoryUnit.KILOGRAM,
          quantityRequired: new Prisma.Decimal(200),
          recipeUnit: InventoryUnit.GRAM,
        },
      ],
    };

    expect(
      canFulfillSinglePortion(
        recipe,
        new Map([['chicken', new Prisma.Decimal('0.200')]]),
      ),
    ).toBe(true);
    expect(
      canFulfillSinglePortion(
        recipe,
        new Map([['chicken', new Prisma.Decimal('0.150')]]),
      ),
    ).toBe(false);
  });
});
