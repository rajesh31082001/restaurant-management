import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellRing,
  Check,
  CheckCheck,
  ConciergeBell,
  PlusCircle,
  UtensilsCrossed,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { OrderComposerDialog } from '@/features/orders/OrderComposerDialog';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { hasPermission } from '@/lib/permissions';
import { formatMoney, formatTimeAgo } from '@/lib/utils';
import { adminApi } from '@/services/admin-api';
import type { BranchSessionSummary } from '@/types/admin';

interface OrderTargetTable {
  id: string;
  tableNumber: string;
}

export function WaiterDashboardPage() {
  const queryClient = useQueryClient();
  const { selectedBranchId, permissions } = useAdminBranch();

  const canManageTables = hasPermission(permissions, 'table:manage');
  const canCreateOrder = hasPermission(permissions, 'order:create');
  const canManageOrders = hasPermission(permissions, 'order:manage');

  const [tableFilter, setTableFilter] = useState<'ALL' | 'CALLING' | 'ACTIVE'>(
    'ALL',
  );
  const [orderTarget, setOrderTarget] = useState<OrderTargetTable | null>(null);

  const callsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'waiter-calls', 'active'],
    queryFn: () => adminApi.listWaiterCalls(selectedBranchId!),
    enabled: Boolean(selectedBranchId),
  });

  const tablesQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'tables'],
    queryFn: () => adminApi.listTables(selectedBranchId!),
    enabled: Boolean(selectedBranchId),
  });

  const sessionsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'sessions', 'active'],
    queryFn: () => adminApi.listBranchSessions(selectedBranchId!, true),
    enabled: Boolean(selectedBranchId),
  });

  const ordersQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'orders', 'active'],
    queryFn: () =>
      adminApi.listOrders(selectedBranchId!, { activeOnly: true, limit: 50 }),
    enabled: Boolean(selectedBranchId),
  });

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ['branch', selectedBranchId] });

  const ackMutation = useMutation({
    mutationFn: (callId: string) =>
      adminApi.acknowledgeWaiterCall(selectedBranchId!, callId),
    onSuccess: refresh,
  });

  const resolveMutation = useMutation({
    mutationFn: (callId: string) =>
      adminApi.resolveWaiterCall(selectedBranchId!, callId),
    onSuccess: refresh,
  });

  const openSessionMutation = useMutation({
    mutationFn: (tableId: string) =>
      adminApi.openTableSession(selectedBranchId!, tableId, { guestCount: 2 }),
    onSuccess: refresh,
  });

  const serveOrderMutation = useMutation({
    mutationFn: (orderId: string) =>
      adminApi.transitionOrderStatus(selectedBranchId!, orderId, 'SERVED'),
    onSuccess: refresh,
  });

  if (!selectedBranchId) return null;

  const activeCalls = (callsQuery.data ?? []).filter(
    (c) => c.status !== 'RESOLVED',
  );
  const readyOrders = (ordersQuery.data?.items ?? []).filter(
    (o) => o.status === 'READY',
  );
  const tables = tablesQuery.data ?? [];
  const sessions = sessionsQuery.data ?? [];
  const sessionByTableId = new Map<string, BranchSessionSummary>(
    sessions.map((s) => [s.tableId, s]),
  );
  const callingTableIds = new Set(activeCalls.map((c) => c.tableId));

  const visibleTables = tables.filter((table) => {
    if (!table.isActive) return false;
    if (tableFilter === 'CALLING') return callingTableIds.has(table.id);
    if (tableFilter === 'ACTIVE') return sessionByTableId.has(table.id);
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Waiter Desk</h1>
          <p className="text-sm text-slate-500">
            Live table calls, ready-to-serve dishes, and one-tap table order
            entry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={activeCalls.length > 0 ? 'danger' : 'default'}>
            {activeCalls.length} Calling
          </Badge>
          <Badge variant={readyOrders.length > 0 ? 'success' : 'default'}>
            {readyOrders.length} Ready to Serve
          </Badge>
        </div>
      </div>

      {/* Calling Tables Queue */}
      <Card
        className={
          activeCalls.length > 0
            ? 'border-amber-300 bg-amber-50/40'
            : undefined
        }
      >
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellRing
              className={`h-5 w-5 ${
                activeCalls.length > 0
                  ? 'animate-pulse text-rose-600'
                  : 'text-slate-400'
              }`}
            />
            <h2 className="text-base font-bold text-slate-900">
              Tables Calling Waiter ({activeCalls.length})
            </h2>
          </div>
        </CardHeader>
        <CardContent>
          {activeCalls.length === 0 ? (
            <p className="text-sm text-slate-500">
              No active waiter calls right now. New customer QR calls appear
              here automatically.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {activeCalls.map((call) => (
                <div
                  key={call.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-white p-3.5 shadow-2xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-bold text-slate-900">
                        Table {call.table.tableNumber}
                      </span>
                      <Badge
                        variant={
                          call.status === 'OPEN' ? 'danger' : 'warning'
                        }
                      >
                        {call.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {call.table.floorArea ? `${call.table.floorArea} · ` : ''}
                      {formatTimeAgo(call.createdAt)}
                    </p>
                    <p className="mt-2 text-sm text-slate-700">
                      {call.reason || 'Customer requested table assistance'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canCreateOrder && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() =>
                          setOrderTarget({
                            id: call.tableId,
                            tableNumber: call.table.tableNumber,
                          })
                        }
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        Take Order
                      </Button>
                    )}
                    {canManageTables && call.status === 'OPEN' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={ackMutation.isPending}
                        onClick={() => ackMutation.mutate(call.id)}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Ack
                      </Button>
                    )}
                    {canManageTables && (
                      <Button
                        size="sm"
                        variant="success"
                        disabled={resolveMutation.isPending}
                        onClick={() => resolveMutation.mutate(call.id)}
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Resolve
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Ready to Serve Queue */}
      {readyOrders.length > 0 && (
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardHeader className="flex flex-row items-center gap-2">
            <ConciergeBell className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              Ready in Kitchen ({readyOrders.length})
            </h2>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {readyOrders.map((order) => (
              <div
                key={order.id}
                className="flex flex-col justify-between gap-2 rounded-xl border border-emerald-200 bg-white p-3.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {order.orderType === 'DELIVERY' || !order.table
                        ? 'DELIVERY'
                        : `Table ${order.table.tableNumber}`}{' '}
                      · {order.orderNumber}
                    </span>
                    <Badge variant="success">READY</Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {order.items
                      .map((item) => `${item.quantity}x ${item.itemName}`)
                      .join(', ')}
                  </p>
                </div>
                {canManageOrders && (
                  <Button
                    size="sm"
                    variant="success"
                    disabled={serveOrderMutation.isPending}
                    onClick={() => serveOrderMutation.mutate(order.id)}
                  >
                    Mark Served
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Associated Branch Tables for Taking Orders */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <UtensilsCrossed className="h-4 w-4 text-slate-500" />
            Branch Tables — Take Order
          </h2>
          <div className="flex gap-1.5">
            {(['ALL', 'CALLING', 'ACTIVE'] as const).map((tab) => (
              <Button
                key={tab}
                size="sm"
                variant={tableFilter === tab ? 'primary' : 'outline'}
                onClick={() => setTableFilter(tab)}
              >
                {tab === 'ALL'
                  ? 'All Active'
                  : tab === 'CALLING'
                    ? 'Calling Only'
                    : 'Occupied'}
              </Button>
            ))}
          </div>
        </div>

        {tablesQuery.isLoading ? (
          <p className="text-sm text-slate-500">Loading branch tables...</p>
        ) : visibleTables.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-sm text-slate-500">
              No tables match this filter in the selected branch.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleTables.map((table) => {
              const session = sessionByTableId.get(table.id) ?? null;
              const isCalling = callingTableIds.has(table.id);

              return (
                <Card
                  key={table.id}
                  className={isCalling ? 'border-rose-300' : undefined}
                >
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">
                            Table {table.tableNumber}
                          </h3>
                          {isCalling && (
                            <Badge variant="danger">
                              <BellRing className="h-3 w-3" />
                              Calling
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {table.label ?? 'Main Dining'} · {table.capacity}{' '}
                          seats
                          {table.floorArea ? ` · ${table.floorArea}` : ''}
                        </p>
                      </div>
                      <Badge variant={session ? 'info' : 'success'}>
                        {session ? session.status : 'AVAILABLE'}
                      </Badge>
                    </div>

                    {session ? (
                      <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                        <span>
                          Orders: <strong>{session.ordersCount}</strong>
                        </span>
                        <span className="font-bold text-slate-900">
                          {formatMoney(session.billTotal, session.currency)}
                        </span>
                      </div>
                    ) : (
                      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                        Vacant — taking an order automatically opens a session.
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {canCreateOrder && table.status !== 'OUT_OF_SERVICE' && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() =>
                            setOrderTarget({
                              id: table.id,
                              tableNumber: table.tableNumber,
                            })
                          }
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          Take Order
                        </Button>
                      )}
                      {!session &&
                        canManageTables &&
                        table.status !== 'OUT_OF_SERVICE' && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={openSessionMutation.isPending}
                            onClick={() => openSessionMutation.mutate(table.id)}
                          >
                            Seat Guests
                          </Button>
                        )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {orderTarget && (
        <OrderComposerDialog
          open={Boolean(orderTarget)}
          onClose={() => setOrderTarget(null)}
          branchId={selectedBranchId}
          tableId={orderTarget.id}
          tableNumber={orderTarget.tableNumber}
        />
      )}
    </div>
  );
}
