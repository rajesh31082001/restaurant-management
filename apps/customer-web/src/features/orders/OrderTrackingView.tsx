import { CheckCircle2, Clock, UtensilsCrossed } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCurrency, toPaise } from '@/stores/cart-store';
import type { CustomerOrder, OrderStatus } from '@/types/customer';

const STATUS_STEPS: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'READY',
  'SERVED',
];

const STATUS_LABEL: Record<OrderStatus, string> = {
  PLACED: 'Order Received',
  ACCEPTED: 'Accepted by Kitchen',
  PREPARING: 'Preparing',
  READY: 'Ready to Serve',
  SERVED: 'Served',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  REJECTED: 'Rejected',
};

interface OrderTrackingViewProps {
  orders: CustomerOrder[];
  isLoading: boolean;
  onBrowseMenu: () => void;
  onPayDeliveryOrder?: (order: CustomerOrder) => void;
}

export function OrderTrackingView({
  orders,
  isLoading,
  onBrowseMenu,
  onPayDeliveryOrder,
}: OrderTrackingViewProps) {
  if (isLoading) {
    return (
      <div className="py-12 text-center text-sm text-stone-500">
        Loading your table orders...
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
        <UtensilsCrossed className="mx-auto h-10 w-10 text-stone-400" />
        <h3 className="mt-3 text-base font-bold text-stone-900">
          No orders placed yet
        </h3>
        <p className="mt-1 text-sm text-stone-500">
          Browse the menu and add dishes to your cart to start ordering.
        </p>
        <Button className="mt-4" onClick={onBrowseMenu}>
          Browse Menu
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {orders.map((order) => {
        const activeStepIdx = STATUS_STEPS.indexOf(order.status);
        const isTerminalNeg =
          order.status === 'CANCELLED' || order.status === 'REJECTED';

        return (
          <div
            key={order.id}
            className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
              <div>
                <p className="text-sm font-bold text-stone-900">
                  {order.orderNumber}
                  {order.orderType === 'DELIVERY' ? ' · Delivery' : ''}
                </p>
                {order.orderType === 'DELIVERY' && order.deliveryAddress && (
                  <p className="text-xs text-sky-700">
                    To: {order.deliveryAddress}
                  </p>
                )}
                <p className="flex items-center gap-1 text-xs text-stone-500">
                  <Clock className="h-3 w-3" />
                  Placed {new Date(order.placedAt).toLocaleTimeString()}
                </p>
              </div>
              <Badge
                variant={
                  order.status === 'READY' || order.status === 'COMPLETED'
                    ? 'success'
                    : isTerminalNeg
                      ? 'nonveg'
                      : 'info'
                }
              >
                <CheckCircle2 className="h-3 w-3" />
                {STATUS_LABEL[order.status]}
              </Badge>
            </div>

            {!isTerminalNeg && (
              <div className="my-3 grid grid-cols-5 gap-1">
                {STATUS_STEPS.map((step, idx) => {
                  const completed =
                    order.status === 'COMPLETED' ||
                    (activeStepIdx !== -1 && idx <= activeStepIdx);
                  return (
                    <div key={step} className="space-y-1">
                      <div
                        className={`h-1.5 rounded-full ${
                          completed ? 'bg-orange-600' : 'bg-stone-200'
                        }`}
                      />
                      <p className="text-center text-[10px] font-medium text-stone-500">
                        {step.slice(0, 1) + step.slice(1).toLowerCase()}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            <ul className="space-y-1.5 text-sm">
              {order.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-2">
                  <span className="text-stone-800">
                    {item.quantity}× {item.itemName}
                    {item.variantName ? ` (${item.variantName})` : ''}
                  </span>
                  <span className="font-medium text-stone-900">
                    {formatCurrency(toPaise(item.totalPrice), order.currency)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-2.5 text-sm font-bold text-stone-900">
              <span>Order Total</span>
              <span>
                {formatCurrency(toPaise(order.totalAmount), order.currency)}
              </span>
            </div>

            {onPayDeliveryOrder &&
              order.orderType === 'DELIVERY' &&
              !isTerminalNeg &&
              order.status !== 'COMPLETED' && (
                <div className="mt-3">
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() => onPayDeliveryOrder(order)}
                  >
                    View GST Bill &amp; Pay via UPI QR →
                  </Button>
                </div>
              )}
          </div>
        );
      })}
    </div>
  );
}
