import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, PlusCircle, Receipt, UserCheck, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { OrderComposerDialog } from '@/features/orders/OrderComposerDialog';
import {
  TableCloseModal,
  type CloseableSessionInfo,
} from '@/features/tables/TableCloseModal';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { hasPermission } from '@/lib/permissions';
import { formatMoney, formatTimeAgo } from '@/lib/utils';
import { adminApi } from '@/services/admin-api';
import type { BranchSessionSummary, BranchTable } from '@/types/admin';

export function TablesFloorPage() {
  const queryClient = useQueryClient();
  const { selectedBranchId, permissions } = useAdminBranch();

  const canManageTables = hasPermission(permissions, 'table:manage');
  const canCreateOrder = hasPermission(permissions, 'order:create');
  const canForceClose = hasPermission(permissions, 'billing:manage');
  const canCloseTable = canManageTables || canForceClose;

  const [orderModalTable, setOrderModalTable] = useState<BranchTable | null>(
    null,
  );
  const [closeSessionTarget, setCloseSessionTarget] =
    useState<CloseableSessionInfo | null>(null);
  const [closeError, setCloseError] = useState<string | null>(null);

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

  const waitersQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'waiters'],
    queryFn: () => adminApi.listAssignableWaiters(selectedBranchId!),
    enabled: Boolean(selectedBranchId && canManageTables),
  });

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ['branch', selectedBranchId] });

  const openSessionMutation = useMutation({
    mutationFn: (tableId: string) =>
      adminApi.openTableSession(selectedBranchId!, tableId, { guestCount: 2 }),
    onSuccess: refresh,
  });

  const assignWaiterMutation = useMutation({
    mutationFn: ({
      sessionId,
      assignedWaiterId,
    }: {
      sessionId: string;
      assignedWaiterId: string | null;
    }) => adminApi.assignWaiter(selectedBranchId!, sessionId, assignedWaiterId),
    onSuccess: refresh,
  });

  const requestBillMutation = useMutation({
    mutationFn: (sessionId: string) =>
      adminApi.requestBill(selectedBranchId!, sessionId),
    onSuccess: refresh,
  });

  const closeSessionMutation = useMutation({
    mutationFn: (payload: {
      sessionId: string;
      notes?: string;
      force?: boolean;
      forceReason?: string;
    }) =>
      adminApi.closeSession(selectedBranchId!, payload.sessionId, {
        notes: payload.notes,
        force: payload.force,
        forceReason: payload.forceReason,
      }),
    onSuccess: () => {
      setCloseSessionTarget(null);
      setCloseError(null);
      void refresh();
    },
    onError: (err) => {
      setCloseError(
        err instanceof Error ? err.message : 'Unable to close table session',
      );
    },
  });

  if (!selectedBranchId) return null;

  const tables = tablesQuery.data ?? [];
  const sessions = sessionsQuery.data ?? [];
  const sessionByTableId = new Map<string, BranchSessionSummary>(
    sessions.map((s) => [s.tableId, s]),
  );
  const waiters = waitersQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Floor & Table Operations
        </h1>
        <p className="text-sm text-slate-500">
          Open dining sessions, assign waiters, take table orders, process bill
          requests, and close settled tables safely.
        </p>
      </div>

      {tablesQuery.isLoading ? (
        <p className="text-sm text-slate-500">Loading branch tables...</p>
      ) : tables.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-slate-500">
            No tables configured in this branch yet.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {tables.map((table) => {
            const session = sessionByTableId.get(table.id) ?? null;
            const statusVariant =
              table.status === 'OUT_OF_SERVICE'
                ? 'danger'
                : session?.status === 'BILL_REQUESTED'
                  ? 'warning'
                  : table.status === 'OCCUPIED'
                    ? 'info'
                    : 'success';

            return (
              <Card key={table.id} className="flex flex-col justify-between">
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-bold text-slate-900">
                          Table {table.tableNumber}
                        </h2>
                        <Badge variant={statusVariant}>
                          {session?.status === 'BILL_REQUESTED'
                            ? 'BILL REQUESTED'
                            : table.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500">
                        {table.label ?? 'Main Dining'} · {table.capacity} seats
                        {table.floorArea ? ` · ${table.floorArea}` : ''}
                      </p>
                    </div>

                    {session && session.openWaiterCallsCount > 0 && (
                      <Badge variant="danger">
                        <BellRing className="h-3 w-3" />
                        {session.openWaiterCallsCount} Call
                      </Badge>
                    )}
                  </div>

                  {session ? (
                    <div className="space-y-2.5 rounded-xl bg-slate-50 p-3 text-xs">
                      <div className="flex items-center justify-between text-slate-600">
                        <span className="flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          Opened {formatTimeAgo(session.openedAt)}
                        </span>
                        <span className="font-bold text-slate-900">
                          {formatMoney(session.billTotal, session.currency)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-slate-600">
                        <span>
                          Orders: <strong>{session.ordersCount}</strong> (
                          {session.unresolvedOrdersCount} unresolved)
                        </span>
                      </div>

                      {canManageTables ? (
                        <div className="pt-1">
                          <label className="mb-1 flex items-center gap-1 font-semibold text-slate-600">
                            <UserCheck className="h-3.5 w-3.5" />
                            Assigned Waiter
                          </label>
                          <select
                            className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900"
                            value={session.assignedWaiterId ?? ''}
                            onChange={(e) =>
                              assignWaiterMutation.mutate({
                                sessionId: session.id,
                                assignedWaiterId: e.target.value || null,
                              })
                            }
                          >
                            <option value="">Unassigned</option>
                            {waiters.map((w) => (
                              <option key={w.userId} value={w.userId}>
                                {w.name} ({w.branchRole ?? w.tenantRole})
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <p className="text-slate-600">
                          Waiter:{' '}
                          <strong>
                            {session.assignedWaiter?.name ?? 'Unassigned'}
                          </strong>
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
                      Vacant — ready for walk-in seating or QR scan.
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {!session &&
                      canManageTables &&
                      table.isActive &&
                      table.status !== 'OUT_OF_SERVICE' && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={openSessionMutation.isPending}
                          onClick={() => openSessionMutation.mutate(table.id)}
                        >
                          Open Session
                        </Button>
                      )}

                    {canCreateOrder &&
                      table.isActive &&
                      table.status !== 'OUT_OF_SERVICE' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setOrderModalTable(table)}
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          Take Order
                        </Button>
                      )}

                    {session &&
                      session.status === 'OPEN' &&
                      (canManageTables || canForceClose) && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={requestBillMutation.isPending}
                          onClick={() => requestBillMutation.mutate(session.id)}
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          Request Bill
                        </Button>
                      )}

                    {session && canCloseTable && (
                      <Button
                        size="sm"
                        variant={session.canCloseNormally ? 'success' : 'outline'}
                        onClick={() => {
                          setCloseError(null);
                          setCloseSessionTarget({
                            id: session.id,
                            tableNumber: table.tableNumber,
                            unresolvedOrdersCount: session.unresolvedOrdersCount,
                            billTotal: session.billTotal,
                            currency: session.currency,
                          });
                        }}
                      >
                        Close Table
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {orderModalTable && (
        <OrderComposerDialog
          open={Boolean(orderModalTable)}
          onClose={() => setOrderModalTable(null)}
          branchId={selectedBranchId}
          tableId={orderModalTable.id}
          tableNumber={orderModalTable.tableNumber}
        />
      )}

      <TableCloseModal
        open={Boolean(closeSessionTarget)}
        onClose={() => setCloseSessionTarget(null)}
        session={closeSessionTarget}
        canForceClose={canForceClose}
        isSubmitting={closeSessionMutation.isPending}
        errorMessage={closeError}
        onConfirmClose={(payload) => {
          if (!closeSessionTarget) return;
          closeSessionMutation.mutate({
            sessionId: closeSessionTarget.id,
            ...payload,
          });
        }}
      />
    </div>
  );
}
