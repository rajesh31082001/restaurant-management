import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TableCloseModal } from './TableCloseModal';

describe('TableCloseModal', () => {
  const unresolvedSession = {
    id: 'sess-1',
    tableNumber: 'T-04',
    unresolvedOrdersCount: 2,
    billTotal: '540.00',
    currency: 'INR',
  };

  it('blocks closing without billing override when unresolved orders remain', () => {
    const onConfirmClose = vi.fn();

    render(
      <TableCloseModal
        open={true}
        onClose={vi.fn()}
        session={unresolvedSession}
        canForceClose={false}
        isSubmitting={false}
        errorMessage={null}
        onConfirmClose={onConfirmClose}
      />,
    );

    expect(
      screen.getByText(/Unresolved order obligations detected/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Billing authorization \(`billing:manage`\) is required/i),
    ).toBeInTheDocument();

    const submitBtn = screen.getByRole('button', { name: /Close & Free Table/i });
    expect(submitBtn).toBeDisabled();
  });

  it('allows billing-authorized override once a mandatory audit reason is provided', () => {
    const onConfirmClose = vi.fn();

    render(
      <TableCloseModal
        open={true}
        onClose={vi.fn()}
        session={unresolvedSession}
        canForceClose={true}
        isSubmitting={false}
        errorMessage={null}
        onConfirmClose={onConfirmClose}
      />,
    );

    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);

    const forceBtn = screen.getByRole('button', { name: /Force Close Table/i });
    expect(forceBtn).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText(/Comped by manager/i), {
      target: { value: 'Settled in cash manually' },
    });
    expect(forceBtn).not.toBeDisabled();

    fireEvent.click(forceBtn);
    expect(onConfirmClose).toHaveBeenCalledWith({
      notes: undefined,
      force: true,
      forceReason: 'Settled in cash manually',
    });
  });
});
