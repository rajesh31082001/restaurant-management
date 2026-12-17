import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { useAuthStore } from '@/stores/auth-store';

export function useBranchRealtime(branchId: string | null) {
  const accessToken = useAuthStore((s) => s.tokens?.accessToken);
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!branchId || !accessToken) {
      setConnected(false);
      return;
    }

    const wsUrl = (import.meta.env.VITE_WS_URL as string | undefined) || undefined;
    const socket: Socket = io(wsUrl ?? '', {
      path: '/socket.io',
      auth: { token: accessToken },
    });

    const invalidateAll = () => {
      void queryClient.invalidateQueries({ queryKey: ['branch', branchId] });
    };

    const join = () => {
      socket.emit('join_branch', { branchId }, (ack: { ok?: boolean }) => {
        setConnected(Boolean(ack?.ok));
        invalidateAll();
      });
    };

    socket.on('connect', join);
    socket.on('disconnect', () => setConnected(false));
    socket.on('kds_snapshot', invalidateAll);
    socket.on('order.created', invalidateAll);
    socket.on('order.updated', invalidateAll);
    socket.on('kitchen.ticket.created', invalidateAll);
    socket.on('kitchen.ticket.updated', invalidateAll);
    socket.on('waiter_call.created', invalidateAll);
    socket.on('waiter_call.updated', invalidateAll);
    socket.on('table_session.updated', invalidateAll);
    socket.on('invoice.updated', invalidateAll);
    socket.on('payment.updated', invalidateAll);

    return () => {
      socket.disconnect();
      setConnected(false);
    };
  }, [branchId, accessToken, queryClient]);

  return { connected };
}
