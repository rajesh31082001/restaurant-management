import {
  AlertCircle,
  LocateFixed,
  MapPin,
  Search,
  ShoppingBag,
  Truck,
  Utensils,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CartCheckoutSheet } from '@/features/cart/CartCheckoutSheet';
import { ItemDetailModal } from '@/features/menu/ItemDetailModal';
import { MenuItemCard } from '@/features/menu/MenuItemCard';
import {
  CustomerBillSheet,
  type DeliveryBillTarget,
} from '@/features/orders/CustomerBillSheet';
import { OrderTrackingView } from '@/features/orders/OrderTrackingView';
import { useCustomerLocation } from '@/hooks/useCustomerLocation';
import {
  useDeliveryActions,
  useDeliveryOrders,
  useDeliveryResolution,
  usePublicMenu,
} from '@/hooks/useTableOrdering';
import { CustomerLayout } from '@/layouts/CustomerLayout';
import {
  findTrackingTokenForOrder,
  readStoredDeliveryRefs,
  saveStoredDeliveryRef,
} from '@/lib/delivery-tracking';
import { evaluateCustomerLocationAccess } from '@/lib/geo';
import {
  calculateCartTotals,
  formatCurrency,
  useCartStore,
} from '@/stores/cart-store';
import type {
  CustomerOrder,
  DietaryType,
  MenuItem,
  PlaceOrderPayload,
} from '@/types/customer';

const DIETARY_FILTERS: { label: string; value?: DietaryType }[] = [
  { label: 'All' },
  { label: 'Veg', value: 'VEG' },
  { label: 'Non-Veg', value: 'NON_VEG' },
  { label: 'Vegan', value: 'VEGAN' },
  { label: 'Egg', value: 'EGG' },
];

export function DeliveryOrderingPage() {
  const { deliveryToken = '' } = useParams<{ deliveryToken: string }>();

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
  const [billTarget, setBillTarget] = useState<DeliveryBillTarget | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [storedRefs, setStoredRefs] = useState(() =>
    readStoredDeliveryRefs(deliveryToken),
  );

  const { items: cartItems, bindToken, addItem, clearCart } = useCartStore();
  const { totalQuantity, subtotalPaise } = calculateCartTotals(cartItems);

  useEffect(() => {
    if (deliveryToken) {
      bindToken(`dlv:${deliveryToken}`);
      setStoredRefs(readStoredDeliveryRefs(deliveryToken));
    }
  }, [deliveryToken, bindToken]);

  const deliveryQuery = useDeliveryResolution(deliveryToken);
  const resolved = deliveryQuery.data;

  const hasBranchCoords =
    resolved?.branch.latitude !== null &&
    resolved?.branch.latitude !== undefined &&
    resolved?.branch.longitude !== null &&
    resolved?.branch.longitude !== undefined;

  const customerLocation = useCustomerLocation(Boolean(hasBranchCoords));

  const menuQuery = usePublicMenu(resolved?.branch.id, {
    categoryId: selectedCategoryId,
    dietaryType: dietaryFilter,
    search,
  });

  const trackingTokens = useMemo(
    () => storedRefs.map((entry) => entry.trackingToken),
    [storedRefs],
  );

  const ordersQuery = useDeliveryOrders(
    deliveryToken,
    trackingTokens,
    Boolean(resolved),
  );
  const { placeOrderMutation } = useDeliveryActions(deliveryToken);

  const handlePlaceOrder = async (payload: PlaceOrderPayload) => {
    setOrderError(null);
    try {
      const res = await placeOrderMutation.mutateAsync({
        ...payload,
        orderType: 'DELIVERY',
      });
      if (res.trackingToken) {
        const nextRefs = saveStoredDeliveryRef(
          deliveryToken,
          res.order.id,
          res.trackingToken,
        );
        setStoredRefs(nextRefs);
      }
      clearCart();
      setCartOpen(false);
      setActiveTab('orders');
    } catch (err) {
      setOrderError(
        err instanceof Error ? err.message : 'Unable to place delivery order',
      );
    }
  };

  if (deliveryQuery.isLoading) {
    return (
      <CustomerLayout>
        <div className="p-6 text-center text-sm text-stone-500">
          Loading delivery storefront...
        </div>
      </CustomerLayout>
    );
  }

  if (deliveryQuery.isError || !resolved) {
    return (
      <CustomerLayout>
        <div className="flex min-h-[70vh] flex-col items-center justify-center px-6 text-center">
          <AlertCircle className="h-12 w-12 text-rose-500" />
          <h1 className="mt-3 text-lg font-bold text-stone-900">
            Delivery Link Unavailable
          </h1>
          <p className="mt-1 max-w-sm text-sm text-stone-600">
            This restaurant delivery link is inactive or has been rotated. Please
            check the restaurant&apos;s Google Maps listing or contact the branch.
          </p>
        </div>
      </CustomerLayout>
    );
  }

  const currency = resolved.restaurant.currency;
  const orders = ordersQuery.data?.orders ?? [];
  const categories = menuQuery.data?.categories ?? [];
  const menuItems = menuQuery.data?.items ?? [];
  const locationAccess = evaluateCustomerLocationAccess({
    branch: resolved.branch,
    coords: customerLocation.coords,
    locationStatus: customerLocation.status,
  });

  const handleOpenDeliveryBill = (order: CustomerOrder) => {
    const trk = findTrackingTokenForOrder(deliveryToken, order.id);
    if (!trk) return;
    setBillTarget({
      deliveryToken,
      orderId: order.id,
      trackingToken: trk,
    });
  };

  const deliveryPaused = !resolved.branch.allowDeliveryOrders;

  return (
    <CustomerLayout>
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 px-4 py-3 backdrop-blur-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {resolved.restaurant.logoUrl ? (
              <img
                src={resolved.restaurant.logoUrl}
                alt={resolved.restaurant.name}
                className="h-10 w-10 shrink-0 rounded-xl object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
                <Utensils className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold leading-tight text-stone-900">
                {resolved.restaurant.name}
              </h1>
              <p className="flex items-center gap-1 truncate text-xs text-stone-500">
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="truncate">
                  {resolved.branch.name}
                  {resolved.branch.city ? ` • ${resolved.branch.city}` : ''}
                </span>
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
              My Delivery{orders.length > 0 ? ` (${orders.length})` : ''}
            </button>
          </div>
        </div>

        <div className="mt-2 flex items-center gap-2 text-xs font-semibold text-sky-800">
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1">
            <Truck className="h-3.5 w-3.5" />
            Home Delivery Storefront
          </span>
          {resolved.branch.deliveryMaxDistanceKm !== undefined && (
            <span className="text-stone-500 font-normal">
              Delivers within {resolved.branch.deliveryMaxDistanceKm} km
            </span>
          )}
        </div>
      </header>

      <main className="px-4 pt-4">
        {deliveryPaused && (
          <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900">
            Delivery ordering is currently paused for {resolved.branch.name}. You
            can still browse the menu.
          </div>
        )}

        {!deliveryPaused && locationAccess.geofenceEnabled && (
          <div
            className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
              locationAccess.canDelivery
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-2">
              <LocateFixed className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                {locationAccess.zone === 'CHECKING' && (
                  <p className="font-medium">
                    Checking your location to confirm delivery availability...
                  </p>
                )}
                {locationAccess.zone === 'LOCATION_REQUIRED' && (
                  <p className="font-medium">
                    Allow location access to place a delivery order (you can still
                    browse the menu). {customerLocation.errorMessage ?? ''}
                  </p>
                )}
                {locationAccess.canDelivery && (
                  <p className="font-medium">
                    Delivery available to your location (
                    {((locationAccess.distanceMeters ?? 0) / 1000).toFixed(1)} km
                    away · max {locationAccess.deliveryLimitKm} km).
                  </p>
                )}
                {locationAccess.zone === 'OUT_OF_RANGE' && (
                  <p className="font-medium">
                    You are{' '}
                    {((locationAccess.distanceMeters ?? 0) / 1000).toFixed(1)} km
                    away — outside this branch&apos;s{' '}
                    {locationAccess.deliveryLimitKm} km delivery radius. Menu is
                    view-only.
                  </p>
                )}
              </div>
            </div>

            {locationAccess.zone !== 'CHECKING' && (
              <button
                type="button"
                onClick={customerLocation.retry}
                className="shrink-0 rounded-lg border border-current/25 bg-white/70 px-2.5 py-1 font-semibold hover:bg-white cursor-pointer"
              >
                Refresh GPS
              </button>
            )}
          </div>
        )}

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
            onPayDeliveryOrder={handleOpenDeliveryBill}
          />
        )}
      </main>

      {totalQuantity > 0 && !deliveryPaused && (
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
            <span>Checkout Delivery →</span>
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
        locationAccess={locationAccess}
        customerCoords={customerLocation.coords}
        deliveryOnly={true}
        taxSummary={resolved.taxSummary}
        onRetryLocation={customerLocation.retry}
        onSubmitOrder={handlePlaceOrder}
      />

      <CustomerBillSheet
        open={Boolean(billTarget)}
        onClose={() => setBillTarget(null)}
        deliveryTarget={billTarget}
      />
    </CustomerLayout>
  );
}
