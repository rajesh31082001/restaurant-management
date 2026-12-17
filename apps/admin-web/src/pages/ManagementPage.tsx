import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { hasPermission } from '@/lib/permissions';
import { adminApi } from '@/services/admin-api';
import type { GstType } from '@/types/admin';

export function ManagementPage() {
  const queryClient = useQueryClient();
  const {
    selectedRestaurantId,
    selectedBranchId,
    branchContext,
    permissions,
  } = useAdminBranch();
  const canReadMemberships = hasPermission(permissions, 'membership:read');
  const canReadBilling = hasPermission(permissions, 'billing:read');
  const canManageBilling = hasPermission(permissions, 'billing:manage');

  const [taxName, setTaxName] = useState('GST 5% Restaurant Service');
  const [ratePercent, setRatePercent] = useState('5');
  const [gstType, setGstType] = useState<GstType>('CGST_SGST');

  const membershipsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'memberships'],
    queryFn: () => adminApi.listBranchMemberships(selectedBranchId!),
    enabled: Boolean(selectedBranchId && canReadMemberships),
  });

  const taxRatesQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'tax-rates'],
    queryFn: () => adminApi.listBranchTaxRates(selectedBranchId!),
    enabled: Boolean(selectedBranchId && canReadBilling),
  });

  const createTaxMutation = useMutation({
    mutationFn: () =>
      adminApi.createTaxRate(selectedRestaurantId!, {
        name: taxName.trim(),
        ratePercent: Number.parseFloat(ratePercent),
        gstType,
        hsnSacCode: '996331',
        branchId: selectedBranchId ?? undefined,
        isDefault: true,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId, 'tax-rates'],
      });
    },
  });

  if (!selectedBranchId || !branchContext) return null;

  const handleTaxSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedRestaurantId || Number.isNaN(Number.parseFloat(ratePercent))) {
      return;
    }
    createTaxMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Branch, Staff & Tax Configuration
        </h1>
        <p className="text-sm text-slate-500">
          Role-verified branch access, assigned personnel, and configurable GST
          tax slabs.
        </p>
      </div>

      <Card>
        <CardHeader>
          <h2 className="text-base font-bold text-slate-900">
            Your Effective Permissions ({permissions.length})
          </h2>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-1.5">
          {permissions.map((perm) => (
            <Badge key={perm}>{perm}</Badge>
          ))}
        </CardContent>
      </Card>

      {canReadBilling && (
        <Card>
          <CardHeader>
            <h2 className="text-base font-bold text-slate-900">
              Configured GST & Tax Slabs
            </h2>
          </CardHeader>
          <CardContent className="space-y-4">
            {(taxRatesQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">
                No active GST slabs configured yet (invoices default to 0%
                Exempt until configured).
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {(taxRatesQuery.data ?? []).map((rate) => (
                  <div
                    key={rate.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {rate.name} ({rate.ratePercent}%)
                      </p>
                      <p className="text-xs text-slate-500">
                        Type: {rate.gstType}
                        {rate.hsnSacCode ? ` · SAC ${rate.hsnSacCode}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      {rate.isDefault && <Badge variant="success">Default</Badge>}
                      <Badge variant="info">
                        {rate.branchId ? 'Branch Override' : 'Restaurant Wide'}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {canManageBilling && selectedRestaurantId && (
              <form
                onSubmit={handleTaxSubmit}
                className="grid gap-2 border-t border-slate-100 pt-4 sm:grid-cols-4"
              >
                <Input
                  value={taxName}
                  onChange={(e) => setTaxName(e.target.value)}
                  placeholder="Tax Name"
                  required
                />
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  max="50"
                  value={ratePercent}
                  onChange={(e) => setRatePercent(e.target.value)}
                  placeholder="Rate %"
                  required
                />
                <select
                  className="h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                  value={gstType}
                  onChange={(e) => setGstType(e.target.value as GstType)}
                >
                  <option value="CGST_SGST">CGST + SGST</option>
                  <option value="IGST">IGST</option>
                  <option value="EXEMPT">Exempt (0%)</option>
                </select>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={createTaxMutation.isPending}
                >
                  Set Branch Default Slab
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      {canReadMemberships && (
        <Card>
          <CardHeader>
            <h2 className="text-base font-bold text-slate-900">
              Assigned Branch Staff
            </h2>
          </CardHeader>
          <CardContent>
            {membershipsQuery.isLoading ? (
              <p className="text-sm text-slate-500">Loading staff roster...</p>
            ) : (membershipsQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">
                No branch-specific staff assignments yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {(membershipsQuery.data ?? []).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {entry.membership.user.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {entry.membership.user.email}
                      </p>
                    </div>
                    <Badge variant="info">{entry.role}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
