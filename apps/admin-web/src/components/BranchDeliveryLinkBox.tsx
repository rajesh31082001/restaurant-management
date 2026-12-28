import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, ExternalLink, RefreshCw, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { adminApi } from '@/services/admin-api';

interface BranchDeliveryLinkBoxProps {
  branchId: string;
  restaurantId?: string | null;
  deliveryToken?: string | null;
  canRegenerate?: boolean;
}

export function buildCustomerDeliveryUrl(deliveryToken: string): string {
  const configuredBase = import.meta.env.VITE_CUSTOMER_WEB_URL as
    | string
    | undefined;
  if (configuredBase && configuredBase.trim()) {
    return `${configuredBase.replace(/\/+$/, '')}/d/${deliveryToken}`;
  }
  if (typeof window !== 'undefined') {
    const base =
      window.location.port === '5174'
        ? `${window.location.protocol}//${window.location.hostname}:5173`
        : window.location.origin;
    return `${base}/d/${deliveryToken}`;
  }
  return `/d/${deliveryToken}`;
}

export function BranchDeliveryLinkBox({
  branchId,
  restaurantId,
  deliveryToken,
  canRegenerate = false,
}: BranchDeliveryLinkBoxProps) {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);

  const regenMutation = useMutation({
    mutationFn: () => adminApi.regenerateDeliveryLink(branchId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['branch', branchId] });
      if (restaurantId) {
        void queryClient.invalidateQueries({
          queryKey: ['restaurants', restaurantId, 'branches'],
        });
      }
    },
  });

  if (!deliveryToken) {
    return null;
  }

  const deliveryUrl = buildCustomerDeliveryUrl(deliveryToken);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(deliveryUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-sky-700" />
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-sky-900">
              Google Maps / Public Delivery Order Link
            </p>
            <p className="text-xs text-sky-800">
              Add this link to Google Maps (&ldquo;Order Online&rdquo; / Website)
              or share it with customers — orders placed here go straight to
              Delivery without occupying any dining table.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <code className="block w-full min-w-0 truncate rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 sm:w-auto sm:flex-1">
          {deliveryUrl}
        </code>

        <Button type="button" size="sm" variant="outline" onClick={handleCopy}>
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {copied ? 'Copied' : 'Copy Link'}
        </Button>

        <a
          href={deliveryUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Open
        </a>

        {canRegenerate && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={regenMutation.isPending}
            onClick={() => {
              if (
                window.confirm(
                  'Regenerate delivery link? The old Google Maps URL will stop accepting orders immediately.',
                )
              ) {
                regenMutation.mutate();
              }
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Regenerate
          </Button>
        )}
      </div>
    </div>
  );
}
