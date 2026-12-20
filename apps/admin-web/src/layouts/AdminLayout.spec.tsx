import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/stores/auth-store';
import { AdminLayout } from './AdminLayout';

vi.mock('@/hooks/useAdminBranch', () => ({
  useAdminBranch: () => ({
    restaurants: [
      { id: 'r-1', name: 'Test Restro', slug: 'test-restro', status: 'ACTIVE' },
    ],
    branches: [
      {
        id: 'b-1',
        restaurantId: 'r-1',
        name: 'Andul',
        code: 'ADL',
        timezone: 'Asia/Kolkata',
        status: 'ACTIVE',
      },
    ],
    selectedRestaurantId: 'r-1',
    selectedBranchId: 'b-1',
    branchContext: {
      branch: {
        id: 'b-1',
        restaurantId: 'r-1',
        name: 'Andul',
        code: 'ADL',
        timezone: 'Asia/Kolkata',
        status: 'ACTIVE',
      },
      membershipId: 'm-1',
      tenantRole: 'OWNER',
      branchRole: null,
      permissions: ['restaurant:read', 'table:read', 'menu:manage'],
    },
    permissions: ['restaurant:read', 'table:read', 'menu:manage'],
    realtimeConnected: true,
    isLoading: false,
    setSelectedRestaurantId: vi.fn(),
    setSelectedBranchId: vi.fn(),
  }),
}));

describe('AdminLayout collapsible sidebar', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: {
        id: 'u-1',
        email: 'owner@example.com',
        name: 'Rajesh Pal',
        phone: null,
        isPlatformAdmin: false,
      },
      tokens: { accessToken: 'tok', refreshToken: 'ref' },
      selectedRestaurantId: 'r-1',
      selectedBranchId: 'b-1',
      sidebarCollapsed: false,
    });
  });

  it('toggles desktop sidebar between expanded and collapsed icon rail', () => {
    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <AdminLayout />
      </MemoryRouter>,
    );

    expect(screen.getByText('Workspace')).toBeInTheDocument();

    const collapseButtons = screen.getAllByRole('button', {
      name: 'Collapse sidebar',
    });
    fireEvent.click(collapseButtons[0]);

    expect(useAuthStore.getState().sidebarCollapsed).toBe(true);
    expect(screen.queryByText('Workspace')).not.toBeInTheDocument();

    const expandButtons = screen.getAllByRole('button', {
      name: 'Expand sidebar',
    });
    fireEvent.click(expandButtons[0]);

    expect(useAuthStore.getState().sidebarCollapsed).toBe(false);
    expect(screen.getByText('Workspace')).toBeInTheDocument();
  });
});
