import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Eye,
  EyeOff,
  GitBranchPlus,
  QrCode,
  Store,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { BranchDeliveryLinkBox } from '@/components/BranchDeliveryLinkBox';
import { BranchLocationMap } from '@/components/BranchLocationMap';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { hasPermission } from '@/lib/permissions';
import { adminApi } from '@/services/admin-api';
import { useAuthStore } from '@/stores/auth-store';
import type { BranchRole, GstType, TenantRole } from '@/types/admin';

type StaffRoleChoice = BranchRole | 'RESTAURANT_ADMIN';

export function ManagementPage() {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const {
    branches,
    selectedRestaurantId,
    selectedBranchId,
    branchContext,
    permissions,
  } = useAdminBranch();
  const canReadMemberships = hasPermission(permissions, 'membership:read');
  const canManageMemberships = hasPermission(permissions, 'membership:manage');
  const canReadBilling = hasPermission(permissions, 'billing:read');
  const canManageBilling = hasPermission(permissions, 'billing:manage');
  const canCreateBranch = hasPermission(permissions, 'branch:create');
  const canUpdateBranch = hasPermission(permissions, 'branch:update');
  const canUpdateRestaurant = hasPermission(permissions, 'restaurant:update');

  // Restaurant Settings & Shared UPI
  const [restLegalName, setRestLegalName] = useState('');
  const [restGstin, setRestGstin] = useState('');
  const [restUpiVpa, setRestUpiVpa] = useState('');
  const [restUpiPayeeName, setRestUpiPayeeName] = useState('');
  const [restInvoicePrefix, setRestInvoicePrefix] = useState('INV');
  const [restDefaultGstType, setRestDefaultGstType] =
    useState<GstType>('CGST_SGST');
  const [restAllowCash, setRestAllowCash] = useState(true);
  const [restAllowOnline, setRestAllowOnline] = useState(true);
  const [restTaxInclusive, setRestTaxInclusive] = useState(false);
  const [restSettingsMsg, setRestSettingsMsg] = useState<string | null>(null);
  const [restSettingsErr, setRestSettingsErr] = useState<string | null>(null);

  // Branch Settings & Branch UPI Override
  const [branchPhone, setBranchPhone] = useState('');
  const [branchEmail, setBranchEmail] = useState('');
  const [branchAddress, setBranchAddress] = useState('');
  const [branchCity, setBranchCity] = useState('');
  const [branchState, setBranchState] = useState('');
  const [branchPostal, setBranchPostal] = useState('');
  const [branchGstin, setBranchGstin] = useState('');
  const [branchUpiVpa, setBranchUpiVpa] = useState('');
  const [branchUpiPayeeName, setBranchUpiPayeeName] = useState('');
  const [branchGoogleReviewUrl, setBranchGoogleReviewUrl] = useState('');
  const [branchTimezone, setBranchTimezone] = useState('Asia/Kolkata');
  const [branchLatitude, setBranchLatitude] = useState('');
  const [branchLongitude, setBranchLongitude] = useState('');
  const [branchDineInMeters, setBranchDineInMeters] = useState('150');
  const [branchDeliveryKm, setBranchDeliveryKm] = useState('5');
  const [branchAllowDelivery, setBranchAllowDelivery] = useState(true);
  const [branchSettingsMsg, setBranchSettingsMsg] = useState<string | null>(
    null,
  );
  const [branchSettingsErr, setBranchSettingsErr] = useState<string | null>(
    null,
  );

  // New Branch creation
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchCode, setNewBranchCode] = useState('');
  const [newBranchCity, setNewBranchCity] = useState('');
  const [newBranchPhone, setNewBranchPhone] = useState('');
  const [newBranchUpiVpa, setNewBranchUpiVpa] = useState('');
  const [showNewBranchMap, setShowNewBranchMap] = useState(false);
  const [newBranchLatitude, setNewBranchLatitude] = useState('');
  const [newBranchLongitude, setNewBranchLongitude] = useState('');
  const [newBranchDineInMeters, setNewBranchDineInMeters] = useState('150');
  const [newBranchDeliveryKm, setNewBranchDeliveryKm] = useState('5');
  const [newBranchAllowDelivery, setNewBranchAllowDelivery] = useState(true);
  const [newBranchMsg, setNewBranchMsg] = useState<string | null>(null);
  const [newBranchErr, setNewBranchErr] = useState<string | null>(null);

  const [staffDirMsg, setStaffDirMsg] = useState<string | null>(null);
  const [staffDirErr, setStaffDirErr] = useState<string | null>(null);

  const [taxName, setTaxName] = useState('GST 5% Restaurant Service');
  const [ratePercent, setRatePercent] = useState('5');
  const [gstType, setGstType] = useState<GstType>('CGST_SGST');

  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRoleChoice>('BRANCH_MANAGER');
  const [staffBranchId, setStaffBranchId] = useState<string>('');
  const [staffSuccess, setStaffSuccess] = useState<string | null>(null);
  const [staffError, setStaffError] = useState<string | null>(null);

  const restaurantQuery = useQuery({
    queryKey: ['restaurants', selectedRestaurantId, 'details'],
    queryFn: () => adminApi.getRestaurantDetails(selectedRestaurantId!),
    enabled: Boolean(selectedRestaurantId),
  });

  const branchDetailsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'details'],
    queryFn: () => adminApi.getBranchDetails(selectedBranchId!),
    enabled: Boolean(selectedBranchId),
  });

  useEffect(() => {
    const r = restaurantQuery.data;
    if (!r) return;
    setRestLegalName(r.legalName ?? '');
    setRestGstin(r.gstin ?? '');
    setRestUpiVpa(r.settings?.upiVpa ?? '');
    setRestUpiPayeeName(r.settings?.upiPayeeName ?? r.name ?? '');
    setRestInvoicePrefix(r.settings?.invoicePrefix ?? 'INV');
    setRestDefaultGstType(r.settings?.defaultGstType ?? 'CGST_SGST');
    setRestAllowCash(r.settings?.allowCashPayments ?? true);
    setRestAllowOnline(r.settings?.allowOnlineOrders ?? true);
    setRestTaxInclusive(r.settings?.taxInclusivePrices ?? false);
  }, [restaurantQuery.data]);

  useEffect(() => {
    const b = branchDetailsQuery.data;
    if (!b) return;
    setBranchPhone(b.phone ?? '');
    setBranchEmail(b.email ?? '');
    setBranchAddress(b.addressLine1 ?? '');
    setBranchCity(b.city ?? '');
    setBranchState(b.state ?? '');
    setBranchPostal(b.postalCode ?? '');
    setBranchGstin(b.gstin ?? '');
    setBranchUpiVpa(b.upiVpa ?? '');
    setBranchUpiPayeeName(b.upiPayeeName ?? '');
    setBranchGoogleReviewUrl(b.googleReviewUrl ?? '');
    setBranchTimezone(b.timezone ?? 'Asia/Kolkata');
    setBranchLatitude(
      b.latitude !== null && b.latitude !== undefined ? String(b.latitude) : '',
    );
    setBranchLongitude(
      b.longitude !== null && b.longitude !== undefined ? String(b.longitude) : '',
    );
    setBranchDineInMeters(
      b.dineInMaxDistanceMeters !== undefined
        ? String(b.dineInMaxDistanceMeters)
        : '150',
    );
    setBranchDeliveryKm(
      b.deliveryMaxDistanceKm !== undefined
        ? String(b.deliveryMaxDistanceKm)
        : '5',
    );
    setBranchAllowDelivery(b.allowDeliveryOrders ?? true);
  }, [branchDetailsQuery.data]);

  const membershipsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'memberships'],
    queryFn: () => adminApi.listBranchMemberships(selectedBranchId!),
    enabled: Boolean(selectedBranchId && canReadMemberships),
  });

  const restaurantMembershipsQuery = useQuery({
    queryKey: ['restaurants', selectedRestaurantId, 'memberships'],
    queryFn: () => adminApi.listRestaurantMemberships(selectedRestaurantId!),
    enabled: Boolean(selectedRestaurantId && canReadMemberships),
  });

  const targetBranchForStaff = staffBranchId || selectedBranchId || '';

  const createStaffMutation = useMutation({
    mutationFn: () => {
      if (!selectedRestaurantId) {
        throw new Error('Select a restaurant first');
      }
      const isTenantAdmin = staffRole === 'RESTAURANT_ADMIN';
      return adminApi.createStaffAccount(selectedRestaurantId, {
        name: staffName.trim(),
        email: staffEmail.trim(),
        password: staffPassword,
        phone: staffPhone.trim() || undefined,
        ...(isTenantAdmin
          ? { tenantRole: 'RESTAURANT_ADMIN' as TenantRole }
          : {
              branchAssignments: targetBranchForStaff
                ? [
                    {
                      branchId: targetBranchForStaff,
                      role: staffRole as BranchRole,
                    },
                  ]
                : [],
            }),
      });
    },
    onSuccess: (created) => {
      setStaffError(null);
      setStaffSuccess(
        `Created account for ${created.user.name} (${created.user.email}) — ready to sign in.`,
      );
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
      setStaffPhone('');
      void queryClient.invalidateQueries({
        queryKey: ['restaurants', selectedRestaurantId, 'memberships'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId, 'memberships'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId, 'waiters'],
      });
    },
    onError: (err) => {
      setStaffSuccess(null);
      setStaffError(
        err instanceof Error ? err.message : 'Unable to create staff account',
      );
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (membershipId: string) => {
      if (!selectedRestaurantId) throw new Error('Select a restaurant first');
      return adminApi.removeRestaurantMember(selectedRestaurantId, membershipId);
    },
    onSuccess: () => {
      setStaffDirErr(null);
      setStaffDirMsg('Staff member removed from restaurant.');
      void queryClient.invalidateQueries({
        queryKey: ['restaurants', selectedRestaurantId, 'memberships'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId, 'memberships'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId, 'waiters'],
      });
    },
    onError: (err) => {
      setStaffDirMsg(null);
      setStaffDirErr(
        err instanceof Error ? err.message : 'Unable to remove staff member',
      );
    },
  });

  const removeBranchMemberMutation = useMutation({
    mutationFn: (membershipId: string) => {
      if (!selectedRestaurantId || !selectedBranchId) {
        throw new Error('Select a restaurant and branch first');
      }
      return adminApi.deactivateBranchMembership(
        selectedRestaurantId,
        membershipId,
        selectedBranchId,
      );
    },
    onSuccess: () => {
      setStaffDirErr(null);
      setStaffDirMsg('Staff assignment removed from this branch.');
      void queryClient.invalidateQueries({
        queryKey: ['restaurants', selectedRestaurantId, 'memberships'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId, 'memberships'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId, 'waiters'],
      });
    },
    onError: (err) => {
      setStaffDirMsg(null);
      setStaffDirErr(
        err instanceof Error
          ? err.message
          : 'Unable to remove staff branch assignment',
      );
    },
  });

  const taxRatesQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'tax-rates'],
    queryFn: () => adminApi.listBranchTaxRates(selectedBranchId!),
    enabled: Boolean(selectedBranchId && canReadBilling),
  });

  const saveRestaurantSettingsMutation = useMutation({
    mutationFn: () => {
      if (!selectedRestaurantId) throw new Error('Select a restaurant first');
      return adminApi.updateRestaurantDetails(selectedRestaurantId, {
        ...(restLegalName.trim() ? { legalName: restLegalName.trim() } : {}),
        ...(restGstin.trim() ? { gstin: restGstin.trim().toUpperCase() } : {}),
        settings: {
          ...(restUpiVpa.trim() ? { upiVpa: restUpiVpa.trim() } : {}),
          ...(restUpiPayeeName.trim()
            ? { upiPayeeName: restUpiPayeeName.trim() }
            : {}),
          ...(restInvoicePrefix.trim()
            ? { invoicePrefix: restInvoicePrefix.trim().toUpperCase() }
            : {}),
          defaultGstType: restDefaultGstType,
          allowCashPayments: restAllowCash,
          allowOnlineOrders: restAllowOnline,
          taxInclusivePrices: restTaxInclusive,
        },
      });
    },
    onSuccess: () => {
      setRestSettingsErr(null);
      setRestSettingsMsg(
        'Restaurant & Merchant UPI settings saved! UPI QR generation is now ready for all branches.',
      );
      void queryClient.invalidateQueries({
        queryKey: ['restaurants', selectedRestaurantId],
      });
    },
    onError: (err) => {
      setRestSettingsMsg(null);
      setRestSettingsErr(
        err instanceof Error ? err.message : 'Unable to save restaurant settings',
      );
    },
  });

  const saveBranchSettingsMutation = useMutation({
    mutationFn: () => {
      if (!selectedBranchId) throw new Error('Select a branch first');
      const parsedLat = branchLatitude.trim()
        ? Number.parseFloat(branchLatitude)
        : null;
      const parsedLng = branchLongitude.trim()
        ? Number.parseFloat(branchLongitude)
        : null;
      const parsedDineIn = Number.parseInt(branchDineInMeters || '150', 10);
      const parsedDelivery = Number.parseFloat(branchDeliveryKm || '5');
      return adminApi.updateBranchDetails(selectedBranchId, {
        ...(branchPhone.trim() ? { phone: branchPhone.trim() } : {}),
        ...(branchEmail.trim() ? { email: branchEmail.trim() } : {}),
        ...(branchAddress.trim() ? { addressLine1: branchAddress.trim() } : {}),
        ...(branchCity.trim() ? { city: branchCity.trim() } : {}),
        ...(branchState.trim() ? { state: branchState.trim() } : {}),
        ...(branchPostal.trim() ? { postalCode: branchPostal.trim() } : {}),
        ...(branchGstin.trim()
          ? { gstin: branchGstin.trim().toUpperCase() }
          : {}),
        ...(branchUpiVpa.trim() ? { upiVpa: branchUpiVpa.trim() } : {}),
        ...(branchUpiPayeeName.trim()
          ? { upiPayeeName: branchUpiPayeeName.trim() }
          : {}),
        googleReviewUrl: branchGoogleReviewUrl.trim() || null,
        timezone: branchTimezone.trim() || 'Asia/Kolkata',
        latitude: Number.isFinite(parsedLat)
          ? Number(parsedLat!.toFixed(6))
          : null,
        longitude: Number.isFinite(parsedLng)
          ? Number(parsedLng!.toFixed(6))
          : null,
        ...(Number.isFinite(parsedDineIn)
          ? { dineInMaxDistanceMeters: parsedDineIn }
          : {}),
        ...(Number.isFinite(parsedDelivery)
          ? { deliveryMaxDistanceKm: Number(parsedDelivery.toFixed(2)) }
          : {}),
        allowDeliveryOrders: branchAllowDelivery,
      });
    },
    onSuccess: () => {
      setBranchSettingsErr(null);
      setBranchSettingsMsg('Branch settings saved.');
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId],
      });
      void queryClient.invalidateQueries({
        queryKey: ['restaurants', selectedRestaurantId, 'branches'],
      });
    },
    onError: (err) => {
      setBranchSettingsMsg(null);
      setBranchSettingsErr(
        err instanceof Error ? err.message : 'Unable to save branch settings',
      );
    },
  });

  const createBranchMutation = useMutation({
    mutationFn: () => {
      if (!selectedRestaurantId) throw new Error('Select a restaurant first');
      const parsedLat = newBranchLatitude.trim()
        ? Number.parseFloat(newBranchLatitude)
        : undefined;
      const parsedLng = newBranchLongitude.trim()
        ? Number.parseFloat(newBranchLongitude)
        : undefined;
      const parsedDineIn = Number.parseInt(newBranchDineInMeters || '150', 10);
      const parsedDelivery = Number.parseFloat(newBranchDeliveryKm || '5');
      return adminApi.createBranch(selectedRestaurantId, {
        name: newBranchName.trim(),
        code: newBranchCode.trim().toUpperCase(),
        ...(newBranchCity.trim() ? { city: newBranchCity.trim() } : {}),
        ...(newBranchPhone.trim() ? { phone: newBranchPhone.trim() } : {}),
        ...(newBranchUpiVpa.trim() ? { upiVpa: newBranchUpiVpa.trim() } : {}),
        timezone: 'Asia/Kolkata',
        ...(Number.isFinite(parsedLat)
          ? { latitude: Number(parsedLat!.toFixed(6)) }
          : {}),
        ...(Number.isFinite(parsedLng)
          ? { longitude: Number(parsedLng!.toFixed(6)) }
          : {}),
        ...(Number.isFinite(parsedDineIn)
          ? { dineInMaxDistanceMeters: parsedDineIn }
          : {}),
        ...(Number.isFinite(parsedDelivery)
          ? { deliveryMaxDistanceKm: Number(parsedDelivery.toFixed(2)) }
          : {}),
        allowDeliveryOrders: newBranchAllowDelivery,
      });
    },
    onSuccess: (created) => {
      setNewBranchErr(null);
      setNewBranchMsg(`Branch "${created.name}" (${created.code}) created.`);
      setNewBranchName('');
      setNewBranchCode('');
      setNewBranchCity('');
      setNewBranchPhone('');
      setNewBranchUpiVpa('');
      setNewBranchLatitude('');
      setNewBranchLongitude('');
      setShowNewBranchMap(false);
      void queryClient.invalidateQueries({
        queryKey: ['restaurants', selectedRestaurantId, 'branches'],
      });
    },
    onError: (err) => {
      setNewBranchMsg(null);
      setNewBranchErr(
        err instanceof Error ? err.message : 'Unable to create branch',
      );
    },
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

  const handleCreateStaffSubmit = (e: FormEvent) => {
    e.preventDefault();
    setStaffError(null);
    setStaffSuccess(null);
    if (staffRole !== 'RESTAURANT_ADMIN' && !targetBranchForStaff) {
      setStaffError('Select a branch for this branch-level role.');
      return;
    }
    createStaffMutation.mutate();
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

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Restaurant Settings & Shared Merchant UPI */}
        <Card className="min-w-0">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Store className="h-5 w-5 shrink-0 text-orange-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Restaurant & Merchant UPI Settings
                  </h2>
                  <p className="text-xs text-slate-500">
                    Shared Merchant UPI ID, legal entity details, and default GST
                    billing rules.
                  </p>
                </div>
              </div>
              <Badge
                variant={
                  restaurantQuery.data?.settings?.upiVpa ? 'success' : 'warning'
                }
              >
                <QrCode className="h-3 w-3" />
                {restaurantQuery.data?.settings?.upiVpa
                  ? restaurantQuery.data.settings.upiVpa
                  : 'UPI VPA Not Set'}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {canUpdateRestaurant ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setRestSettingsErr(null);
                  setRestSettingsMsg(null);
                  saveRestaurantSettingsMutation.mutate();
                }}
                className="space-y-3"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Merchant UPI VPA *
                    </label>
                    <Input
                      value={restUpiVpa}
                      onChange={(e) => setRestUpiVpa(e.target.value)}
                      placeholder="e.g. merchant@okaxis"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      UPI Payee Name
                    </label>
                    <Input
                      value={restUpiPayeeName}
                      onChange={(e) => setRestUpiPayeeName(e.target.value)}
                      placeholder="Display name in UPI app"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Legal Business Name
                    </label>
                    <Input
                      value={restLegalName}
                      onChange={(e) => setRestLegalName(e.target.value)}
                      placeholder="e.g. Spice Garden Pvt Ltd"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      GSTIN (15-char)
                    </label>
                    <Input
                      value={restGstin}
                      onChange={(e) => setRestGstin(e.target.value)}
                      placeholder="e.g. 19AABCU9603R1ZM"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Invoice Prefix
                    </label>
                    <Input
                      value={restInvoicePrefix}
                      onChange={(e) => setRestInvoicePrefix(e.target.value)}
                      placeholder="INV"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Default GST Type
                    </label>
                    <select
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                      value={restDefaultGstType}
                      onChange={(e) =>
                        setRestDefaultGstType(e.target.value as GstType)
                      }
                    >
                      <option value="CGST_SGST">CGST + SGST</option>
                      <option value="IGST">IGST</option>
                      <option value="EXEMPT">Exempt</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 pt-1 text-xs font-medium text-slate-700">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={restAllowCash}
                      onChange={(e) => setRestAllowCash(e.target.checked)}
                    />
                    Allow Cash Payments
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={restAllowOnline}
                      onChange={(e) => setRestAllowOnline(e.target.checked)}
                    />
                    Allow QR Ordering
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={restTaxInclusive}
                      onChange={(e) => setRestTaxInclusive(e.target.checked)}
                    />
                    Tax-Inclusive Menu Prices
                  </label>
                </div>

                {restSettingsErr && (
                  <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {restSettingsErr}
                  </p>
                )}
                {restSettingsMsg && (
                  <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                    {restSettingsMsg}
                  </p>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={saveRestaurantSettingsMutation.isPending}
                >
                  {saveRestaurantSettingsMutation.isPending
                    ? 'Saving...'
                    : 'Save Restaurant & UPI Settings'}
                </Button>
              </form>
            ) : (
              <p className="text-sm text-slate-500">
                Restaurant-level UPI & legal settings can be updated by the
                Restaurant Owner or Administrator.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Selected Branch Settings & Branch UPI Override */}
        <Card className="min-w-0">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 shrink-0 text-orange-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Branch Settings ({branchContext.branch.name})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Branch UPI VPA override, address on GST bills, and Google
                    Review link.
                  </p>
                </div>
              </div>
              <Badge
                variant={
                  branchDetailsQuery.data?.upiVpa ||
                  restaurantQuery.data?.settings?.upiVpa
                    ? 'success'
                    : 'warning'
                }
              >
                Effective UPI:{' '}
                {branchDetailsQuery.data?.upiVpa ||
                  restaurantQuery.data?.settings?.upiVpa ||
                  'Not Configured'}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {canUpdateBranch ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setBranchSettingsErr(null);
                  setBranchSettingsMsg(null);
                  saveBranchSettingsMutation.mutate();
                }}
                className="space-y-3"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Branch UPI VPA Override
                    </label>
                    <Input
                      value={branchUpiVpa}
                      onChange={(e) => setBranchUpiVpa(e.target.value)}
                      placeholder="Leave blank to use restaurant UPI"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Branch UPI Payee Name
                    </label>
                    <Input
                      value={branchUpiPayeeName}
                      onChange={(e) => setBranchUpiPayeeName(e.target.value)}
                      placeholder="Branch payee name"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Branch Phone
                    </label>
                    <Input
                      value={branchPhone}
                      onChange={(e) => setBranchPhone(e.target.value)}
                      placeholder="+919876543210"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Branch Email
                    </label>
                    <Input
                      type="email"
                      value={branchEmail}
                      onChange={(e) => setBranchEmail(e.target.value)}
                      placeholder="branch@restaurant.com"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Street Address
                    </label>
                    <Input
                      value={branchAddress}
                      onChange={(e) => setBranchAddress(e.target.value)}
                      placeholder="Shop / Building address"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      City
                    </label>
                    <Input
                      value={branchCity}
                      onChange={(e) => setBranchCity(e.target.value)}
                      placeholder="City"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      State
                    </label>
                    <Input
                      value={branchState}
                      onChange={(e) => setBranchState(e.target.value)}
                      placeholder="State"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Postal Code
                    </label>
                    <Input
                      value={branchPostal}
                      onChange={(e) => setBranchPostal(e.target.value)}
                      placeholder="PIN Code"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Timezone
                    </label>
                    <Input
                      value={branchTimezone}
                      onChange={(e) => setBranchTimezone(e.target.value)}
                      placeholder="Asia/Kolkata"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Branch GSTIN Override
                    </label>
                    <Input
                      value={branchGstin}
                      onChange={(e) => setBranchGstin(e.target.value)}
                      placeholder="Optional branch GSTIN"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Google Review URL
                    </label>
                    <Input
                      value={branchGoogleReviewUrl}
                      onChange={(e) => setBranchGoogleReviewUrl(e.target.value)}
                      placeholder="https://g.page/r/.../review"
                    />
                  </div>
                </div>

                <BranchLocationMap
                  latitude={branchLatitude}
                  longitude={branchLongitude}
                  dineInMeters={branchDineInMeters}
                  deliveryKm={branchDeliveryKm}
                  allowDelivery={branchAllowDelivery}
                  onChangeLatitude={setBranchLatitude}
                  onChangeLongitude={setBranchLongitude}
                  onChangeDineInMeters={setBranchDineInMeters}
                  onChangeDeliveryKm={setBranchDeliveryKm}
                  onChangeAllowDelivery={setBranchAllowDelivery}
                />

                {selectedBranchId && (
                  <BranchDeliveryLinkBox
                    branchId={selectedBranchId}
                    restaurantId={selectedRestaurantId}
                    deliveryToken={branchDetailsQuery.data?.deliveryToken}
                    canRegenerate={canUpdateBranch}
                  />
                )}

                {branchSettingsErr && (
                  <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {branchSettingsErr}
                  </p>
                )}
                {branchSettingsMsg && (
                  <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                    {branchSettingsMsg}
                  </p>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={saveBranchSettingsMutation.isPending}
                >
                  {saveBranchSettingsMutation.isPending
                    ? 'Saving...'
                    : 'Save Branch Settings'}
                </Button>
              </form>
            ) : (
              <p className="text-sm text-slate-500">
                Branch update permission is required to modify branch settings.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Restaurant Branches & Create Additional Branch */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <GitBranchPlus className="h-5 w-5 text-orange-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Branches of This Restaurant ({branches.length})
              </h2>
              <p className="text-xs text-slate-500">
                Restaurant owners can add additional branches under this
                restaurant while staying isolated from other tenants.
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {branches.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    {b.name} ({b.code})
                  </p>
                  <p className="text-xs text-slate-500">
                    {b.city ? `${b.city} · ` : ''}
                    {b.timezone}
                  </p>
                </div>
                <Badge variant={b.status === 'ACTIVE' ? 'success' : 'warning'}>
                  {b.status}
                </Badge>
              </div>
            ))}
          </div>

          {canCreateBranch && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setNewBranchErr(null);
                setNewBranchMsg(null);
                createBranchMutation.mutate();
              }}
              className="space-y-3 border-t border-slate-100 pt-4"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Create Additional Branch
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
                <Input
                  required
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  placeholder="Branch Name *"
                />
                <Input
                  required
                  value={newBranchCode}
                  onChange={(e) => setNewBranchCode(e.target.value)}
                  placeholder="Code (e.g. KOL02) *"
                />
                <Input
                  value={newBranchCity}
                  onChange={(e) => setNewBranchCity(e.target.value)}
                  placeholder="City"
                />
                <Input
                  value={newBranchPhone}
                  onChange={(e) => setNewBranchPhone(e.target.value)}
                  placeholder="Phone"
                />
                <Input
                  value={newBranchUpiVpa}
                  onChange={(e) => setNewBranchUpiVpa(e.target.value)}
                  placeholder="Branch UPI (optional)"
                />
                <Button
                  type="submit"
                  variant="primary"
                  disabled={createBranchMutation.isPending}
                >
                  <GitBranchPlus className="h-4 w-4" />
                  {createBranchMutation.isPending ? 'Adding...' : 'Add Branch'}
                </Button>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => setShowNewBranchMap((prev) => !prev)}
                  className="text-xs font-semibold text-orange-700 hover:underline cursor-pointer"
                >
                  {showNewBranchMap
                    ? 'Hide branch location & delivery map'
                    : '+ Set branch location & delivery range on map (optional)'}
                </button>
              </div>
              {showNewBranchMap && (
                <BranchLocationMap
                  latitude={newBranchLatitude}
                  longitude={newBranchLongitude}
                  dineInMeters={newBranchDineInMeters}
                  deliveryKm={newBranchDeliveryKm}
                  allowDelivery={newBranchAllowDelivery}
                  onChangeLatitude={setNewBranchLatitude}
                  onChangeLongitude={setNewBranchLongitude}
                  onChangeDineInMeters={setNewBranchDineInMeters}
                  onChangeDeliveryKm={setNewBranchDeliveryKm}
                  onChangeAllowDelivery={setNewBranchAllowDelivery}
                />
              )}
              {newBranchErr && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {newBranchErr}
                </p>
              )}
              {newBranchMsg && (
                <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                  {newBranchMsg}
                </p>
              )}
            </form>
          )}
        </CardContent>
      </Card>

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

      {canManageMemberships && selectedRestaurantId && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-orange-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Create Staff Account (Branch Admin, Waiter, Kitchen, Cashier)
                </h2>
                <p className="text-xs text-slate-500">
                  Create direct login credentials for a Branch Admin, a single
                  shared Waiter login credential, or kitchen/cashier staff.
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateStaffSubmit} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Role *
                  </label>
                  <select
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
                    value={staffRole}
                    onChange={(e) =>
                      setStaffRole(e.target.value as StaffRoleChoice)
                    }
                  >
                    <option value="BRANCH_MANAGER">
                      Branch Admin (BRANCH_MANAGER)
                    </option>
                    <option value="WAITER">
                      Waiter Credential (WAITER)
                    </option>
                    <option value="KITCHEN">Kitchen Staff (KITCHEN)</option>
                    <option value="CASHIER">Cashier (CASHIER)</option>
                    <option value="INVENTORY_MANAGER">
                      Inventory Manager (INVENTORY_MANAGER)
                    </option>
                    <option value="RESTAURANT_ADMIN">
                      Restaurant Admin (All Branches)
                    </option>
                  </select>
                </div>

                {staffRole !== 'RESTAURANT_ADMIN' && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Assigned Branch *
                    </label>
                    <select
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
                      value={targetBranchForStaff}
                      onChange={(e) => setStaffBranchId(e.target.value)}
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Display Name *
                  </label>
                  <Input
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder={
                      staffRole === 'WAITER'
                        ? 'e.g. Floor Waiter Team'
                        : 'e.g. Branch Admin Name'
                    }
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Login Email *
                  </label>
                  <Input
                    type="email"
                    required
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder={
                      staffRole === 'WAITER'
                        ? 'waiter@restaurant.com'
                        : 'manager@restaurant.com'
                    }
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Password (min 8 chars) *
                  </label>
                  <div className="relative">
                    <Input
                      type={showStaffPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      className="pr-10"
                      value={staffPassword}
                      onChange={(e) => setStaffPassword(e.target.value)}
                      placeholder="Set initial password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowStaffPassword((prev) => !prev)}
                      aria-label={
                        showStaffPassword ? 'Hide password' : 'Show password'
                      }
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600"
                    >
                      {showStaffPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Phone (Optional)
                  </label>
                  <Input
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder="+919876543210"
                  />
                </div>
              </div>

              {staffError && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {staffError}
                </p>
              )}
              {staffSuccess && (
                <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                  {staffSuccess}
                </p>
              )}

              <Button
                type="submit"
                variant="primary"
                disabled={createStaffMutation.isPending}
              >
                <UserPlus className="h-4 w-4" />
                {createStaffMutation.isPending
                  ? 'Creating Account...'
                  : 'Create Staff Credential'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {canReadMemberships && (
        <Card>
          <CardHeader>
            <h2 className="text-base font-bold text-slate-900">
              Restaurant Team Directory
            </h2>
          </CardHeader>
          <CardContent className="space-y-3">
            {staffDirErr && (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {staffDirErr}
              </p>
            )}
            {staffDirMsg && (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                {staffDirMsg}
              </p>
            )}
            {restaurantMembershipsQuery.isLoading ? (
              <p className="text-sm text-slate-500">Loading restaurant team...</p>
            ) : (restaurantMembershipsQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">
                No staff members added yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {(restaurantMembershipsQuery.data ?? []).map((member) => (
                  <div
                    key={member.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {member.user.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {member.user.email}
                        {member.user.phone ? ` · ${member.user.phone}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {member.role && (
                        <Badge variant="success">{member.role}</Badge>
                      )}
                      {member.branchMemberships
                        .filter((bm) => bm.isActive)
                        .map((bm) => (
                          <Badge key={bm.id} variant="info">
                            {bm.branch.name}: {bm.role}
                          </Badge>
                        ))}
                      {canManageMemberships &&
                        member.user.id !== currentUser?.id && (
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={removeMemberMutation.isPending}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Remove ${member.user.name} (${member.user.email}) from this restaurant?`,
                                )
                              ) {
                                removeMemberMutation.mutate(member.id);
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove Staff
                          </Button>
                        )}
                    </div>
                  </div>
                ))}
              </div>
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
                    <div className="flex items-center gap-2">
                      <Badge variant="info">{entry.role}</Badge>
                      {canManageMemberships &&
                        entry.membership.user.id !== currentUser?.id && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={removeBranchMemberMutation.isPending}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Remove ${entry.membership.user.name} from this branch?`,
                                )
                              ) {
                                removeBranchMemberMutation.mutate(
                                  entry.membership.id,
                                );
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                            Remove from Branch
                          </Button>
                        )}
                    </div>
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
