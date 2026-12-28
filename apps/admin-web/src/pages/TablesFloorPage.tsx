import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellRing,
  Copy,
  Download,
  ExternalLink,
  Plus,
  PlusCircle,
  QrCode,
  Receipt,
  RefreshCw,
  UserCheck,
  Users,
} from 'lucide-react';
import { BranchDeliveryLinkBox } from '@/components/BranchDeliveryLinkBox';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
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
  const { selectedBranchId, branchContext, permissions } = useAdminBranch();

  const canManageTables = hasPermission(permissions, 'table:manage');
  const canCreateOrder = hasPermission(permissions, 'order:create');
  const canForceClose = hasPermission(permissions, 'billing:manage');
  const canCloseTable = canManageTables || canForceClose;
  const isOwnerOrBranchAdmin =
    branchContext?.tenantRole === 'OWNER' ||
    branchContext?.tenantRole === 'RESTAURANT_ADMIN' ||
    branchContext?.branchRole === 'BRANCH_MANAGER';
  const canConfigureTablesAndQr = canManageTables && isOwnerOrBranchAdmin;

  const [orderModalTable, setOrderModalTable] = useState<BranchTable | null>(
    null,
  );
  const [closeSessionTarget, setCloseSessionTarget] =
    useState<CloseableSessionInfo | null>(null);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [tableNumber, setTableNumber] = useState('');
  const [tableLabel, setTableLabel] = useState('');
  const [tableCapacity, setTableCapacity] = useState('4');
  const [floorArea, setFloorArea] = useState('Main Dining');
  const [createError, setCreateError] = useState<string | null>(null);
  const [qrModalTable, setQrModalTable] = useState<BranchTable | null>(null);
  const [copiedQr, setCopiedQr] = useState(false);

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

  const createTableMutation = useMutation({
    mutationFn: () =>
      adminApi.createTable(selectedBranchId!, {
        tableNumber: tableNumber.trim(),
        label: tableLabel.trim() || undefined,
        capacity: Number.parseInt(tableCapacity, 10) || 4,
        floorArea: floorArea.trim() || undefined,
        generateQr: true,
      }),
    onSuccess: (created) => {
      setCreateOpen(false);
      setTableNumber('');
      setTableLabel('');
      setTableCapacity('4');
      setCreateError(null);
      void refresh();
      setQrModalTable(created);
    },
    onError: (err) => {
      setCreateError(
        err instanceof Error ? err.message : 'Failed to create table',
      );
    },
  });

  const qrQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'tables', qrModalTable?.id, 'qr'],
    queryFn: () => adminApi.getTableQr(selectedBranchId!, qrModalTable!.id),
    enabled: Boolean(selectedBranchId && qrModalTable?.id),
  });

  const regenerateQrMutation = useMutation({
    mutationFn: (tableId: string) =>
      adminApi.regenerateTableQr(selectedBranchId!, tableId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId, 'tables', qrModalTable?.id, 'qr'],
      });
      void refresh();
    },
  });

  const handleCreateTableSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!tableNumber.trim()) return;
    setCreateError(null);
    createTableMutation.mutate();
  };

  if (!selectedBranchId) return null;

  const tables = tablesQuery.data ?? [];
  const sessions = sessionsQuery.data ?? [];
  const sessionByTableId = new Map<string, BranchSessionSummary>(
    sessions.map((s) => [s.tableId, s]),
  );
  const waiters = waitersQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Floor & Table Operations
          </h1>
          <p className="text-sm text-slate-500">
            Create tables, generate & download table QR codes, open dining
            sessions, assign waiters, and take table orders.
          </p>
        </div>

        {canConfigureTablesAndQr && (
          <Button
            variant="primary"
            onClick={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Create Table & QR
          </Button>
        )}
      </div>

      {selectedBranchId && branchContext?.branch?.deliveryToken && (
        <BranchDeliveryLinkBox
          branchId={selectedBranchId}
          restaurantId={branchContext.branch.restaurantId}
          deliveryToken={branchContext.branch.deliveryToken}
          canRegenerate={isOwnerOrBranchAdmin}
        />
      )}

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

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setCopiedQr(false);
                        setQrModalTable(table);
                      }}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      QR Code
                    </Button>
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

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Table & Generate QR Code"
      >
        <form onSubmit={handleCreateTableSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Table Number *
              </label>
              <Input
                required
                value={tableNumber}
                onChange={(e) => setTableNumber(e.target.value)}
                placeholder="e.g. T-01"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Capacity (Seats)
              </label>
              <Input
                type="number"
                min={1}
                max={50}
                value={tableCapacity}
                onChange={(e) => setTableCapacity(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Label (Optional)
              </label>
              <Input
                value={tableLabel}
                onChange={(e) => setTableLabel(e.target.value)}
                placeholder="e.g. Window Corner"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Floor / Zone
              </label>
              <Input
                value={floorArea}
                onChange={(e) => setFloorArea(e.target.value)}
                placeholder="e.g. Main Dining"
              />
            </div>
          </div>

          {createError && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {createError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={createTableMutation.isPending || !tableNumber.trim()}
            >
              {createTableMutation.isPending
                ? 'Creating...'
                : 'Create Table & QR'}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(qrModalTable)}
        onClose={() => setQrModalTable(null)}
        title={
          qrModalTable
            ? `Table ${qrModalTable.tableNumber} — Ordering QR Code`
            : 'Table QR Code'
        }
      >
        {qrQuery.isLoading ? (
          <p className="text-sm text-slate-500">Generating QR code preview...</p>
        ) : qrQuery.error ? (
          <div className="space-y-3">
            <p className="text-sm text-rose-600">
              {(qrQuery.error as Error).message}
            </p>
            {canConfigureTablesAndQr && qrModalTable && (
              <Button
                variant="primary"
                disabled={regenerateQrMutation.isPending}
                onClick={() => regenerateQrMutation.mutate(qrModalTable.id)}
              >
                <RefreshCw className="h-4 w-4" />
                Generate Fresh QR Token
              </Button>
            )}
          </div>
        ) : qrQuery.data && qrModalTable ? (
          <div className="space-y-4">
            <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 p-4">
              <img
                src={qrQuery.data.dataUrl}
                alt={`QR Code for Table ${qrModalTable.tableNumber}`}
                className="h-56 w-56 rounded-lg bg-white p-2 shadow-xs"
              />
              <p className="mt-2 text-xs font-semibold text-slate-700">
                Table {qrQuery.data.tableNumber}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Customer Ordering Link
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded bg-white px-2 py-1 text-xs text-slate-800">
                  {qrQuery.data.qrUrl}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void navigator.clipboard.writeText(qrQuery.data!.qrUrl);
                    setCopiedQr(true);
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copiedQr ? 'Copied' : 'Copy'}
                </Button>
                <a
                  href={qrQuery.data.qrUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open
                </a>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void adminApi.downloadTableQr(
                      selectedBranchId,
                      qrModalTable.id,
                      'png',
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PNG
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void adminApi.downloadTableQr(
                      selectedBranchId,
                      qrModalTable.id,
                      'svg',
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" />
                  Download SVG
                </Button>
              </div>

              {canConfigureTablesAndQr && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={regenerateQrMutation.isPending}
                  onClick={() => regenerateQrMutation.mutate(qrModalTable.id)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {regenerateQrMutation.isPending
                    ? 'Regenerating...'
                    : 'Regenerate QR'}
                </Button>
              )}
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
