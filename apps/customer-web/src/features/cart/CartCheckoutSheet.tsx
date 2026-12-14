import { Minus, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { SheetDialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  calculateCartTotals,
  formatCurrency,
  toPaise,
  useCartStore,
} from '@/stores/cart-store';
import type { PlaceOrderPayload } from '@/types/customer';

interface CartCheckoutSheetProps {
  open: boolean;
  onClose: () => void;
  currency: string;
  isSubmitting: boolean;
  errorMessage: string | null;
  onSubmitOrder: (payload: PlaceOrderPayload) => Promise<void>;
}

export function CartCheckoutSheet({
  open,
  onClose,
  currency,
  isSubmitting,
  errorMessage,
  onSubmitOrder,
}: CartCheckoutSheetProps) {
  const { items, idempotencyKey, updateQuantity, removeItem } = useCartStore();
  const { subtotalPaise } = calculateCartTotals(items);

  const [customerName, setCustomerName] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [orderUpdatesConsent, setOrderUpdatesConsent] = useState(true);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [orderNotes, setOrderNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (items.length === 0) {
      setValidationError('Your cart is empty');
      return;
    }

    const cleanedPhone = whatsappNumber.trim().replace(/\s+/g, '');
    if (!/^\+?[1-9]\d{7,14}$/.test(cleanedPhone)) {
      setValidationError(
        'Enter a valid WhatsApp number (e.g. +919876543210 or 9876543210)',
      );
      return;
    }

    await onSubmitOrder({
      idempotencyKey,
      ...(customerName.trim() ? { customerName: customerName.trim() } : {}),
      whatsappNumber: cleanedPhone,
      whatsappOrderUpdatesConsent: orderUpdatesConsent,
      whatsappMarketingConsent: marketingConsent,
      ...(orderNotes.trim() ? { specialInstructions: orderNotes.trim() } : {}),
      items: items.map((item) => ({
        menuItemId: item.menuItemId,
        ...(item.variantId ? { variantId: item.variantId } : {}),
        quantity: item.quantity,
        ...(item.specialInstructions
          ? { specialInstructions: item.specialInstructions }
          : {}),
        ...(item.addons.length > 0
          ? {
              addons: item.addons.map((a) => ({
                addonId: a.addonId,
                quantity: a.quantity,
              })),
            }
          : {}),
      })),
    });
  };

  return (
    <SheetDialog open={open} onClose={onClose} title="Your Order Cart">
      {items.length === 0 ? (
        <div className="py-8 text-center text-sm text-stone-500">
          Your cart is empty. Add dishes from the menu to place an order.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-3">
            {items.map((item) => {
              const unitPaise = toPaise(item.unitPrice);
              const addonsPaise = item.addons.reduce(
                (sum, a) => sum + toPaise(a.unitPrice) * a.quantity,
                0,
              );
              const linePaise = (unitPaise + addonsPaise) * item.quantity;

              return (
                <div
                  key={item.lineKey}
                  className="rounded-xl border border-stone-200 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-stone-900">
                        {item.name}
                        {item.variantName ? ` (${item.variantName})` : ''}
                      </p>
                      {item.addons.length > 0 && (
                        <p className="text-xs text-stone-500">
                          +{' '}
                          {item.addons
                            .map((a) => `${a.name} ×${a.quantity}`)
                            .join(', ')}
                        </p>
                      )}
                      {item.specialInstructions && (
                        <p className="mt-0.5 text-xs italic text-stone-500">
                          “{item.specialInstructions}”
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => removeItem(item.lineKey)}
                      className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-8 w-8"
                        aria-label={`Decrease quantity of ${item.name}`}
                        onClick={() =>
                          updateQuantity(item.lineKey, item.quantity - 1)
                        }
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </Button>
                      <span className="w-5 text-center text-sm font-bold">
                        {item.quantity}
                      </span>
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-8 w-8"
                        aria-label={`Increase quantity of ${item.name}`}
                        onClick={() =>
                          updateQuantity(item.lineKey, item.quantity + 1)
                        }
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <span className="text-sm font-bold text-stone-900">
                      {formatCurrency(linePaise, currency)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-3 border-t border-stone-200 pt-3">
            <div>
              <label
                htmlFor="order-notes"
                className="mb-1 block text-xs font-semibold text-stone-700"
              >
                Order Instructions (optional)
              </label>
              <Input
                id="order-notes"
                placeholder="e.g. Bring starters together"
                maxLength={500}
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
              />
            </div>

            <div>
              <label
                htmlFor="customer-name"
                className="mb-1 block text-xs font-semibold text-stone-700"
              >
                Your Name (optional)
              </label>
              <Input
                id="customer-name"
                placeholder="Aarav"
                maxLength={150}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </div>

            <div>
              <label
                htmlFor="whatsapp-number"
                className="mb-1 block text-xs font-semibold text-stone-700"
              >
                WhatsApp Number *
              </label>
              <Input
                id="whatsapp-number"
                type="tel"
                required
                placeholder="+919876543210"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-stone-700">
              <input
                type="checkbox"
                checked={orderUpdatesConsent}
                onChange={(e) => setOrderUpdatesConsent(e.target.checked)}
                className="mt-0.5 accent-orange-600"
              />
              <span>
                Send me order confirmation, ready alerts, and GST receipt on
                WhatsApp.
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-stone-600">
              <input
                type="checkbox"
                checked={marketingConsent}
                onChange={(e) => setMarketingConsent(e.target.checked)}
                className="mt-0.5 accent-orange-600"
              />
              <span>
                Optional: receive seasonal offers and restaurant updates on
                WhatsApp.
              </span>
            </label>
          </div>

          {(validationError || errorMessage) && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
              {validationError ?? errorMessage}
            </div>
          )}

          <div className="border-t border-stone-200 pt-3">
            <div className="mb-3 flex items-center justify-between text-sm">
              <span className="text-stone-600">
                Estimated Subtotal (verified by kitchen)
              </span>
              <span className="text-base font-bold text-stone-900">
                {formatCurrency(subtotalPaise, currency)}
              </span>
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Placing Order...' : 'Place Order'}
            </Button>
          </div>
        </form>
      )}
    </SheetDialog>
  );
}
