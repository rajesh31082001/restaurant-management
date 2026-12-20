import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Check, CheckCheck, PlusCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { OrderComposerDialog } from '@/features/orders/OrderComposerDialog';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { hasPermission } from '@/lib/permissions';
import { formatTimeAgo } from '@/lib/utils';
import { adminApi } from '@/services/admin-api';
import type { WaiterCallStatus } from '@/types/admin';

export function WaiterCallsPage() {
  const queryClient = useQueryClient();
  const { selectedBranchId, permissions } = useAdminBranch();
  const canManage = hasPermission(permissions, 'table:manage');
  const canCreateOrder = hasPermission(permissions, 'order:create');

  const [filter, setFilter] = useState<'ALL' | WaiterCallStatus>('ALL');
  const [orderTarget, setOrderTarget] = useState<{
    id: string;
    tableNumber: string;
  } | null>(null);

  const callsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'waiter-calls', filter],
    queryFn: () =>
      adminApi.listWaiterCalls(
        selectedBranchId!,
        filter === 'ALL' ? undefined : filter,
      ),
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

  if (!selectedBranchId) return null;

  const calls = callsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Waiter Calls</h1>
          <p className="text-sm text-slate-500">
            Real-time assistance alerts triggered from customer table QR menus.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(['ALL', 'OPEN', 'ACKNOWLEDGED', 'RESOLVED'] as const).map((tab) => (
            <Button
              key={tab}
              size="sm"
              variant={filter === tab ? 'primary' : 'outline'}
              onClick={() => setFilter(tab)}
            >
              {tab}
            </Button>
          ))}
        </div>
      </div>

      {callsQuery.isLoading ? (
        <p className="text-sm text-slate-500">Loading waiter calls...</p>
      ) : calls.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-slate-500">
            No waiter calls matching filter <strong>{filter}</strong>.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {calls.map((call) => (
            <Card key={call.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-lg bg-amber-100 p-2 text-amber-700">
                    <BellRing className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">
                        Table {call.table.tableNumber}
                      </span>
                      <Badge
                        variant={
                          call.status === 'OPEN'
                            ? 'danger'
                            : call.status === 'ACKNOWLEDGED'
                              ? 'warning'
                              : 'success'
                        }
                      >
                        {call.status}
                      </Badge>
                      <span className="text-xs text-slate-500">
                        {formatTimeAgo(call.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-700">
                      {call.reason || 'Customer requested table assistance'}
                    </p>
                  </div>
                </div>

                {call.status !== 'RESOLVED' && (
                  <div className="flex flex-wrap items-center gap-2">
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
                    {canManage && call.status === 'OPEN' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={ackMutation.isPending}
                        onClick={() => ackMutation.mutate(call.id)}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Acknowledge
                      </Button>
                    )}
                    {canManage && (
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
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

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
