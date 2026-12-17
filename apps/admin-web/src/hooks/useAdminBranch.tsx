import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminApi } from '@/services/admin-api';
import { useAuthStore } from '@/stores/auth-store';
import { useBranchRealtime } from './useBranchRealtime';
import type {
  BranchContextSummary,
  BranchSummary,
  RestaurantSummary,
} from '@/types/admin';

interface AdminBranchValue {
  restaurants: RestaurantSummary[];
  branches: BranchSummary[];
  selectedRestaurantId: string | null;
  selectedBranchId: string | null;
  branchContext: BranchContextSummary | null;
  permissions: string[];
  realtimeConnected: boolean;
  isLoading: boolean;
  setSelectedRestaurantId: (id: string | null) => void;
  setSelectedBranchId: (id: string | null) => void;
}

const AdminBranchContext = createContext<AdminBranchValue | null>(null);

export function AdminBranchProvider({ children }: { children: ReactNode }) {
  const {
    tokens,
    selectedRestaurantId,
    selectedBranchId,
    setSelectedRestaurantId,
    setSelectedBranchId,
  } = useAuthStore();

  const restaurantsQuery = useQuery({
    queryKey: ['restaurants'],
    queryFn: () => adminApi.listRestaurants(),
    enabled: Boolean(tokens?.accessToken),
  });

  const restaurants = restaurantsQuery.data ?? [];

  useEffect(() => {
    if (
      restaurants.length > 0 &&
      (!selectedRestaurantId ||
        !restaurants.some((r) => r.id === selectedRestaurantId))
    ) {
      setSelectedRestaurantId(restaurants[0].id);
    }
  }, [restaurants, selectedRestaurantId, setSelectedRestaurantId]);

  const branchesQuery = useQuery({
    queryKey: ['restaurants', selectedRestaurantId, 'branches'],
    queryFn: () => adminApi.listBranches(selectedRestaurantId!),
    enabled: Boolean(tokens?.accessToken && selectedRestaurantId),
  });

  const branches = branchesQuery.data ?? [];

  useEffect(() => {
    if (
      branches.length > 0 &&
      (!selectedBranchId || !branches.some((b) => b.id === selectedBranchId))
    ) {
      setSelectedBranchId(branches[0].id);
    }
  }, [branches, selectedBranchId, setSelectedBranchId]);

  const branchContextQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'context'],
    queryFn: () => adminApi.getBranchContext(selectedBranchId!),
    enabled: Boolean(tokens?.accessToken && selectedBranchId),
  });

  const { connected: realtimeConnected } = useBranchRealtime(selectedBranchId);

  const value = useMemo<AdminBranchValue>(
    () => ({
      restaurants,
      branches,
      selectedRestaurantId,
      selectedBranchId,
      branchContext: branchContextQuery.data ?? null,
      permissions: branchContextQuery.data?.permissions ?? [],
      realtimeConnected,
      isLoading:
        restaurantsQuery.isLoading ||
        branchesQuery.isLoading ||
        branchContextQuery.isLoading,
      setSelectedRestaurantId,
      setSelectedBranchId,
    }),
    [
      restaurants,
      branches,
      selectedRestaurantId,
      selectedBranchId,
      branchContextQuery.data,
      branchContextQuery.isLoading,
      restaurantsQuery.isLoading,
      branchesQuery.isLoading,
      realtimeConnected,
      setSelectedRestaurantId,
      setSelectedBranchId,
    ],
  );

  return (
    <AdminBranchContext.Provider value={value}>
      {children}
    </AdminBranchContext.Provider>
  );
}

export function useAdminBranch() {
  const ctx = useContext(AdminBranchContext);
  if (!ctx) {
    throw new Error('useAdminBranch must be used within AdminBranchProvider');
  }
  return ctx;
}
