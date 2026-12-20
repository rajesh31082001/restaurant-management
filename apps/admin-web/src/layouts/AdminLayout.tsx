import { useEffect, useState } from 'react';
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import {
  BarChart3,
  BellRing,
  BookOpen,
  Boxes,
  Building2,
  ChefHat,
  ChevronDown,
  ClipboardList,
  ConciergeBell,
  Crown,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  ShieldCheck,
  Star,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { getVisibleNavItems, type AdminNavKey } from '@/lib/permissions';
import { adminApi } from '@/services/admin-api';
import { useAuthStore } from '@/stores/auth-store';

const NAV_ICONS: Record<AdminNavKey, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  platform: Crown,
  waiter: ConciergeBell,
  tables: UtensilsCrossed,
  'waiter-calls': BellRing,
  orders: ClipboardList,
  kitchen: ChefHat,
  cashier: Receipt,
  menu: BookOpen,
  inventory: Boxes,
  notifications: MessageSquare,
  feedback: Star,
  reports: BarChart3,
  management: ShieldCheck,
};

function getInitials(name?: string | null): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const tokens = useAuthStore((s) => s.tokens);
  const clearSession = useAuthStore((s) => s.clearSession);
  const sidebarCollapsed = useAuthStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAuthStore((s) => s.toggleSidebar);
  const setSidebarCollapsed = useAuthStore((s) => s.setSidebarCollapsed);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  const navItems = getVisibleNavItems(
    permissions,
    Boolean(user?.isPlatformAdmin),
  );
  const currentNav = navItems.find((item) =>
    location.pathname.startsWith(item.path),
  );
  const selectedRestaurant = restaurants.find(
    (r) => r.id === selectedRestaurantId,
  );
  const selectedBranch = branches.find((b) => b.id === selectedBranchId);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleSidebar]);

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

  const roleLabel = branchContext?.branchRole ?? branchContext?.tenantRole;

  const renderSidebarContent = (collapsed: boolean, isMobile = false) => (
    <div className="flex h-full flex-col">
      {/* Brand Header + Collapse Control */}
      <div
        className={`flex items-center border-b border-slate-800/80 py-4 ${
          collapsed ? 'flex-col gap-2.5 px-2' : 'justify-between px-4'
        }`}
      >
        <Link
          to="/app"
          className={`flex items-center gap-3 ${collapsed ? 'justify-center' : ''}`}
          title="RestroManagement Home"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-600 text-white shadow-md shadow-orange-950/50 ring-1 ring-white/10">
            <ChefHat className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-white">
                RestroManagement
              </p>
              <p className="truncate text-[11px] font-medium text-slate-400">
                Operations Console
              </p>
            </div>
          )}
        </Link>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={
              collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'
            }
            className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/80 text-slate-400 transition-colors hover:border-slate-700 hover:bg-slate-800 hover:text-white lg:flex"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {/* Tenant & Branch Scope Card */}
      {collapsed ? (
        <div className="flex flex-col items-center gap-2 border-b border-slate-800/80 px-2 py-3">
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            title={
              selectedRestaurant && selectedBranch
                ? `${selectedRestaurant.name} — ${selectedBranch.name} (${selectedBranch.code}). Click to switch.`
                : 'Select restaurant & branch'
            }
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/90 text-slate-300 transition-colors hover:border-orange-500/60 hover:text-white"
          >
            <Building2 className="h-4 w-4 text-orange-400" />
          </button>
          <span
            title={realtimeConnected ? 'Live WebSocket Connected' : 'Connecting...'}
            className="relative flex h-2.5 w-2.5"
          >
            {realtimeConnected && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            )}
            <span
              className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                realtimeConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
          </span>
        </div>
      ) : (
        <div className="border-b border-slate-800/80 p-3.5">
          <div className="space-y-2.5 rounded-xl border border-slate-800/80 bg-slate-900/65 p-3">
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <Building2 className="h-3 w-3 text-orange-400" />
                Restaurant
              </label>
              <div className="relative">
                <select
                  className="h-9 w-full appearance-none rounded-lg border border-slate-700/90 bg-slate-950/90 pr-7 pl-2.5 text-xs font-medium text-white transition-colors hover:border-slate-600 focus:border-orange-500 focus:outline-none"
                  value={selectedRestaurantId ?? ''}
                  onChange={(e) => setSelectedRestaurantId(e.target.value || null)}
                >
                  {restaurants.length === 0 ? (
                    <option value="">No restaurants available</option>
                  ) : (
                    restaurants.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))
                  )}
                </select>
                <ChevronDown className="pointer-events-none absolute top-2.5 right-2 h-3.5 w-3.5 text-slate-400" />
              </div>
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <MapPin className="h-3 w-3 text-orange-400" />
                Branch
              </label>
              <div className="relative">
                <select
                  className="h-9 w-full appearance-none rounded-lg border border-slate-700/90 bg-slate-950/90 pr-7 pl-2.5 text-xs font-medium text-white transition-colors hover:border-slate-600 focus:border-orange-500 focus:outline-none"
                  value={selectedBranchId ?? ''}
                  onChange={(e) => setSelectedBranchId(e.target.value || null)}
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-2.5 right-2 h-3.5 w-3.5 text-slate-400" />
              </div>
            </div>

            <div className="flex items-center justify-between pt-0.5 text-[11px]">
              <span className="flex items-center gap-2 font-medium text-slate-300">
                <span className="relative flex h-2 w-2">
                  {realtimeConnected && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  )}
                  <span
                    className={`relative inline-flex h-2 w-2 rounded-full ${
                      realtimeConnected ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                </span>
                {realtimeConnected ? 'Live Sync' : 'Connecting'}
              </span>
              {roleLabel && (
                <Badge className="border border-slate-700 bg-slate-800/90 px-2 py-0 text-[10px] font-semibold tracking-wide text-slate-200">
                  {roleLabel}
                </Badge>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Navigation Links */}
      <nav
        aria-label="Primary sidebar navigation"
        className={`sidebar-scroll flex-1 space-y-1 overflow-y-auto ${
          collapsed ? 'px-2 py-3' : 'p-3'
        }`}
      >
        {!collapsed && (
          <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
            Workspace
          </p>
        )}

        {navItems.map((item) => {
          const Icon = NAV_ICONS[item.key];
          return (
            <NavLink
              key={item.key}
              to={item.path}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                `group relative flex items-center rounded-xl text-sm font-medium transition-all duration-150 ${
                  collapsed
                    ? 'mx-auto h-11 w-11 justify-center'
                    : 'gap-3 px-3 py-2.5'
                } ${
                  isActive
                    ? 'bg-gradient-to-r from-orange-600 to-orange-500 text-white shadow-md shadow-orange-950/50'
                    : 'text-slate-300/90 hover:bg-slate-900 hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 transition-transform duration-150 ${
                      isActive ? 'text-white' : 'text-slate-400 group-hover:text-white'
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Footer User Card */}
      <div
        className={`border-t border-slate-800/80 ${
          collapsed ? 'flex flex-col items-center gap-2 p-2.5' : 'p-3.5'
        }`}
      >
        {collapsed ? (
          <>
            <div
              title={`${user?.name ?? 'User'} (${user?.email ?? ''})${
                user?.isPlatformAdmin ? ' · TOP ADMIN' : ''
              }`}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-orange-400 ring-1 ring-slate-700"
            >
              {getInitials(user?.name)}
            </div>
            <Button
              size="icon"
              variant="ghost"
              className="h-9 w-9 rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-800/80 bg-slate-900/60 p-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-orange-400 ring-1 ring-slate-700">
                {getInitials(user?.name)}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-xs font-semibold text-white">
                    {user?.name}
                  </p>
                  {user?.isPlatformAdmin && (
                    <Badge className="border-0 bg-orange-600 px-1.5 py-0 text-[9px] font-bold text-white">
                      TOP ADMIN
                    </Badge>
                  )}
                </div>
                <p className="truncate text-[11px] text-slate-400">
                  {user?.email}
                </p>
              </div>
            </div>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8 shrink-0 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f6f7f9]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-slate-800/80 bg-[#0b1120] text-slate-100 transition-all duration-200 ease-out lg:sticky lg:top-0 lg:block lg:h-screen ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-[272px]'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed, false)}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-slate-800 bg-[#0b1120] text-slate-100 shadow-2xl">
            {renderSidebarContent(false, true)}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={
                sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'
              }
              title={
                sidebarCollapsed
                  ? 'Expand sidebar (Ctrl+B)'
                  : 'Collapse sidebar (Ctrl+B)'
              }
              className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 lg:flex"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="truncate font-semibold text-slate-900">
                {currentNav?.label ?? 'Operations'}
              </span>
              {selectedRestaurant && (
                <>
                  <span className="hidden text-slate-300 sm:inline">/</span>
                  <span className="hidden truncate text-xs font-medium text-slate-500 sm:inline">
                    {selectedRestaurant.name}
                    {selectedBranch
                      ? ` · ${selectedBranch.name} (${selectedBranch.code})`
                      : ''}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 sm:inline-flex">
              <span
                className={`h-2 w-2 rounded-full ${
                  realtimeConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {realtimeConnected ? 'Live' : 'Connecting'}
            </span>
            {roleLabel && (
              <Badge variant="default" className="hidden sm:inline-flex">
                {roleLabel}
              </Badge>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
