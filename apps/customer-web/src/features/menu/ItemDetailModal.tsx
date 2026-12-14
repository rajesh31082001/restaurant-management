import { AlertTriangle, Minus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { SheetDialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatCurrency, toPaise, type CartAddonSelection } from '@/stores/cart-store';
import type { MenuItem } from '@/types/customer';
import { DietaryBadge, SpiceBadge } from './menu-badges';

interface ItemDetailModalProps {
  item: MenuItem | null;
  currency: string;
  onClose: () => void;
  onAddToCart: (selection: {
    menuItemId: string;
    name: string;
    variantId?: string;
    variantName?: string;
    unitPrice: string;
    quantity: number;
    specialInstructions?: string;
    addons: CartAddonSelection[];
    imageUrl?: string | null;
  }) => void;
}

export function ItemDetailModal({
  item,
  currency,
  onClose,
  onAddToCart,
}: ItemDetailModalProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>(
    undefined,
  );
  const [addonCounts, setAddonCounts] = useState<Record<string, number>>({});
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!item) return;
    const defaultVariant =
      item.variants.find((v) => v.isDefault) ?? item.variants[0];
    setSelectedVariantId(defaultVariant?.id);
    setAddonCounts({});
    setQuantity(1);
    setNotes('');
  }, [item]);

  if (!item) return null;

  const selectedVariant = item.variants.find(
    (v) => v.id === selectedVariantId,
  );
  const unitPriceStr = selectedVariant?.price ?? item.effectivePrice;
  const unitPaise = toPaise(unitPriceStr);

  const selectedAddons: CartAddonSelection[] = item.addons
    .filter((a) => (addonCounts[a.id] ?? 0) > 0)
    .map((a) => ({
      addonId: a.id,
      name: a.name,
      unitPrice: a.price,
      quantity: addonCounts[a.id],
    }));

  const addonsPaise = selectedAddons.reduce(
    (sum, a) => sum + toPaise(a.unitPrice) * a.quantity,
    0,
  );
  const lineTotalPaise = (unitPaise + addonsPaise) * quantity;

  const primaryImage =
    item.images.find((img) => img.isPrimary) ?? item.images[0];

  const handleConfirm = () => {
    onAddToCart({
      menuItemId: item.id,
      name: item.name,
      variantId: selectedVariant?.id,
      variantName: selectedVariant?.name,
      unitPrice: unitPriceStr,
      quantity,
      specialInstructions: notes.trim() || undefined,
      addons: selectedAddons,
      imageUrl: primaryImage?.url ?? null,
    });
    onClose();
  };

  return (
    <SheetDialog open={Boolean(item)} onClose={onClose} title={item.name}>
      <div className="space-y-4">
        {primaryImage && (
          <img
            src={primaryImage.url}
            alt={primaryImage.altText ?? item.name}
            className="h-44 w-full rounded-xl object-cover"
          />
        )}

        <div className="flex flex-wrap items-center gap-2">
          <DietaryBadge type={item.dietaryType} />
          <SpiceBadge level={item.spiceLevel} />
          {item.prepTimeMinutes !== null && (
            <span className="text-xs text-stone-500">
              Prep time ~{item.prepTimeMinutes} min
            </span>
          )}
        </div>

        {item.description && (
          <p className="text-sm text-stone-600">{item.description}</p>
        )}

        {item.allergens.length > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <span className="font-semibold">Allergens: </span>
              {item.allergens
                .map((a) =>
                  a.notes
                    ? `${a.allergen.toLowerCase()} (${a.notes})`
                    : a.allergen.toLowerCase(),
                )
                .join(', ')}
            </div>
          </div>
        )}

        {item.variants.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-stone-900">
              Choose Portion / Variant
            </h3>
            <div className="space-y-2">
              {item.variants.map((variant) => (
                <label
                  key={variant.id}
                  className="flex cursor-pointer items-center justify-between rounded-xl border border-stone-200 px-3.5 py-2.5 has-checked:border-orange-600 has-checked:bg-orange-50"
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="variant"
                      checked={selectedVariantId === variant.id}
                      onChange={() => setSelectedVariantId(variant.id)}
                      className="accent-orange-600"
                    />
                    <span className="text-sm font-medium text-stone-900">
                      {variant.name}
                    </span>
                  </div>
                  <span className="text-sm font-semibold text-stone-900">
                    {formatCurrency(toPaise(variant.price), currency)}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {item.addons.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-stone-900">Add-ons</h3>
            <div className="space-y-2">
              {item.addons.map((addon) => {
                const count = addonCounts[addon.id] ?? 0;
                return (
                  <div
                    key={addon.id}
                    className="flex items-center justify-between rounded-xl border border-stone-200 px-3.5 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-stone-900">
                        {addon.name}
                      </p>
                      <p className="text-xs text-stone-500">
                        +{formatCurrency(toPaise(addon.price), currency)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="icon"
                        variant="outline"
                        aria-label={`Decrease ${addon.name}`}
                        disabled={count <= 0}
                        onClick={() =>
                          setAddonCounts((prev) => ({
                            ...prev,
                            [addon.id]: Math.max(0, count - 1),
                          }))
                        }
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </Button>
                      <span className="w-5 text-center text-sm font-semibold">
                        {count}
                      </span>
                      <Button
                        size="icon"
                        variant="outline"
                        aria-label={`Increase ${addon.name}`}
                        disabled={count >= addon.maxQuantity}
                        onClick={() =>
                          setAddonCounts((prev) => ({
                            ...prev,
                            [addon.id]: Math.min(addon.maxQuantity, count + 1),
                          }))
                        }
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="item-notes"
            className="text-sm font-semibold text-stone-900"
          >
            Cooking Instructions (optional)
          </label>
          <Input
            id="item-notes"
            placeholder="e.g. No onions, less spicy"
            maxLength={300}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-stone-200 pt-3">
          <div className="flex items-center gap-2">
            <Button
              size="icon"
              variant="outline"
              aria-label="Decrease quantity"
              disabled={quantity <= 1}
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            >
              <Minus className="h-4 w-4" />
            </Button>
            <span className="w-7 text-center text-base font-bold">
              {quantity}
            </span>
            <Button
              size="icon"
              variant="outline"
              aria-label="Increase quantity"
              disabled={quantity >= 50}
              onClick={() => setQuantity((q) => Math.min(50, q + 1))}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>

          <Button className="flex-1" size="lg" onClick={handleConfirm}>
            Add to Cart • {formatCurrency(lineTotalPaise, currency)}
          </Button>
        </div>
      </div>
    </SheetDialog>
  );
}
