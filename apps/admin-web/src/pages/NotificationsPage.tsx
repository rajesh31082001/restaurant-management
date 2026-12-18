import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { hasPermission } from '@/lib/permissions';
import { formatTimeAgo } from '@/lib/utils';
import { adminApi } from '@/services/admin-api';
import type {
  CampaignDispatchResult,
  NotificationPreferenceRecord,
  NotificationStatus,
} from '@/types/admin';

function statusBadgeVariant(
  status: NotificationStatus,
): 'success' | 'info' | 'warning' | 'danger' | 'default' {
  switch (status) {
    case 'DELIVERED':
    case 'READ':
    case 'SENT':
      return 'success';
    case 'QUEUED':
    case 'PROCESSING':
      return 'info';
    case 'FAILED':
      return 'danger';
    case 'SKIPPED_OPTED_OUT':
    case 'SKIPPED_NO_CONSENT':
    case 'SKIPPED_DISABLED':
      return 'warning';
    default:
      return 'default';
  }
}

const PREF_TOGGLES: Array<{
  key: keyof Pick<
    NotificationPreferenceRecord,
    | 'whatsappEnabled'
    | 'notifyOrderConfirmation'
    | 'notifyOrderAccepted'
    | 'notifyOrderPreparing'
    | 'notifyOrderReady'
    | 'notifyWaiterAlert'
    | 'notifyBill'
    | 'notifyPaymentReceipt'
    | 'notifyFeedbackRequest'
    | 'notifyServiceRecovery'
    | 'marketingEnabled'
  >;
  label: string;
}> = [
  { key: 'whatsappEnabled', label: 'Master WhatsApp Automation Enabled' },
  { key: 'notifyOrderConfirmation', label: 'Order Confirmation' },
  { key: 'notifyOrderAccepted', label: 'Order Accepted' },
  { key: 'notifyOrderPreparing', label: 'Food Preparing Update' },
  { key: 'notifyOrderReady', label: 'Order Ready Notification' },
  { key: 'notifyWaiterAlert', label: 'Staff Waiter Alert' },
  { key: 'notifyBill', label: 'Bill Ready Notification' },
  { key: 'notifyPaymentReceipt', label: 'Payment Confirmation & Receipt' },
  { key: 'notifyFeedbackRequest', label: 'Post-Payment Feedback Request' },
  { key: 'notifyServiceRecovery', label: 'Owner Service Recovery Alerts' },
  { key: 'marketingEnabled', label: 'Opted-In Promotional Campaigns' },
];

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const { selectedBranchId, permissions } = useAdminBranch();
  const canUpdateBranch = hasPermission(permissions, 'branch:update');

  const [statusFilter, setStatusFilter] = useState<NotificationStatus | ''>('');
  const [draftPrefs, setDraftPrefs] =
    useState<NotificationPreferenceRecord | null>(null);
  const [prefSavedMsg, setPrefSavedMsg] = useState<string | null>(null);
  const [offerMessage, setOfferMessage] = useState('');
  const [campaignResult, setCampaignResult] =
    useState<CampaignDispatchResult | null>(null);

  const prefsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'notifications', 'preferences'],
    queryFn: () => adminApi.getNotificationPreferences(selectedBranchId!),
    enabled: Boolean(selectedBranchId),
  });

  useEffect(() => {
    if (prefsQuery.data) {
      setDraftPrefs(prefsQuery.data);
    }
  }, [prefsQuery.data]);

  const logsQuery = useQuery({
    queryKey: [
      'branch',
      selectedBranchId,
      'notifications',
      'logs',
      statusFilter,
    ],
    queryFn: () =>
      adminApi.listNotificationLogs(selectedBranchId!, {
        status: statusFilter || undefined,
        limit: 40,
      }),
    enabled: Boolean(selectedBranchId),
  });

  const savePrefsMutation = useMutation({
    mutationFn: () => {
      if (!selectedBranchId || !draftPrefs) {
        throw new Error('Preferences not loaded');
      }
      return adminApi.updateNotificationPreferences(selectedBranchId, {
        whatsappEnabled: draftPrefs.whatsappEnabled,
        notifyOrderConfirmation: draftPrefs.notifyOrderConfirmation,
        notifyOrderAccepted: draftPrefs.notifyOrderAccepted,
        notifyOrderPreparing: draftPrefs.notifyOrderPreparing,
        notifyOrderReady: draftPrefs.notifyOrderReady,
        notifyWaiterAlert: draftPrefs.notifyWaiterAlert,
        notifyBill: draftPrefs.notifyBill,
        notifyPaymentReceipt: draftPrefs.notifyPaymentReceipt,
        notifyFeedbackRequest: draftPrefs.notifyFeedbackRequest,
        notifyServiceRecovery: draftPrefs.notifyServiceRecovery,
        marketingEnabled: draftPrefs.marketingEnabled,
        staffAlertWhatsappNumber: draftPrefs.staffAlertWhatsappNumber || undefined,
        ownerAlertWhatsappNumber: draftPrefs.ownerAlertWhatsappNumber || undefined,
      });
    },
    onSuccess: (updated) => {
      setDraftPrefs(updated);
      setPrefSavedMsg('Notification preferences saved');
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId, 'notifications', 'preferences'],
      });
    },
  });

  const campaignMutation = useMutation({
    mutationFn: () => {
      if (!selectedBranchId) throw new Error('Select a branch first');
      return adminApi.sendPromotionalCampaign(selectedBranchId, {
        idempotencyKey: `ui-camp-${Date.now()}`,
        offerMessage: offerMessage.trim(),
      });
    },
    onSuccess: (result) => {
      setCampaignResult(result);
      setOfferMessage('');
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId, 'notifications', 'logs'],
      });
    },
  });

  const handleSavePrefs = (e: FormEvent) => {
    e.preventDefault();
    setPrefSavedMsg(null);
    savePrefsMutation.mutate();
  };

  const handleSendCampaign = (e: FormEvent) => {
    e.preventDefault();
    if (!offerMessage.trim()) return;
    campaignMutation.mutate();
  };

  if (!selectedBranchId) {
    return (
      <p className="text-sm text-slate-500">
        Select a branch from the sidebar to manage WhatsApp automation.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            WhatsApp Automation
          </h1>
          <p className="text-sm text-slate-500">
            Configure WhatsApp triggers, dispatch opted-in campaigns, and audit
            delivery logs.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void logsQuery.refetch()}
        >
          <RefreshCw className="mr-1.5 h-4 w-4" />
          Refresh Logs
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-orange-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Branch Notification Preferences
              </h2>
            </div>
          </CardHeader>
          <CardContent>
            {prefsQuery.isLoading || !draftPrefs ? (
              <p className="text-sm text-slate-500">Loading preferences...</p>
            ) : (
              <form onSubmit={handleSavePrefs} className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-2">
                  {PREF_TOGGLES.map((item) => (
                    <label
                      key={item.key}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={draftPrefs[item.key]}
                        disabled={!canUpdateBranch}
                        onChange={(e) =>
                          setDraftPrefs((prev) =>
                            prev
                              ? { ...prev, [item.key]: e.target.checked }
                              : prev,
                          )
                        }
                        className="h-4 w-4 accent-orange-600"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Staff Alert WhatsApp (E.164)
                    </label>
                    <Input
                      placeholder="+919876543210"
                      disabled={!canUpdateBranch}
                      value={draftPrefs.staffAlertWhatsappNumber ?? ''}
                      onChange={(e) =>
                        setDraftPrefs((prev) =>
                          prev
                            ? {
                                ...prev,
                                staffAlertWhatsappNumber: e.target.value,
                              }
                            : prev,
                        )
                      }
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Owner Recovery WhatsApp (E.164)
                    </label>
                    <Input
                      placeholder="+919876543210"
                      disabled={!canUpdateBranch}
                      value={draftPrefs.ownerAlertWhatsappNumber ?? ''}
                      onChange={(e) =>
                        setDraftPrefs((prev) =>
                          prev
                            ? {
                                ...prev,
                                ownerAlertWhatsappNumber: e.target.value,
                              }
                            : prev,
                        )
                      }
                    />
                  </div>
                </div>

                {prefSavedMsg ? (
                  <p className="flex items-center gap-1.5 text-xs text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    {prefSavedMsg}
                  </p>
                ) : null}

                {savePrefsMutation.error ? (
                  <p className="text-xs text-rose-600">
                    {(savePrefsMutation.error as Error).message}
                  </p>
                ) : null}

                {canUpdateBranch ? (
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savePrefsMutation.isPending}
                  >
                    <Save className="mr-1.5 h-4 w-4" />
                    {savePrefsMutation.isPending
                      ? 'Saving...'
                      : 'Save Preferences'}
                  </Button>
                ) : null}
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-orange-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Promotional Campaign (Opt-In Only)
              </h2>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-slate-600">
              Only customers who explicitly opted into WhatsApp marketing and
              have not sent STOP receive promotional templates. Utility
              notifications remain strictly separated.
            </p>

            {draftPrefs && !draftPrefs.marketingEnabled ? (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>
                  Enable &quot;Opted-In Promotional Campaigns&quot; in
                  preferences before dispatching marketing broadcasts.
                </span>
              </div>
            ) : null}

            <form onSubmit={handleSendCampaign} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Offer Message (inserted into approved promotion template)
                </label>
                <Input
                  placeholder="Flat 20% off Chef Specials tonight until 10 PM"
                  disabled={!canUpdateBranch || campaignMutation.isPending}
                  value={offerMessage}
                  onChange={(e) => setOfferMessage(e.target.value)}
                />
              </div>

              {campaignMutation.error ? (
                <p className="text-xs text-rose-600">
                  {(campaignMutation.error as Error).message}
                </p>
              ) : null}

              {campaignResult ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                  Evaluated {campaignResult.totalCustomersEvaluated} customers:
                  queued <strong>{campaignResult.queuedCount}</strong>, opted out{' '}
                  <strong>{campaignResult.skippedOptOutCount}</strong>, no
                  consent{' '}
                  <strong>{campaignResult.skippedNoConsentCount}</strong>.
                </div>
              ) : null}

              {canUpdateBranch ? (
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    campaignMutation.isPending ||
                    !offerMessage.trim() ||
                    !draftPrefs?.marketingEnabled
                  }
                >
                  <Megaphone className="mr-1.5 h-4 w-4" />
                  {campaignMutation.isPending
                    ? 'Dispatching...'
                    : 'Queue Campaign'}
                </Button>
              ) : null}
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Notification Audit &amp; Delivery Logs
            </h2>
            <select
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as NotificationStatus | '')
              }
            >
              <option value="">All Statuses</option>
              <option value="QUEUED">Queued</option>
              <option value="SENT">Sent</option>
              <option value="DELIVERED">Delivered</option>
              <option value="READ">Read</option>
              <option value="FAILED">Failed</option>
              <option value="SKIPPED_OPTED_OUT">Skipped (Opted Out)</option>
              <option value="SKIPPED_NO_CONSENT">Skipped (No Consent)</option>
              <option value="SKIPPED_DISABLED">Skipped (Disabled)</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {logsQuery.isLoading ? (
            <p className="text-sm text-slate-500">Loading delivery logs...</p>
          ) : (logsQuery.data?.items.length ?? 0) === 0 ? (
            <p className="text-sm text-slate-500">
              No WhatsApp notification records found for the current filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Event</th>
                    <th className="py-2 pr-3 font-medium">Recipient</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Attempts</th>
                    <th className="py-2 pr-3 font-medium">Message / Reason</th>
                    <th className="py-2 font-medium">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logsQuery.data?.items.map((log) => (
                    <tr key={log.id} className="align-top text-slate-700">
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-slate-900">
                          {log.eventType}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {log.category} · {log.templateName}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px]">
                        {log.recipientPhone}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge variant={statusBadgeVariant(log.status)}>
                          {log.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3">{log.attemptCount}</td>
                      <td className="max-w-md py-2.5 pr-3">
                        <p className="line-clamp-2 text-slate-700">
                          {log.renderedBody}
                        </p>
                        {log.lastError || log.skipReason ? (
                          <p className="mt-0.5 text-[11px] text-rose-600">
                            {log.lastError ?? log.skipReason}
                          </p>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-slate-500">
                        {formatTimeAgo(log.createdAt)}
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
