import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Crown,
  Eye,
  EyeOff,
  PlusCircle,
  ShieldAlert,
  Store,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuthStore } from '@/stores/auth-store';
import { adminApi } from '@/services/admin-api';
import type { PlatformRestaurantRecord } from '@/types/admin';

export function PlatformAdminPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setSelectedRestaurantId = useAuthStore(
    (s) => s.setSelectedRestaurantId,
  );

  // New Restaurant & Owner Credential form state
  const [restaurantName, setRestaurantName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [gstin, setGstin] = useState('');
  const [upiVpa, setUpiVpa] = useState('');
  const [branchName, setBranchName] = useState('Main Branch');
  const [branchCode, setBranchCode] = useState('MAIN');
  const [city, setCity] = useState('');

  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showOwnerPassword, setShowOwnerPassword] = useState(false);
  const [ownerPhone, setOwnerPhone] = useState('');

  const [createdBanner, setCreatedBanner] = useState<{
    restaurantId: string;
    restaurantName: string;
    branchCode: string;
    ownerEmail: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const restaurantsQuery = useQuery({
    queryKey: ['platform', 'restaurants'],
    queryFn: () => adminApi.listPlatformRestaurants(),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      adminApi.createPlatformRestaurantWithOwner({
        restaurantName: restaurantName.trim(),
        ...(legalName.trim() ? { legalName: legalName.trim() } : {}),
        ...(gstin.trim() ? { gstin: gstin.trim().toUpperCase() } : {}),
        ...(upiVpa.trim() ? { upiVpa: upiVpa.trim() } : {}),
        ...(branchName.trim() ? { branchName: branchName.trim() } : {}),
        ...(branchCode.trim()
          ? { branchCode: branchCode.trim().toUpperCase() }
          : {}),
        ...(city.trim() ? { city: city.trim() } : {}),
        ownerName: ownerName.trim(),
        ownerEmail: ownerEmail.trim(),
        ownerPassword,
        ...(ownerPhone.trim() ? { ownerPhone: ownerPhone.trim() } : {}),
      }),
    onSuccess: (res) => {
      setFormError(null);
      setCreatedBanner({
        restaurantId: res.restaurant.id,
        restaurantName: res.restaurant.name,
        branchCode: res.branch.code,
        ownerEmail: res.owner.email,
      });
      setRestaurantName('');
      setLegalName('');
      setGstin('');
      setUpiVpa('');
      setBranchName('Main Branch');
      setBranchCode('MAIN');
      setCity('');
      setOwnerName('');
      setOwnerEmail('');
      setOwnerPassword('');
      setOwnerPhone('');
      void queryClient.invalidateQueries({ queryKey: ['restaurants'] });
      void queryClient.invalidateQueries({
        queryKey: ['platform', 'restaurants'],
      });
    },
    onError: (err) => {
      setCreatedBanner(null);
      setFormError(
        err instanceof Error
          ? err.message
          : 'Unable to provision restaurant and owner credential',
      );
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({
      restaurantId,
      status,
    }: {
      restaurantId: string;
      status: PlatformRestaurantRecord['status'];
    }) => adminApi.updatePlatformRestaurantStatus(restaurantId, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['restaurants'] });
      void queryClient.invalidateQueries({
        queryKey: ['platform', 'restaurants'],
      });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setCreatedBanner(null);
    createMutation.mutate();
  };

  const openWorkspace = (restaurantId: string) => {
    setSelectedRestaurantId(restaurantId);
    navigate('/app/overview');
  };

  const platformRestaurants = restaurantsQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Crown className="h-5 w-5 text-orange-600" />
            <h1 className="text-2xl font-bold text-slate-900">
              Platform Administration &amp; Tenant Onboarding
            </h1>
          </div>
          <p className="text-sm text-slate-500">
            Top Admin workspace: onboard new restaurants, provision owner login
            credentials, and manage all tenants across the platform.
          </p>
        </div>
        <Badge variant="purple">
          {platformRestaurants.length} Restaurants Registered
        </Badge>
      </div>

      {/* Create Restaurant + Owner Credential Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <PlusCircle className="h-5 w-5 text-orange-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Create New Restaurant &amp; Owner Credential
              </h2>
              <p className="text-xs text-slate-500">
                Creates an isolated restaurant tenant, initial branch, UPI/tax
                settings, and the Owner&apos;s login account in one step.
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <Store className="h-3.5 w-3.5 text-orange-600" />
                1. Restaurant &amp; Initial Branch
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Restaurant Name *
                  </label>
                  <Input
                    required
                    value={restaurantName}
                    onChange={(e) => setRestaurantName(e.target.value)}
                    placeholder="e.g. Royal Biryani House"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Legal Business Name
                  </label>
                  <Input
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder="e.g. Royal Hospitality Pvt Ltd"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Merchant UPI VPA (Optional)
                  </label>
                  <Input
                    value={upiVpa}
                    onChange={(e) => setUpiVpa(e.target.value)}
                    placeholder="e.g. royalbiryani@okaxis"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    GSTIN (15-char, Optional)
                  </label>
                  <Input
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    placeholder="19AABCU9603R1ZM"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Initial Branch Name
                  </label>
                  <Input
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    placeholder="Main Branch"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Branch Code
                    </label>
                    <Input
                      value={branchCode}
                      onChange={(e) => setBranchCode(e.target.value)}
                      placeholder="MAIN"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      City
                    </label>
                    <Input
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Kolkata"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-100 pt-4">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <Building2 className="h-3.5 w-3.5 text-orange-600" />
                2. Restaurant Owner Credential
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Owner Full Name *
                  </label>
                  <Input
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="e.g. Ananya Sen"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Owner Login Email *
                  </label>
                  <Input
                    type="email"
                    required
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    placeholder="owner@restaurant.com"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Owner Password (min 8 chars) *
                  </label>
                  <div className="relative">
                    <Input
                      type={showOwnerPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      className="pr-10"
                      value={ownerPassword}
                      onChange={(e) => setOwnerPassword(e.target.value)}
                      placeholder="Strong initial password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowOwnerPassword((prev) => !prev)}
                      aria-label={
                        showOwnerPassword ? 'Hide password' : 'Show password'
                      }
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600"
                    >
                      {showOwnerPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Owner Phone (Optional)
                  </label>
                  <Input
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    placeholder="+919876543210"
                  />
                </div>
              </div>
            </div>

            {formError && (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {formError}
              </p>
            )}

            {createdBanner && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                <div>
                  <p className="font-semibold">
                    Provisioned &ldquo;{createdBanner.restaurantName}&rdquo; (
                    {createdBanner.branchCode})
                  </p>
                  <p className="text-xs text-emerald-800">
                    Owner account ready for sign-in:{' '}
                    <strong>{createdBanner.ownerEmail}</strong>
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="success"
                  onClick={() => openWorkspace(createdBanner.restaurantId)}
                >
                  Open Restaurant Workspace
                </Button>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              disabled={createMutation.isPending}
            >
              <PlusCircle className="h-4 w-4" />
              {createMutation.isPending
                ? 'Creating Restaurant & Owner...'
                : 'Create Restaurant & Owner Credential'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* All Platform Restaurants Directory */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-orange-600" />
            <h2 className="text-base font-bold text-slate-900">
              All Restaurants on Platform
            </h2>
          </div>
        </CardHeader>
        <CardContent>
          {restaurantsQuery.isLoading ? (
            <p className="text-sm text-slate-500">
              Loading platform restaurants...
            </p>
          ) : platformRestaurants.length === 0 ? (
            <p className="text-sm text-slate-500">
              No restaurants registered yet. Create the first restaurant above.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Restaurant</th>
                    <th className="py-2 pr-3 font-medium">Slug</th>
                    <th className="py-2 pr-3 font-medium">Branches</th>
                    <th className="py-2 pr-3 font-medium">Staff / Members</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {platformRestaurants.map((rest) => (
                    <tr key={rest.id} className="text-slate-700">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-slate-900">
                          {rest.name}
                        </p>
                        {rest.legalName && (
                          <p className="text-[11px] text-slate-500">
                            {rest.legalName}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-3 font-mono text-[11px]">
                        {rest.slug}
                      </td>
                      <td className="py-3 pr-3">
                        {rest._count?.branches ?? 0}
                      </td>
                      <td className="py-3 pr-3">
                        {rest._count?.memberships ?? 0}
                      </td>
                      <td className="py-3 pr-3">
                        <Badge
                          variant={
                            rest.status === 'ACTIVE'
                              ? 'success'
                              : rest.status === 'SUSPENDED' ||
                                  rest.status === 'CANCELLED'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {rest.status}
                        </Badge>
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openWorkspace(rest.id)}
                          >
                            Switch To
                          </Button>
                          {rest.status !== 'ACTIVE' && (
                            <Button
                              size="sm"
                              variant="success"
                              disabled={statusMutation.isPending}
                              onClick={() =>
                                statusMutation.mutate({
                                  restaurantId: rest.id,
                                  status: 'ACTIVE',
                                })
                              }
                            >
                              Activate
                            </Button>
                          )}
                          {rest.status !== 'SUSPENDED' && (
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={statusMutation.isPending}
                              onClick={() =>
                                statusMutation.mutate({
                                  restaurantId: rest.id,
                                  status: 'SUSPENDED',
                                })
                              }
                            >
                              Suspend
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
