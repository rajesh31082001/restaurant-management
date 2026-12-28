import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  callWaiter,
  fetchDeliveryOrders,
  fetchPublicBranchMenu,
  fetchSessionOrders,
  placeCustomerOrder,
  placeDeliveryOrder,
  requestBill,
  resolveDeliveryToken,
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

export function useDeliveryResolution(deliveryToken: string) {
  return useQuery({
    queryKey: ['delivery-resolve', deliveryToken],
    queryFn: () => resolveDeliveryToken(deliveryToken),
    enabled: Boolean(deliveryToken),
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

export function useSessionOrders(
  token: string,
  enabled: boolean,
  trackingTokens: string[] = [],
) {
  return useQuery({
    queryKey: ['session-orders', token, trackingTokens],
    queryFn: () => fetchSessionOrders(token, trackingTokens),
    enabled: Boolean(token) && enabled,
    refetchInterval: 10_000,
  });
}

export function useDeliveryOrders(
  deliveryToken: string,
  trackingTokens: string[],
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['delivery-orders', deliveryToken, trackingTokens],
    queryFn: () => fetchDeliveryOrders(deliveryToken, trackingTokens),
    enabled: Boolean(deliveryToken) && enabled && trackingTokens.length > 0,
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

export function useDeliveryActions(deliveryToken: string) {
  const queryClient = useQueryClient();

  const placeOrderMutation = useMutation({
    mutationFn: (payload: PlaceOrderPayload) =>
      placeDeliveryOrder(deliveryToken, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['delivery-orders', deliveryToken],
      });
    },
  });

  return { placeOrderMutation };
}
