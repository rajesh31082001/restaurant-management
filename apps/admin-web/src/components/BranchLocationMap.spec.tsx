import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BranchLocationMap } from './BranchLocationMap';

describe('BranchLocationMap', () => {
  it('accepts whole-number and decimal delivery radius, dine-in fence, and coordinates without HTML5 step mismatch', () => {
    render(
      <BranchLocationMap
        latitude="22.579179"
        longitude="88.235931"
        dineInMeters="150"
        deliveryKm="1"
        allowDelivery={true}
        onChangeLatitude={vi.fn()}
        onChangeLongitude={vi.fn()}
        onChangeDineInMeters={vi.fn()}
        onChangeDeliveryKm={vi.fn()}
        onChangeAllowDelivery={vi.fn()}
      />,
    );

    const latInput = screen.getByDisplayValue('22.579179') as HTMLInputElement;
    const lngInput = screen.getByDisplayValue('88.235931') as HTMLInputElement;
    const dineInInput = screen.getByDisplayValue('150') as HTMLInputElement;
    const deliveryInput = screen.getByDisplayValue('1') as HTMLInputElement;

    expect(latInput.checkValidity()).toBe(true);
    expect(lngInput.checkValidity()).toBe(true);
    expect(dineInInput.checkValidity()).toBe(true);
    expect(deliveryInput.checkValidity()).toBe(true);
  });
});
