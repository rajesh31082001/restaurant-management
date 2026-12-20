import { describe, expect, it } from 'vitest';
import { getDefaultLandingPath, getVisibleNavItems } from './permissions';

describe('admin role-based navigation and landing resolution', () => {
  it('shows waiter floor, waiter calls, and orders without cashier or KDS edit routes', () => {
    const waiterPerms = [
      'restaurant:read',
      'branch:read',
      'menu:read',
      'table:read',
      'table:manage',
      'order:create',
      'order:read',
      'order:manage',
    ];

    const keys = getVisibleNavItems(waiterPerms).map((i) => i.key);
    expect(keys).toEqual(['overview', 'waiter', 'tables', 'waiter-calls', 'orders']);
    expect(keys).not.toContain('cashier');
    expect(keys).not.toContain('kitchen');
    expect(keys).not.toContain('menu');
    expect(getDefaultLandingPath(waiterPerms, 'WAITER')).toBe('/app/waiter');
  });

  it('routes kitchen staff to KDS and hides billing/table management views', () => {
    const kitchenPerms = [
      'restaurant:read',
      'branch:read',
      'menu:read',
      'order:read',
      'kitchen:read',
      'kitchen:update',
    ];

    const keys = getVisibleNavItems(kitchenPerms).map((i) => i.key);
    expect(keys).toEqual(['overview', 'orders', 'kitchen']);
    expect(getDefaultLandingPath(kitchenPerms, 'KITCHEN')).toBe('/app/kitchen');
  });

  it('routes cashier to cashier desk with table read and billing views', () => {
    const cashierPerms = [
      'restaurant:read',
      'branch:read',
      'table:read',
      'order:read',
      'billing:read',
      'billing:manage',
    ];

    const keys = getVisibleNavItems(cashierPerms).map((i) => i.key);
    expect(keys).toEqual([
      'overview',
      'tables',
      'waiter-calls',
      'orders',
      'cashier',
    ]);
    expect(getDefaultLandingPath(cashierPerms, 'CASHIER')).toBe('/app/cashier');
  });

  it('shows WhatsApp notifications and management views to branch managers/owners', () => {
    const managerPerms = [
      'restaurant:read',
      'branch:read',
      'branch:update',
      'menu:manage',
      'table:read',
      'order:read',
    ];

    const keys = getVisibleNavItems(managerPerms).map((i) => i.key);
    expect(keys).toContain('menu');
    expect(keys).toContain('notifications');
    expect(keys).toContain('management');
  });

  it('routes inventory managers directly to /app/inventory', () => {
    const invPerms = [
      'restaurant:read',
      'branch:read',
      'inventory:read',
      'inventory:manage',
    ];

    const keys = getVisibleNavItems(invPerms).map((i) => i.key);
    expect(keys).toEqual(['overview', 'inventory']);
    expect(getDefaultLandingPath(invPerms, 'INVENTORY_MANAGER')).toBe(
      '/app/inventory',
    );
  });

  it('shows reports and feedback navigation only to roles with report:read / branch:update', () => {
    const ownerPerms = ['restaurant:read', 'branch:read', 'report:read'];
    const keys = getVisibleNavItems(ownerPerms).map((i) => i.key);
    expect(keys).toContain('reports');
    expect(keys).toContain('feedback');
    expect(keys).not.toContain('platform');
  });

  it('exposes /app/platform only when isPlatformAdmin is true', () => {
    const ownerPerms = ['restaurant:read', 'branch:read'];
    expect(getVisibleNavItems(ownerPerms, false).map((i) => i.key)).not.toContain(
      'platform',
    );
    expect(getVisibleNavItems(ownerPerms, true).map((i) => i.key)).toContain(
      'platform',
    );
    expect(getDefaultLandingPath([], null, true)).toBe('/app/platform');
  });
});
