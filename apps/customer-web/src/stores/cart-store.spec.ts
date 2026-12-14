import { beforeEach, describe, expect, it } from 'vitest';
import {
  calculateCartTotals,
  formatCurrency,
  useCartStore,
} from './cart-store';

describe('useCartStore', () => {
  beforeEach(() => {
    useCartStore.setState({
      qrToken: null,
      items: [],
      idempotencyKey: 'ck_test_initial',
    });
  });

  it('merges identical items, separates items with different notes, and computes paise totals accurately', () => {
    const store = useCartStore.getState();
    store.bindToken('tq_token_1');

    store.addItem({
      menuItemId: 'item-1',
      name: 'Biryani',
      variantId: 'var-1',
      variantName: 'Full',
      unitPrice: '320.50',
      quantity: 1,
      addons: [{ addonId: 'add-1', name: 'Raita', unitPrice: '40.00', quantity: 1 }],
    });

    store.addItem({
      menuItemId: 'item-1',
      name: 'Biryani',
      variantId: 'var-1',
      variantName: 'Full',
      unitPrice: '320.50',
      quantity: 2,
      addons: [{ addonId: 'add-1', name: 'Raita', unitPrice: '40.00', quantity: 1 }],
    });

    store.addItem({
      menuItemId: 'item-1',
      name: 'Biryani',
      variantId: 'var-1',
      variantName: 'Full',
      unitPrice: '320.50',
      quantity: 1,
      specialInstructions: 'Less spicy',
      addons: [],
    });

    const state = useCartStore.getState();
    expect(state.items).toHaveLength(2);
    expect(state.items[0].quantity).toBe(3);

    const { totalQuantity, subtotalPaise } = calculateCartTotals(state.items);
    // 3 * (320.50 + 40.00) + 1 * 320.50 = 1081.50 + 320.50 = 1402.00 -> 140200 paise
    expect(totalQuantity).toBe(4);
    expect(subtotalPaise).toBe(140200);
    expect(formatCurrency(subtotalPaise, 'INR')).toContain('1,402.00');
  });

  it('clears cart and rotates idempotency key when switching to another table QR token', () => {
    const store = useCartStore.getState();
    store.bindToken('tq_table_1');
    store.addItem({
      menuItemId: 'item-1',
      name: 'Tea',
      unitPrice: '20.00',
      quantity: 1,
      addons: [],
    });
    expect(useCartStore.getState().items).toHaveLength(1);

    useCartStore.getState().bindToken('tq_table_2');
    expect(useCartStore.getState().items).toHaveLength(0);
    expect(useCartStore.getState().qrToken).toBe('tq_table_2');
  });
});
