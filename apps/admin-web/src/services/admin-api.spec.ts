import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminApi } from './admin-api';

describe('adminApi.listRestaurants', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('unwraps nested membership restaurant records into RestaurantSummary items', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            membershipId: 'mem-1',
            tenantRole: 'OWNER',
            joinedAt: '2026-12-18T16:08:02.368Z',
            branchMemberships: [{ branchId: 'br-1', role: 'BRANCH_MANAGER' }],
            restaurant: {
              id: '21522f43-84e3-4d54-aafa-3fadfa56000b',
              name: 'Test Restro',
              slug: 'spice-garden-kitchen',
              status: 'PENDING',
            },
          },
        ]),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    const restaurants = await adminApi.listRestaurants();

    expect(restaurants).toEqual([
      {
        id: '21522f43-84e3-4d54-aafa-3fadfa56000b',
        name: 'Test Restro',
        slug: 'spice-garden-kitchen',
        status: 'PENDING',
        myRole: 'OWNER',
      },
    ]);
  });

  it('groups flat branch menu items into each category while preserving flat items', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          branchId: 'br-1',
          categories: [
            {
              id: 'cat-1',
              name: 'Appetizers',
              description: null,
              menuId: 'm-1',
              displayOrder: 0,
              isActive: true,
            },
          ],
          items: [
            {
              id: 'item-1',
              categoryId: 'cat-1',
              name: 'Crispy Chilli Paneer',
              effectivePrice: '269.00',
              isAvailable: true,
              isSoldOut: false,
              variants: [],
              addons: [],
            },
          ],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    const menu = await adminApi.getBranchMenu('br-1');
    expect(menu.items).toHaveLength(1);
    expect(menu.categories[0].items).toHaveLength(1);
    expect(menu.categories[0].items[0].name).toBe('Crispy Chilli Paneer');
  });
});
