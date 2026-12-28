import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminBranchProvider, useAdminBranch } from '@/hooks/useAdminBranch';
import { AdminLayout } from '@/layouts/AdminLayout';
import { getDefaultLandingPath, hasPermission } from '@/lib/permissions';
import { LoginPage } from '@/pages/LoginPage';
import { useAuthStore } from '@/stores/auth-store';

const CashierDeskPage = lazy(() =>
  import('@/pages/CashierDeskPage').then((m) => ({
    default: m.CashierDeskPage,
  })),
);
const FeedbackPage = lazy(() =>
  import('@/pages/FeedbackPage').then((m) => ({ default: m.FeedbackPage })),
);
const InventoryPage = lazy(() =>
  import('@/pages/InventoryPage').then((m) => ({ default: m.InventoryPage })),
);
const KitchenDisplayPage = lazy(() =>
  import('@/pages/KitchenDisplayPage').then((m) => ({
    default: m.KitchenDisplayPage,
  })),
);
const ManagementPage = lazy(() =>
  import('@/pages/ManagementPage').then((m) => ({ default: m.ManagementPage })),
);
const MenuManagementPage = lazy(() =>
  import('@/pages/MenuManagementPage').then((m) => ({
    default: m.MenuManagementPage,
  })),
);
const NotificationsPage = lazy(() =>
  import('@/pages/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
);
const OrdersPage = lazy(() =>
  import('@/pages/OrdersPage').then((m) => ({ default: m.OrdersPage })),
);
const OverviewPage = lazy(() =>
  import('@/pages/OverviewPage').then((m) => ({ default: m.OverviewPage })),
);
const PlatformAdminPage = lazy(() =>
  import('@/pages/PlatformAdminPage').then((m) => ({
    default: m.PlatformAdminPage,
  })),
);
const ReportsPage = lazy(() =>
  import('@/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);
const TablesFloorPage = lazy(() =>
  import('@/pages/TablesFloorPage').then((m) => ({
    default: m.TablesFloorPage,
  })),
);
const WaiterCallsPage = lazy(() =>
  import('@/pages/WaiterCallsPage').then((m) => ({
    default: m.WaiterCallsPage,
  })),
);
const WaiterDashboardPage = lazy(() =>
  import('@/pages/WaiterDashboardPage').then((m) => ({
    default: m.WaiterDashboardPage,
  })),
);

function RouteLoadingFallback() {
  return <p className="p-4 text-sm text-slate-500">Loading module...</p>;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const accessToken = useAuthStore((s) => s.tokens?.accessToken);
  if (!accessToken) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function RequirePermissionRoute({
  anyPermissions,
  children,
}: {
  anyPermissions: string[];
  children: ReactNode;
}) {
  const { permissions, isLoading } = useAdminBranch();
  if (isLoading) {
    return <p className="text-sm text-slate-500">Verifying permissions...</p>;
  }
  const allowed = anyPermissions.some((p) => hasPermission(permissions, p));
  if (!allowed) {
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
}

function RequirePlatformAdminRoute({ children }: { children: ReactNode }) {
  const isPlatformAdmin = useAuthStore((s) => Boolean(s.user?.isPlatformAdmin));
  if (!isPlatformAdmin) {
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
}

function DefaultAppRedirect() {
  const isPlatformAdmin = useAuthStore((s) => Boolean(s.user?.isPlatformAdmin));
  const { permissions, branchContext, isLoading } = useAdminBranch();
  if (isLoading) {
    return <p className="text-sm text-slate-500">Loading workspace...</p>;
  }
  const target = getDefaultLandingPath(
    permissions,
    branchContext?.branchRole ?? null,
    isPlatformAdmin,
  );
  return <Navigate to={target} replace />;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/app"
          element={
            <RequireAuth>
              <AdminBranchProvider>
                <Suspense fallback={<RouteLoadingFallback />}>
                  <AdminLayout />
                </Suspense>
              </AdminBranchProvider>
            </RequireAuth>
          }
        >
          <Route index element={<DefaultAppRedirect />} />
          <Route path="overview" element={<OverviewPage />} />
          <Route
            path="platform"
            element={
              <RequirePlatformAdminRoute>
                <PlatformAdminPage />
              </RequirePlatformAdminRoute>
            }
          />
          <Route
            path="waiter"
            element={
              <RequirePermissionRoute anyPermissions={['order:create']}>
                <WaiterDashboardPage />
              </RequirePermissionRoute>
            }
          />
          <Route
            path="tables"
            element={
              <RequirePermissionRoute anyPermissions={['table:read']}>
                <TablesFloorPage />
              </RequirePermissionRoute>
            }
          />
          <Route
            path="waiter-calls"
            element={
              <RequirePermissionRoute anyPermissions={['table:read']}>
                <WaiterCallsPage />
              </RequirePermissionRoute>
            }
          />
          <Route
            path="orders"
            element={
              <RequirePermissionRoute anyPermissions={['order:read']}>
                <OrdersPage />
              </RequirePermissionRoute>
            }
          />
          <Route
            path="kitchen"
            element={
              <RequirePermissionRoute anyPermissions={['kitchen:read']}>
                <KitchenDisplayPage />
              </RequirePermissionRoute>
            }
          />
          <Route
            path="cashier"
            element={
              <RequirePermissionRoute
                anyPermissions={['billing:read', 'billing:manage']}
              >
                <CashierDeskPage />
              </RequirePermissionRoute>
            }
          />
          <Route
            path="menu"
            element={
              <RequirePermissionRoute anyPermissions={['menu:manage']}>
                <MenuManagementPage />
              </RequirePermissionRoute>
            }
          />
          <Route
            path="inventory"
            element={
              <RequirePermissionRoute
                anyPermissions={['inventory:read', 'inventory:manage']}
              >
                <InventoryPage />
              </RequirePermissionRoute>
            }
          />
          <Route
            path="notifications"
            element={
              <RequirePermissionRoute
                anyPermissions={['branch:update', 'restaurant:update']}
              >
                <NotificationsPage />
              </RequirePermissionRoute>
            }
          />
          <Route
            path="reports"
            element={
              <RequirePermissionRoute anyPermissions={['report:read']}>
                <ReportsPage />
              </RequirePermissionRoute>
            }
          />
          <Route
            path="feedback"
            element={
              <RequirePermissionRoute
                anyPermissions={['report:read', 'branch:update']}
              >
                <FeedbackPage />
              </RequirePermissionRoute>
            }
          />
          <Route
            path="management"
            element={
              <RequirePermissionRoute
                anyPermissions={[
                  'membership:read',
                  'branch:update',
                  'restaurant:update',
                  'inventory:read',
                ]}
              >
                <ManagementPage />
              </RequirePermissionRoute>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
