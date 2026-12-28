import { useQuery } from '@tanstack/react-query';
import {
  BellRing,
  ClipboardList,
  Receipt,
  UtensilsCrossed,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { hasPermission } from '@/lib/permissions';
import { formatMoney } from '@/lib/utils';
import { adminApi } from '@/services/admin-api';

export function OverviewPage() {
  const { selectedBranchId, branchContext, permissions } = useAdminBranch();

  const canReadTables = hasPermission(permissions, 'table:read');
  const canReadOrders = hasPermission(permissions, 'order:read');

  const tablesQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'tables'],
    queryFn: () => adminApi.listTables(selectedBranchId!),
    enabled: Boolean(selectedBranchId && canReadTables),
  });

  const sessionsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'sessions', 'active'],
    queryFn: () => adminApi.listBranchSessions(selectedBranchId!, true),
    enabled: Boolean(selectedBranchId && canReadTables),
  });

  const waiterCallsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'waiter-calls', 'OPEN'],
    queryFn: () => adminApi.listWaiterCalls(selectedBranchId!, 'OPEN'),
    enabled: Boolean(selectedBranchId && canReadTables),
  });

  const ordersQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'orders', 'active'],
    queryFn: () =>
      adminApi.listOrders(selectedBranchId!, { activeOnly: true, limit: 50 }),
    enabled: Boolean(selectedBranchId && canReadOrders),
  });

  if (!selectedBranchId || !branchContext) {
    return (
      <p className="text-sm text-slate-500">
        Select a restaurant and branch to load operational metrics.
      </p>
    );
  }

  const tables = tablesQuery.data ?? [];
  const occupiedCount = tables.filter((t) => t.status === 'OCCUPIED').length;
  const sessions = sessionsQuery.data ?? [];
  const billRequestedCount = sessions.filter(
    (s) => s.status === 'BILL_REQUESTED',
  ).length;
  const openWaiterCalls = waiterCallsQuery.data?.length ?? 0;
  const activeOrders = ordersQuery.data?.items ?? [];

  const liveRevenue = sessions.reduce(
    (sum, s) => sum + Number.parseFloat(s.billTotal || '0'),
    0,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {branchContext.branch.name}
          </h1>
          <p className="text-sm text-slate-500">
            Branch code <span className="font-mono">{branchContext.branch.code}</span> ·{' '}
            Timezone {branchContext.branch.timezone}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {branchContext.tenantRole && (
            <Badge variant="purple">{branchContext.tenantRole}</Badge>
          )}
          {branchContext.branchRole && (
            <Badge variant="info">{branchContext.branchRole}</Badge>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {canReadTables && (
          <Card>
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Occupied Tables
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {occupiedCount} / {tables.length}
                </p>
                <Link
                  to="/app/tables"
                  className="mt-1 inline-block text-xs font-medium text-orange-600 hover:underline"
                >
                  Open floor view →
                </Link>
              </div>
              <UtensilsCrossed className="h-8 w-8 text-orange-500" />
            </CardContent>
          </Card>
        )}

        {canReadTables && (
          <Card>
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Open Waiter Calls
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {openWaiterCalls}
                </p>
                <Link
                  to="/app/waiter-calls"
                  className="mt-1 inline-block text-xs font-medium text-orange-600 hover:underline"
                >
                  Respond to guests →
                </Link>
              </div>
              <BellRing className="h-8 w-8 text-amber-500" />
            </CardContent>
          </Card>
        )}

        {canReadOrders && (
          <Card>
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Active Orders
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {activeOrders.length}
                </p>
                <Link
                  to="/app/orders"
                  className="mt-1 inline-block text-xs font-medium text-orange-600 hover:underline"
                >
                  Manage orders →
                </Link>
              </div>
              <ClipboardList className="h-8 w-8 text-blue-600" />
            </CardContent>
          </Card>
        )}

        {canReadTables && (
          <Card>
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Open Checks ({billRequestedCount} Billed)
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {formatMoney(liveRevenue)}
                </p>
                {hasPermission(permissions, 'billing:read') && (
                  <Link
                    to="/app/cashier"
                    className="mt-1 inline-block text-xs font-medium text-orange-600 hover:underline"
                  >
                    Open cashier desk →
                  </Link>
                )}
              </div>
              <Receipt className="h-8 w-8 text-emerald-600" />
            </CardContent>
          </Card>
        )}
      </div>

      {canReadOrders && (
        <Card>
          <CardHeader className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              Live Branch Order Queue
            </h2>
            <span className="text-xs text-slate-500">
              Showing up to 50 non-terminal orders
            </span>
          </CardHeader>
          <CardContent>
            {activeOrders.length === 0 ? (
              <p className="text-sm text-slate-500">
                No active kitchen or service orders right now.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {activeOrders.slice(0, 8).map((order) => (
                  <div
                    key={order.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold text-slate-900">
                        {order.orderNumber}
                      </span>
                      <Badge>
                        {order.orderType === 'DELIVERY' || !order.table
                          ? 'DELIVERY'
                          : `Table ${order.table.tableNumber}`}
                      </Badge>
                      <Badge
                        variant={
                          order.status === 'READY'
                            ? 'success'
                            : order.status === 'PLACED'
                              ? 'warning'
                              : 'info'
                        }
                      >
                        {order.status}
                      </Badge>
                    </div>
                    <span className="font-semibold text-slate-800">
                      {formatMoney(order.totalAmount, order.currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
