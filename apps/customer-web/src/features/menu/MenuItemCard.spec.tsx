import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MenuItem } from '@/types/customer';
import { MenuItemCard } from './MenuItemCard';

const sampleItem: MenuItem = {
  id: 'item-1',
  categoryId: 'cat-1',
  category: { id: 'cat-1', name: 'Mains' },
  name: 'Paneer Butter Masala',
  description: 'Creamy tomato gravy with cottage cheese',
  basePrice: '280.00',
  effectivePrice: '260.00',
  dietaryType: 'VEG',
  spiceLevel: 'MILD',
  prepTimeMinutes: 15,
  isSoldOut: false,
  isOrderable: true,
  variants: [],
  addons: [],
  images: [],
  allergens: [{ id: 'alg-1', allergen: 'DAIRY', notes: 'Butter & cream' }],
};

describe('MenuItemCard', () => {
  it('renders dish info, allergen warning, and invokes onSelect when Add is clicked', () => {
    const onSelect = vi.fn();
    render(
      <MenuItemCard item={sampleItem} currency="INR" onSelect={onSelect} />,
    );

    expect(screen.getByText('Paneer Butter Masala')).toBeInTheDocument();
    expect(screen.getByText(/Contains: dairy/i)).toBeInTheDocument();
    expect(screen.getByText(/260\.00/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Add Paneer Butter Masala/i }),
    );
    expect(onSelect).toHaveBeenCalledWith(sampleItem);
  });
});
