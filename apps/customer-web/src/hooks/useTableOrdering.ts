import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  callWaiter,
  fetchPublicBranchMenu,
  fetchSessionOrders,
  placeCustomerOrder,
  requestBill,
  resolveQrToken,
} from '@/services/customer-api';
import type { DietaryType, PlaceOrderPayload, SpiceLevel } from '@/types/customer';

export function useQrResolution(token: string) {
  return useQuery({
    queryKey: ['qr-resolve', token],
    queryFn: () => resolveQrToken(token),
    enabled: Boolean(token),
    retry: false,
  });
}

export function usePublicMenu(
  branchId: string | undefined,
  filters: {
    categoryId?: string;
    dietaryType?: DietaryType;
    spiceLevel?: SpiceLevel;
    search?: string;
  },
) {
  return useQuery({
    queryKey: ['public-menu', branchId, filters],
    queryFn: () => fetchPublicBranchMenu(branchId!, filters),
    enabled: Boolean(branchId),
  });
}

export function useSessionOrders(token: string, enabled: boolean) {
  return useQuery({
    queryKey: ['session-orders', token],
    queryFn: () => fetchSessionOrders(token),
    enabled: Boolean(token) && enabled,
    refetchInterval: 10_000,
  });
}

export function useCustomerActions(token: string) {
  const queryClient = useQueryClient();

  const placeOrderMutation = useMutation({
    mutationFn: (payload: PlaceOrderPayload) =>
      placeCustomerOrder(token, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['session-orders', token] });
      void queryClient.invalidateQueries({ queryKey: ['qr-resolve', token] });
    },
  });

  const waiterCallMutation = useMutation({
    mutationFn: (reason?: string) => callWaiter(token, reason),
  });

  const billRequestMutation = useMutation({
    mutationFn: (notes?: string) => requestBill(token, notes),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['qr-resolve', token] });
      void queryClient.invalidateQueries({ queryKey: ['session-orders', token] });
    },
  });

  return {
    placeOrderMutation,
    waiterCallMutation,
    billRequestMutation,
  };
}
