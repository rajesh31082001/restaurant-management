export type AdminNavKey =
  | 'overview'
  | 'tables'
  | 'waiter-calls'
  | 'orders'
  | 'kitchen'
  | 'cashier'
  | 'inventory'
  | 'notifications'
  | 'reports'
  | 'management';

export interface AdminNavItem {
  key: AdminNavKey;
  label: string;
  path: string;
  requiredAnyPermissions: string[];
}

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  {
    key: 'overview',
    label: 'Overview',
    path: '/app/overview',
    requiredAnyPermissions: [
      'restaurant:read',
      'branch:read',
      'report:read',
    ],
  },
  {
    key: 'tables',
    label: 'Floor & Tables',
    path: '/app/tables',
    requiredAnyPermissions: ['table:read'],
  },
  {
    key: 'waiter-calls',
    label: 'Waiter Calls',
    path: '/app/waiter-calls',
    requiredAnyPermissions: ['table:read'],
  },
  {
    key: 'orders',
    label: 'Orders',
    path: '/app/orders',
    requiredAnyPermissions: ['order:read'],
  },
  {
    key: 'kitchen',
    label: 'Kitchen (KDS)',
    path: '/app/kitchen',
    requiredAnyPermissions: ['kitchen:read'],
  },
  {
    key: 'cashier',
    label: 'Cashier & Bills',
    path: '/app/cashier',
    requiredAnyPermissions: ['billing:read', 'billing:manage'],
  },
  {
    key: 'inventory',
    label: 'Inventory',
    path: '/app/inventory',
    requiredAnyPermissions: ['inventory:read', 'inventory:manage'],
  },
  {
    key: 'notifications',
    label: 'WhatsApp',
    path: '/app/notifications',
    requiredAnyPermissions: ['branch:update', 'restaurant:update'],
  },
  {
    key: 'reports',
    label: 'Reports & Excel',
    path: '/app/reports',
    requiredAnyPermissions: ['report:read'],
  },
  {
    key: 'management',
    label: 'Branch & Staff',
    path: '/app/management',
    requiredAnyPermissions: [
      'membership:read',
      'branch:update',
      'restaurant:update',
    ],
  },
];

export function hasPermission(
  permissions: readonly string[],
  permission: string,
): boolean {
  return permissions.includes(permission);
}

export function getVisibleNavItems(permissions: readonly string[]): AdminNavItem[] {
  return ADMIN_NAV_ITEMS.filter((item) =>
    item.requiredAnyPermissions.some((perm) => permissions.includes(perm)),
  );
}

export function getDefaultLandingPath(
  permissions: readonly string[],
  branchRole: string | null,
): string {
  if (branchRole === 'KITCHEN' && permissions.includes('kitchen:read')) {
    return '/app/kitchen';
  }
  if (
    branchRole === 'CASHIER' &&
    (permissions.includes('billing:read') || permissions.includes('billing:manage'))
  ) {
    return '/app/cashier';
  }
  if (branchRole === 'WAITER' && permissions.includes('table:read')) {
    return '/app/tables';
  }
  if (
    branchRole === 'INVENTORY_MANAGER' &&
    permissions.includes('inventory:read')
  ) {
    return '/app/inventory';
  }
  const visible = getVisibleNavItems(permissions);
  return visible[0]?.path ?? '/app/overview';
}
