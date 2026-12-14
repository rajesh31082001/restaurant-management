import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CartAddonSelection {
  addonId: string;
  name: string;
  unitPrice: string;
  quantity: number;
}

export interface CartLineItem {
  lineKey: string;
  menuItemId: string;
  name: string;
  variantId?: string;
  variantName?: string;
  unitPrice: string;
  quantity: number;
  specialInstructions?: string;
  addons: CartAddonSelection[];
  imageUrl?: string | null;
}

interface CartState {
  qrToken: string | null;
  items: CartLineItem[];
  idempotencyKey: string;
  bindToken: (token: string) => void;
  addItem: (item: Omit<CartLineItem, 'lineKey'>) => void;
  updateQuantity: (lineKey: string, quantity: number) => void;
  removeItem: (lineKey: string) => void;
  clearCart: () => void;
  rotateIdempotencyKey: () => void;
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ck_${crypto.randomUUID()}`;
  }
  return `ck_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function buildCartLineKey(item: {
  menuItemId: string;
  variantId?: string;
  specialInstructions?: string;
  addons: CartAddonSelection[];
}): string {
  const addonSig = [...item.addons]
    .sort((a, b) => a.addonId.localeCompare(b.addonId))
    .map((a) => `${a.addonId}:${a.quantity}`)
    .join(',');
  return [
    item.menuItemId,
    item.variantId ?? 'base',
    addonSig,
    (item.specialInstructions ?? '').trim().toLowerCase(),
  ].join('|');
}

export function toPaise(amount: string): number {
  const parsed = Number.parseFloat(amount);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

export function formatCurrency(amountInPaise: number, currency = 'INR'): string {
  const amount = amountInPaise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(amount);
}

export function calculateCartTotals(items: CartLineItem[]): {
  totalQuantity: number;
  subtotalPaise: number;
} {
  let totalQuantity = 0;
  let subtotalPaise = 0;

  for (const item of items) {
    const unitPaise = toPaise(item.unitPrice);
    const addonsPaise = item.addons.reduce(
      (sum, addon) => sum + toPaise(addon.unitPrice) * addon.quantity,
      0,
    );
    totalQuantity += item.quantity;
    subtotalPaise += (unitPaise + addonsPaise) * item.quantity;
  }

  return { totalQuantity, subtotalPaise };
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      qrToken: null,
      items: [],
      idempotencyKey: createIdempotencyKey(),

      bindToken: (token) => {
        if (get().qrToken !== token) {
          set({
            qrToken: token,
            items: [],
            idempotencyKey: createIdempotencyKey(),
          });
        }
      },

      addItem: (newItem) => {
        const lineKey = buildCartLineKey(newItem);
        set((state) => {
          const existing = state.items.find((i) => i.lineKey === lineKey);
          if (existing) {
            return {
              items: state.items.map((i) =>
                i.lineKey === lineKey
                  ? { ...i, quantity: Math.min(50, i.quantity + newItem.quantity) }
                  : i,
              ),
            };
          }
          return {
            items: [...state.items, { ...newItem, lineKey }],
          };
        });
      },

      updateQuantity: (lineKey, quantity) => {
        if (quantity <= 0) {
          set((state) => ({
            items: state.items.filter((i) => i.lineKey !== lineKey),
          }));
          return;
        }
        set((state) => ({
          items: state.items.map((i) =>
            i.lineKey === lineKey
              ? { ...i, quantity: Math.min(50, quantity) }
              : i,
          ),
        }));
      },

      removeItem: (lineKey) => {
        set((state) => ({
          items: state.items.filter((i) => i.lineKey !== lineKey),
        }));
      },

      clearCart: () => {
        set({
          items: [],
          idempotencyKey: createIdempotencyKey(),
        });
      },

      rotateIdempotencyKey: () => {
        set({ idempotencyKey: createIdempotencyKey() });
      },
    }),
    {
      name: 'restro-customer-cart-v1',
    },
  ),
);
