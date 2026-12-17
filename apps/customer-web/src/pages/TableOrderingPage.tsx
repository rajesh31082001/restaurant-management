import {
  AlertCircle,
  MapPin,
  Search,
  ShoppingBag,
  Utensils,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CartCheckoutSheet } from '@/features/cart/CartCheckoutSheet';
import { ItemDetailModal } from '@/features/menu/ItemDetailModal';
import { MenuItemCard } from '@/features/menu/MenuItemCard';
import { CustomerBillSheet } from '@/features/orders/CustomerBillSheet';
import { OrderTrackingView } from '@/features/orders/OrderTrackingView';
import { WaiterBillActions } from '@/features/orders/WaiterBillActions';
import {
  useCustomerActions,
  usePublicMenu,
  useQrResolution,
  useSessionOrders,
} from '@/hooks/useTableOrdering';
import { CustomerLayout } from '@/layouts/CustomerLayout';
import {
  calculateCartTotals,
  formatCurrency,
  useCartStore,
} from '@/stores/cart-store';
import type { DietaryType, MenuItem, PlaceOrderPayload } from '@/types/customer';

const DIETARY_FILTERS: { label: string; value?: DietaryType }[] = [
  { label: 'All' },
  { label: 'Veg', value: 'VEG' },
  { label: 'Non-Veg', value: 'NON_VEG' },
  { label: 'Vegan', value: 'VEGAN' },
  { label: 'Egg', value: 'EGG' },
];

export function TableOrderingPage() {
  const { token = '' } = useParams<{ token: string }>();

  const [activeTab, setActiveTab] = useState<'menu' | 'orders'>('menu');
  const [selectedCategoryId, setSelectedCategoryId] = useState<
    string | undefined
  >(undefined);
  const [dietaryFilter, setDietaryFilter] = useState<DietaryType | undefined>(
    undefined,
  );
  const [search, setSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [billOpen, setBillOpen] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  const { items: cartItems, bindToken, addItem, clearCart } = useCartStore();
  const { totalQuantity, subtotalPaise } = calculateCartTotals(cartItems);

  useEffect(() => {
    if (token) {
      bindToken(token);
    }
  }, [token, bindToken]);

  const qrQuery = useQrResolution(token);
  const resolved = qrQuery.data;

  const menuQuery = usePublicMenu(resolved?.branch.id, {
    categoryId: selectedCategoryId,
    dietaryType: dietaryFilter,
    search,
  });

  const ordersQuery = useSessionOrders(token, Boolean(resolved));
  const { placeOrderMutation, waiterCallMutation, billRequestMutation } =
    useCustomerActions(token);

  const handlePlaceOrder = async (payload: PlaceOrderPayload) => {
    setOrderError(null);
    try {
      await placeOrderMutation.mutateAsync(payload);
      clearCart();
      setCartOpen(false);
      setActiveTab('orders');
    } catch (err) {
      setOrderError(
        err instanceof Error ? err.message : 'Unable to place order',
      );
    }
  };

  if (qrQuery.isLoading) {
    return (
      <CustomerLayout>
        <div className="p-6 text-center text-sm text-stone-500">
          Loading your table menu...
        </div>
      </CustomerLayout>
    );
  }

  if (qrQuery.isError || !resolved) {
    return (
      <CustomerLayout>
        <div className="flex min-h-[70vh] flex-col items-center justify-center px-6 text-center">
          <AlertCircle className="h-12 w-12 text-rose-500" />
          <h1 className="mt-3 text-lg font-bold text-stone-900">
            Invalid or Expired Table QR
          </h1>
          <p className="mt-1 max-w-sm text-sm text-stone-600">
            This QR code is inactive, expired, or has been replaced. Please ask
            your server for assistance.
          </p>
        </div>
      </CustomerLayout>
    );
  }

  const currency = resolved.restaurant.currency;
  const orders = ordersQuery.data?.orders ?? [];
  const categories = menuQuery.data?.categories ?? [];
  const menuItems = menuQuery.data?.items ?? [];

  return (
    <CustomerLayout>
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 px-4 py-3 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {resolved.restaurant.logoUrl ? (
              <img
                src={resolved.restaurant.logoUrl}
                alt={resolved.restaurant.name}
                className="h-10 w-10 rounded-xl object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
                <Utensils className="h-5 w-5" />
              </div>
            )}
            <div>
              <h1 className="text-base font-bold leading-tight text-stone-900">
                {resolved.restaurant.name}
              </h1>
              <p className="flex items-center gap-1 text-xs text-stone-500">
                <MapPin className="h-3 w-3" />
                {resolved.branch.name} • Table {resolved.table.tableNumber}
              </p>
            </div>
          </div>

          <div className="flex rounded-xl bg-stone-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('menu')}
              className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                activeTab === 'menu'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600'
              }`}
            >
              Menu
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                activeTab === 'orders'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600'
              }`}
            >
              Orders{orders.length > 0 ? ` (${orders.length})` : ''}
            </button>
          </div>
        </div>

        <div className="mt-3">
          <WaiterBillActions
            sessionStatus={resolved.activeSession?.status ?? null}
            hasOrders={orders.length > 0}
            isCallingWaiter={waiterCallMutation.isPending}
            isRequestingBill={billRequestMutation.isPending}
            onCallWaiter={async (reason) => {
              await waiterCallMutation.mutateAsync(reason);
            }}
            onRequestBill={async () => {
              await billRequestMutation.mutateAsync(undefined);
              setBillOpen(true);
            }}
          />
          {orders.length > 0 && (
            <button
              type="button"
              onClick={() => setBillOpen(true)}
              className="mt-2 text-xs font-semibold text-orange-600 hover:underline cursor-pointer"
            >
              View GST Bill & Pay via UPI QR →
            </button>
          )}
        </div>
      </header>

      <main className="px-4 pt-4">
        {activeTab === 'menu' ? (
          <div className="space-y-4">
            <div className="relative">
              <Search className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-stone-400" />
              <Input
                placeholder="Search dishes..."
                className="pl-10"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {DIETARY_FILTERS.map((filter) => {
                const active = dietaryFilter === filter.value;
                return (
                  <button
                    key={filter.label}
                    type="button"
                    onClick={() => setDietaryFilter(filter.value)}
                    className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                      active
                        ? 'border-orange-600 bg-orange-600 text-white'
                        : 'border-stone-200 bg-white text-stone-700'
                    }`}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>

            {categories.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId(undefined)}
                  className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                    !selectedCategoryId
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-200/70 text-stone-700'
                  }`}
                >
                  All Categories
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                      selectedCategoryId === cat.id
                        ? 'bg-stone-900 text-white'
                        : 'bg-stone-200/70 text-stone-700'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            )}

            {menuQuery.isLoading ? (
              <div className="py-10 text-center text-sm text-stone-500">
                Loading menu...
              </div>
            ) : menuItems.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
                No dishes match your current filters.
              </div>
            ) : (
              <div className="space-y-3">
                {menuItems.map((item) => (
                  <MenuItemCard
                    key={item.id}
                    item={item}
                    currency={currency}
                    onSelect={setSelectedItem}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          <OrderTrackingView
            orders={orders}
            isLoading={ordersQuery.isLoading}
            onBrowseMenu={() => setActiveTab('menu')}
          />
        )}
      </main>

      {totalQuantity > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-2xl p-4">
          <Button
            size="lg"
            className="w-full justify-between rounded-2xl shadow-lg"
            onClick={() => setCartOpen(true)}
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5" />
              {totalQuantity} {totalQuantity === 1 ? 'item' : 'items'} •{' '}
              {formatCurrency(subtotalPaise, currency)}
            </span>
            <span>View Cart & Order →</span>
          </Button>
        </div>
      )}

      <ItemDetailModal
        item={selectedItem}
        currency={currency}
        onClose={() => setSelectedItem(null)}
        onAddToCart={addItem}
      />

      <CartCheckoutSheet
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        currency={currency}
        isSubmitting={placeOrderMutation.isPending}
        errorMessage={orderError}
        onSubmitOrder={handlePlaceOrder}
      />

      <CustomerBillSheet
        open={billOpen}
        onClose={() => setBillOpen(false)}
        token={token}
      />
    </CustomerLayout>
  );
}
