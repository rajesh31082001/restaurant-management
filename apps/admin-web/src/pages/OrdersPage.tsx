import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, Plus, Utensils } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { OrderComposerDialog } from '@/features/orders/OrderComposerDialog';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { hasPermission } from '@/lib/permissions';
import { formatMoney, formatTimeAgo } from '@/lib/utils';
import { adminApi } from '@/services/admin-api';
import type { StaffOrder } from '@/types/admin';

export function OrdersPage() {
  const queryClient = useQueryClient();
  const { selectedBranchId, permissions } = useAdminBranch();

  const canCreateOrder = hasPermission(permissions, 'order:create');
  const canManageOrder = hasPermission(permissions, 'order:manage');
  const canAcceptKitchen =
    hasPermission(permissions, 'kitchen:update') || canManageOrder;
  const canCompleteOrder =
    canManageOrder || hasPermission(permissions, 'billing:manage');

  const [activeOnly, setActiveOnly] = useState(true);
  const [addTargetOrder, setAddTargetOrder] = useState<StaffOrder | null>(null);
  const [cancelTargetOrder, setCancelTargetOrder] = useState<StaffOrder | null>(
    null,
  );
  const [cancelReason, setCancelReason] = useState('');

  const ordersQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'orders', activeOnly ? 'active' : 'all'],
    queryFn: () =>
      adminApi.listOrders(selectedBranchId!, { activeOnly, limit: 50 }),
    enabled: Boolean(selectedBranchId),
  });

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ['branch', selectedBranchId] });

  const acceptMutation = useMutation({
    mutationFn: (orderId: string) =>
      adminApi.acceptOrder(selectedBranchId!, orderId, {
        estimatedPrepMinutes: 15,
      }),
    onSuccess: refresh,
  });

  const transitionMutation = useMutation({
    mutationFn: ({
      orderId,
      status,
    }: {
      orderId: string;
      status: 'SERVED' | 'COMPLETED';
    }) => adminApi.transitionOrderStatus(selectedBranchId!, orderId, status),
    onSuccess: refresh,
  });

  const cancelMutation = useMutation({
    mutationFn: ({ orderId, reason }: { orderId: string; reason: string }) =>
      adminApi.cancelOrder(selectedBranchId!, orderId, reason),
    onSuccess: () => {
      setCancelTargetOrder(null);
      setCancelReason('');
      void refresh();
    },
  });

  if (!selectedBranchId) return null;

  const orders = ordersQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Branch Order Queue
          </h1>
          <p className="text-sm text-slate-500">
            View live table orders, append additional dishes, mark dishes served,
            or perform authorized cancellations.
          </p>
        </div>

        <div className="flex gap-2">
          <Button
            size="sm"
            variant={activeOnly ? 'primary' : 'outline'}
            onClick={() => setActiveOnly(true)}
          >
            Active Orders
          </Button>
          <Button
            size="sm"
            variant={!activeOnly ? 'primary' : 'outline'}
            onClick={() => setActiveOnly(false)}
          >
            All Orders
          </Button>
        </div>
      </div>

      {ordersQuery.isLoading ? (
        <p className="text-sm text-slate-500">Loading branch orders...</p>
      ) : orders.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-slate-500">
            No orders found for this view.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const isTerminal =
              order.status === 'COMPLETED' ||
              order.status === 'CANCELLED' ||
              order.status === 'REJECTED';
            const canCancel =
              canManageOrder &&
              (order.status === 'PLACED' ||
                order.status === 'ACCEPTED' ||
                order.status === 'PREPARING');

            return (
              <Card key={order.id}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-bold text-slate-900">
                        {order.orderNumber}
                      </span>
                      <Badge variant="info">
                        {order.orderType === 'DELIVERY' || !order.table
                          ? 'DELIVERY'
                          : `Table ${order.table.tableNumber}`}
                      </Badge>
                      <Badge
                        variant={
                          order.status === 'READY' || order.status === 'COMPLETED'
                            ? 'success'
                            : order.status === 'PLACED'
                              ? 'warning'
                              : isTerminal
                                ? 'danger'
                                : 'default'
                        }
                      >
                        {order.status}
                      </Badge>
                      <span className="text-xs text-slate-500">
                        {formatTimeAgo(order.placedAt)}
                      </span>
                    </div>

                    <span className="text-base font-bold text-slate-900">
                      {formatMoney(order.totalAmount, order.currency)}
                    </span>
                  </div>

                  <div className="rounded-lg bg-slate-50 p-3 text-xs">
                    <ul className="space-y-1">
                      {order.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-slate-700"
                        >
                          <span>
                            <strong>{item.quantity}×</strong> {item.itemName}
                            {item.variantName ? ` (${item.variantName})` : ''}
                            {item.addons.length > 0
                              ? ` + ${item.addons.map((a) => a.addonName).join(', ')}`
                              : ''}
                          </span>
                          <span className="font-medium">
                            {formatMoney(item.totalPrice, order.currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {order.orderType === 'DELIVERY' && order.deliveryAddress && (
                      <p className="mt-2 border-t border-slate-200 pt-1.5 font-medium text-sky-800">
                        Delivery Address: {order.deliveryAddress}
                        {order.distanceMeters !== null &&
                        order.distanceMeters !== undefined
                          ? ` (${(order.distanceMeters / 1000).toFixed(2)} km away)`
                          : ''}
                      </p>
                    )}
                    {order.specialInstructions && (
                      <p className="mt-2 border-t border-slate-200 pt-1.5 font-medium text-amber-800">
                        Note: {order.specialInstructions}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canCreateOrder && !isTerminal && order.tableId && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setAddTargetOrder(order)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Items
                      </Button>
                    )}

                    {canAcceptKitchen && order.status === 'PLACED' && (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={acceptMutation.isPending}
                        onClick={() => acceptMutation.mutate(order.id)}
                      >
                        Accept to Kitchen
                      </Button>
                    )}

                    {canManageOrder && order.status === 'READY' && (
                      <Button
                        size="sm"
                        variant="success"
                        disabled={transitionMutation.isPending}
                        onClick={() =>
                          transitionMutation.mutate({
                            orderId: order.id,
                            status: 'SERVED',
                          })
                        }
                      >
                        <Utensils className="h-3.5 w-3.5" />
                        Mark Served
                      </Button>
                    )}

                    {canCompleteOrder && order.status === 'SERVED' && (
                      <Button
                        size="sm"
                        variant="default"
                        disabled={transitionMutation.isPending}
                        onClick={() =>
                          transitionMutation.mutate({
                            orderId: order.id,
                            status: 'COMPLETED',
                          })
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Complete / Settle
                      </Button>
                    )}

                    {canCancel && (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => setCancelTargetOrder(order)}
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Cancel Order
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {addTargetOrder && addTargetOrder.tableId && (
        <OrderComposerDialog
          open={Boolean(addTargetOrder)}
          onClose={() => setAddTargetOrder(null)}
          branchId={selectedBranchId}
          tableId={addTargetOrder.tableId}
          tableNumber={addTargetOrder.table?.tableNumber ?? 'DELIVERY'}
          existingOrderId={addTargetOrder.id}
          existingOrderNumber={addTargetOrder.orderNumber}
        />
      )}

      <Dialog
        open={Boolean(cancelTargetOrder)}
        onClose={() => setCancelTargetOrder(null)}
        title={`Cancel ${cancelTargetOrder?.orderNumber ?? 'Order'}`}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Provide an auditable cancellation reason (minimum 3 characters). Active
            kitchen tickets for this order will also be cancelled.
          </p>
          <Input
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="e.g. Guest changed mind / Item out of stock"
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setCancelTargetOrder(null)}
            >
              Keep Order
            </Button>
            <Button
              variant="destructive"
              disabled={cancelReason.trim().length < 3 || cancelMutation.isPending}
              onClick={() => {
                if (!cancelTargetOrder) return;
                cancelMutation.mutate({
                  orderId: cancelTargetOrder.id,
                  reason: cancelReason.trim(),
                });
              }}
            >
              Confirm Cancel
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
