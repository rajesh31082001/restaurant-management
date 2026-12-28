import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Flame } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { hasPermission } from '@/lib/permissions';
import { formatTimeAgo } from '@/lib/utils';
import { adminApi } from '@/services/admin-api';

export function KitchenDisplayPage() {
  const queryClient = useQueryClient();
  const { selectedBranchId, permissions } = useAdminBranch();
  const canUpdateKitchen = hasPermission(permissions, 'kitchen:update');

  const [stationFilter, setStationFilter] = useState<string>('');

  const stationsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'kitchen', 'stations'],
    queryFn: () => adminApi.listKitchenStations(selectedBranchId!),
    enabled: Boolean(selectedBranchId),
  });

  const ticketsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'kitchen', 'tickets', stationFilter],
    queryFn: () =>
      adminApi.listKitchenTickets(
        selectedBranchId!,
        stationFilter || undefined,
      ),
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

  const acceptOrderMutation = useMutation({
    mutationFn: (orderId: string) =>
      adminApi.acceptOrder(selectedBranchId!, orderId, {
        ...(stationFilter ? { stationId: stationFilter } : {}),
        estimatedPrepMinutes: 15,
      }),
    onSuccess: refresh,
  });

  const ticketStatusMutation = useMutation({
    mutationFn: ({
      ticketId,
      status,
    }: {
      ticketId: string;
      status: 'PREPARING' | 'READY' | 'SERVED';
    }) => adminApi.updateTicketStatus(selectedBranchId!, ticketId, status),
    onSuccess: refresh,
  });

  const itemStatusMutation = useMutation({
    mutationFn: ({
      ticketId,
      ticketItemId,
      status,
    }: {
      ticketId: string;
      ticketItemId: string;
      status: 'PREPARING' | 'READY';
    }) =>
      adminApi.updateTicketItemStatus(
        selectedBranchId!,
        ticketId,
        ticketItemId,
        status,
      ),
    onSuccess: refresh,
  });

  if (!selectedBranchId) return null;

  const stations = stationsQuery.data ?? [];
  const placedOrders = (ordersQuery.data?.items ?? []).filter(
    (o) => o.status === 'PLACED',
  );
  const tickets = (ticketsQuery.data ?? []).filter(
    (t) => t.status !== 'SERVED' && t.status !== 'CANCELLED',
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Kitchen Display System (KDS)
          </h1>
          <p className="text-sm text-slate-500">
            Live branch tickets synchronized via Socket.IO.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={stationFilter === '' ? 'primary' : 'outline'}
            onClick={() => setStationFilter('')}
          >
            All Stations
          </Button>
          {stations.map((station) => (
            <Button
              key={station.id}
              size="sm"
              variant={stationFilter === station.id ? 'primary' : 'outline'}
              onClick={() => setStationFilter(station.id)}
            >
              {station.name}
            </Button>
          ))}
        </div>
      </div>

      {placedOrders.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/40">
          <CardHeader>
            <h2 className="text-sm font-bold uppercase tracking-wide text-amber-900">
              Incoming Placed Orders ({placedOrders.length})
            </h2>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {placedOrders.map((order) => (
              <div
                key={order.id}
                className="flex flex-col justify-between rounded-xl border border-amber-200 bg-white p-3.5 shadow-2xs"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-900">
                      {order.orderNumber}
                    </span>
                    <Badge
                      variant={
                        order.orderType === 'DELIVERY' ? 'info' : 'warning'
                      }
                    >
                      {order.orderType === 'DELIVERY' || !order.table
                        ? 'DELIVERY'
                        : `Table ${order.table.tableNumber}`}
                    </Badge>
                  </div>
                  {order.orderType === 'DELIVERY' && order.deliveryAddress && (
                    <p className="text-xs font-medium text-sky-800">
                      Deliver to: {order.deliveryAddress}
                    </p>
                  )}
                  <ul className="text-xs text-slate-700">
                    {order.items.map((item) => (
                      <li key={item.id}>
                        {item.quantity}× {item.itemName}
                        {item.variantName ? ` (${item.variantName})` : ''}
                      </li>
                    ))}
                  </ul>
                  {order.specialInstructions && (
                    <p className="text-xs font-medium text-amber-800">
                      Note: {order.specialInstructions}
                    </p>
                  )}
                </div>
                {canUpdateKitchen && (
                  <Button
                    size="sm"
                    variant="primary"
                    className="mt-3 w-full"
                    disabled={acceptOrderMutation.isPending}
                    onClick={() => acceptOrderMutation.mutate(order.id)}
                  >
                    Accept to Kitchen
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {tickets.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-slate-500">
            No active kitchen tickets in progress right now.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {tickets.map((ticket) => (
            <Card key={ticket.id}>
              <CardHeader className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {ticket.ticketNumber}
                    </span>
                    <Badge variant="info">
                      {ticket.order.orderType === 'DELIVERY' || !ticket.order.table
                        ? 'DELIVERY'
                        : `Table ${ticket.order.table.tableNumber}`}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500">
                    {ticket.order.orderNumber} · {formatTimeAgo(ticket.createdAt)}
                    {ticket.station ? ` · ${ticket.station.name}` : ''}
                  </p>
                </div>

                <Badge
                  variant={
                    ticket.status === 'READY'
                      ? 'success'
                      : ticket.status === 'PREPARING'
                        ? 'warning'
                        : 'default'
                  }
                >
                  {ticket.status}
                </Badge>
              </CardHeader>

              <CardContent className="space-y-3 p-4">
                {ticket.order.specialInstructions && (
                  <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900">
                    Order Note: {ticket.order.specialInstructions}
                  </p>
                )}

                <div className="space-y-2">
                  {ticket.items.map((ti) => (
                    <div
                      key={ti.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 p-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {ti.orderItem.quantity}× {ti.orderItem.itemName}
                          {ti.orderItem.variantName
                            ? ` (${ti.orderItem.variantName})`
                            : ''}
                        </p>
                        {ti.orderItem.specialInstructions && (
                          <p className="text-amber-700">
                            {ti.orderItem.specialInstructions}
                          </p>
                        )}
                      </div>

                      {canUpdateKitchen && ti.status !== 'READY' && (
                        <Button
                          size="sm"
                          variant={ti.status === 'PREPARING' ? 'success' : 'outline'}
                          disabled={itemStatusMutation.isPending}
                          onClick={() =>
                            itemStatusMutation.mutate({
                              ticketId: ticket.id,
                              ticketItemId: ti.id,
                              status:
                                ti.status === 'PREPARING' ? 'READY' : 'PREPARING',
                            })
                          }
                        >
                          {ti.status === 'PREPARING' ? 'Ready' : 'Prep'}
                        </Button>
                      )}
                      {ti.status === 'READY' && (
                        <Badge variant="success">READY</Badge>
                      )}
                    </div>
                  ))}
                </div>

                {canUpdateKitchen && (
                  <div className="flex gap-2 pt-1">
                    {ticket.status === 'PENDING' && (
                      <Button
                        size="sm"
                        variant="primary"
                        className="flex-1"
                        disabled={ticketStatusMutation.isPending}
                        onClick={() =>
                          ticketStatusMutation.mutate({
                            ticketId: ticket.id,
                            status: 'PREPARING',
                          })
                        }
                      >
                        <Flame className="h-3.5 w-3.5" />
                        Start Preparing
                      </Button>
                    )}
                    {(ticket.status === 'PENDING' ||
                      ticket.status === 'PREPARING') && (
                      <Button
                        size="sm"
                        variant="success"
                        className="flex-1"
                        disabled={ticketStatusMutation.isPending}
                        onClick={() =>
                          ticketStatusMutation.mutate({
                            ticketId: ticket.id,
                            status: 'READY',
                          })
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Ticket Ready
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
