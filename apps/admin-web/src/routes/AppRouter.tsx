import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminBranchProvider, useAdminBranch } from '@/hooks/useAdminBranch';
import { AdminLayout } from '@/layouts/AdminLayout';
import { getDefaultLandingPath, hasPermission } from '@/lib/permissions';
import { CashierDeskPage } from '@/pages/CashierDeskPage';
import { FeedbackPage } from '@/pages/FeedbackPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { KitchenDisplayPage } from '@/pages/KitchenDisplayPage';
import { LoginPage } from '@/pages/LoginPage';
import { ManagementPage } from '@/pages/ManagementPage';
import { MenuManagementPage } from '@/pages/MenuManagementPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { OrdersPage } from '@/pages/OrdersPage';
import { PlatformAdminPage } from '@/pages/PlatformAdminPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { TablesFloorPage } from '@/pages/TablesFloorPage';
import { WaiterCallsPage } from '@/pages/WaiterCallsPage';
import { WaiterDashboardPage } from '@/pages/WaiterDashboardPage';
import { useAuthStore } from '@/stores/auth-store';
import type { ReactNode } from 'react';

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
                <AdminLayout />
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
