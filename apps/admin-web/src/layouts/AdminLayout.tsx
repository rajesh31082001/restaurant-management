import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  BellRing,
  Boxes,
  Building2,
  ChefHat,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Receipt,
  ShieldCheck,
  UtensilsCrossed,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { getVisibleNavItems, type AdminNavKey } from '@/lib/permissions';
import { adminApi } from '@/services/admin-api';
import { useAuthStore } from '@/stores/auth-store';

const NAV_ICONS: Record<AdminNavKey, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  tables: UtensilsCrossed,
  'waiter-calls': BellRing,
  orders: ClipboardList,
  kitchen: ChefHat,
  cashier: Receipt,
  inventory: Boxes,
  notifications: MessageSquare,
  reports: BarChart3,
  management: ShieldCheck,
};

export function AdminLayout() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const tokens = useAuthStore((s) => s.tokens);
  const clearSession = useAuthStore((s) => s.clearSession);

  const {
    restaurants,
    branches,
    selectedRestaurantId,
    selectedBranchId,
    branchContext,
    permissions,
    realtimeConnected,
    setSelectedRestaurantId,
    setSelectedBranchId,
  } = useAdminBranch();

  const navItems = getVisibleNavItems(permissions);

  const handleLogout = async () => {
    try {
      await adminApi.logout(tokens?.refreshToken);
    } catch {
      // Ignore network errors on logout and clear local tokens
    } finally {
      clearSession();
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 lg:flex-row">
      <aside className="flex w-full flex-col border-b border-slate-200 bg-slate-950 text-slate-100 lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
          <Link to="/app" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-600 text-white">
              <ChefHat className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">RestroManagement</p>
              <p className="text-[11px] text-slate-400">Operations Console</p>
            </div>
          </Link>
        </div>

        <div className="space-y-3 border-b border-slate-800 p-4">
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              <Building2 className="h-3 w-3" />
              Restaurant
            </label>
            <select
              className="h-9 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs text-white"
              value={selectedRestaurantId ?? ''}
              onChange={(e) => setSelectedRestaurantId(e.target.value || null)}
            >
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Branch
            </label>
            <select
              className="h-9 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs text-white"
              value={selectedBranchId ?? ''}
              onChange={(e) => setSelectedBranchId(e.target.value || null)}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-slate-300">
              {realtimeConnected ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                  Live WS
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-amber-400" />
                  Connecting
                </>
              )}
            </span>
            {(branchContext?.branchRole || branchContext?.tenantRole) && (
              <Badge className="bg-slate-800 text-slate-200">
                {branchContext.branchRole ?? branchContext.tenantRole}
              </Badge>
            )}
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto p-3 lg:flex-1 lg:flex-col lg:overflow-visible">
          {navItems.map((item) => {
            const Icon = NAV_ICONS[item.key];
            return (
              <NavLink
                key={item.key}
                to={item.path}
                className={({ isActive }) =>
                  `flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-orange-600 text-white'
                      : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="flex items-center justify-between gap-2 border-t border-slate-800 p-4">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">
              {user?.name}
            </p>
            <p className="truncate text-[11px] text-slate-400">{user?.email}</p>
          </div>
          <Button
            size="icon"
            variant="ghost"
            className="text-slate-300 hover:bg-slate-800 hover:text-white"
            onClick={handleLogout}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </aside>

      <main className="flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
