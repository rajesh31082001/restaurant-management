import { Clock, Plus, Utensils } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCurrency, toPaise } from '@/stores/cart-store';
import type { MenuItem } from '@/types/customer';
import { DietaryBadge, SpiceBadge } from './menu-badges';

interface MenuItemCardProps {
  item: MenuItem;
  currency: string;
  onSelect: (item: MenuItem) => void;
}

export function MenuItemCard({ item, currency, onSelect }: MenuItemCardProps) {
  const primaryImage =
    item.images.find((img) => img.isPrimary) ?? item.images[0];
  const displayPrice = formatCurrency(toPaise(item.effectivePrice), currency);

  return (
    <article
      className="flex gap-3.5 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xs transition hover:border-stone-300"
      data-testid={`menu-item-${item.id}`}
    >
      <div className="flex flex-1 flex-col justify-between gap-2">
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <DietaryBadge type={item.dietaryType} />
            <SpiceBadge level={item.spiceLevel} />
            {item.prepTimeMinutes !== null && item.prepTimeMinutes > 0 && (
              <Badge variant="default">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {item.prepTimeMinutes}m
              </Badge>
            )}
          </div>

          <h3 className="text-base font-bold text-stone-900">{item.name}</h3>

          {item.description && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-stone-600">
              {item.description}
            </p>
          )}

          {item.allergens.length > 0 && (
            <p className="mt-1.5 text-[11px] font-medium text-amber-800">
              Contains:{' '}
              {item.allergens.map((a) => a.allergen.toLowerCase()).join(', ')}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between pt-1">
          <div className="text-sm font-bold text-stone-900">
            {item.variants.length > 0 ? `From ${displayPrice}` : displayPrice}
          </div>
          <Button
            size="sm"
            onClick={() => onSelect(item)}
            aria-label={`Add ${item.name}`}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add
          </Button>
        </div>
      </div>

      <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-stone-100">
        {primaryImage ? (
          <img
            src={primaryImage.url}
            alt={primaryImage.altText ?? item.name}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-stone-400">
            <Utensils className="h-7 w-7" aria-hidden="true" />
          </div>
        )}
      </div>
    </article>
  );
}
