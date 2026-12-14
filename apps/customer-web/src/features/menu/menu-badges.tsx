import { Flame } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { DietaryType, SpiceLevel } from '@/types/customer';

const DIETARY_META: Record<
  DietaryType,
  { label: string; dotColor: string; variant: 'veg' | 'nonveg' }
> = {
  VEG: { label: 'Veg', dotColor: 'bg-emerald-600', variant: 'veg' },
  VEGAN: { label: 'Vegan', dotColor: 'bg-emerald-700', variant: 'veg' },
  EGG: { label: 'Egg', dotColor: 'bg-amber-600', variant: 'nonveg' },
  NON_VEG: { label: 'Non-Veg', dotColor: 'bg-rose-600', variant: 'nonveg' },
};

const SPICE_LABELS: Record<SpiceLevel, string> = {
  NONE: '',
  MILD: 'Mild',
  MEDIUM: 'Medium',
  HOT: 'Spicy',
  EXTRA_HOT: 'Extra Hot',
};

export function DietaryBadge({ type }: { type: DietaryType }) {
  const meta = DIETARY_META[type];
  return (
    <Badge variant={meta.variant}>
      <span
        className={`inline-block h-2 w-2 rounded-full ${meta.dotColor}`}
        aria-hidden="true"
      />
      {meta.label}
    </Badge>
  );
}

export function SpiceBadge({ level }: { level: SpiceLevel }) {
  const label = SPICE_LABELS[level];
  if (!label) return null;
  return (
    <Badge variant="spice">
      <Flame className="h-3 w-3" aria-hidden="true" />
      {label}
    </Badge>
  );
}
