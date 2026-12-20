import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthTokens, AuthUser } from '@/types/admin';

interface AdminAuthState {
  user: AuthUser | null;
  tokens: AuthTokens | null;
  selectedRestaurantId: string | null;
  selectedBranchId: string | null;
  sidebarCollapsed: boolean;
  setSession: (user: AuthUser, tokens: AuthTokens) => void;
  setTokens: (tokens: AuthTokens) => void;
  setSelectedRestaurantId: (id: string | null) => void;
  setSelectedBranchId: (id: string | null) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  clearSession: () => void;
}

export const useAuthStore = create<AdminAuthState>()(
  persist(
    (set) => ({
      user: null,
      tokens: null,
      selectedRestaurantId: null,
      selectedBranchId: null,
      sidebarCollapsed: false,
      setSession: (user, tokens) => set({ user, tokens }),
      setTokens: (tokens) => set({ tokens }),
      setSelectedRestaurantId: (selectedRestaurantId) =>
        set({ selectedRestaurantId, selectedBranchId: null }),
      setSelectedBranchId: (selectedBranchId) => set({ selectedBranchId }),
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      toggleSidebar: () =>
        set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      clearSession: () =>
        set({
          user: null,
          tokens: null,
          selectedRestaurantId: null,
          selectedBranchId: null,
        }),
    }),
    {
      name: 'restro_admin_auth',
    },
  ),
);
