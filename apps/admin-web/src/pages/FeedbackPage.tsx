import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ExternalLink,
  MessageCircleWarning,
  Save,
  Star,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { hasPermission } from '@/lib/permissions';
import { formatTimeAgo } from '@/lib/utils';
import { adminApi } from '@/services/admin-api';
import type { ServiceRecoveryStatus } from '@/types/admin';

function recoveryBadgeVariant(
  status: ServiceRecoveryStatus,
): 'danger' | 'warning' | 'success' | 'default' {
  switch (status) {
    case 'PENDING':
      return 'danger';
    case 'IN_PROGRESS':
      return 'warning';
    case 'RESOLVED':
      return 'success';
    default:
      return 'default';
  }
}

export function FeedbackPage() {
  const queryClient = useQueryClient();
  const { selectedBranchId, permissions } = useAdminBranch();
  const canUpdateBranch = hasPermission(permissions, 'branch:update');

  const [recoveryFilter, setRecoveryFilter] = useState<
    ServiceRecoveryStatus | ''
  >('');
  const [googleUrlInput, setGoogleUrlInput] = useState('');
  const [savedUrlMsg, setSavedUrlMsg] = useState<string | null>(null);
  const [notesByFeedbackId, setNotesByFeedbackId] = useState<
    Record<string, string>
  >({});

  const branchQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'details'],
    queryFn: () => adminApi.getBranchDetails(selectedBranchId!),
    enabled: Boolean(selectedBranchId),
  });

  useEffect(() => {
    if (branchQuery.data) {
      setGoogleUrlInput(branchQuery.data.googleReviewUrl ?? '');
    }
  }, [branchQuery.data]);

  const summaryQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'feedback', 'summary'],
    queryFn: () => adminApi.getBranchFeedbackSummary(selectedBranchId!),
    enabled: Boolean(selectedBranchId),
  });

  const listQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'feedback', 'list', recoveryFilter],
    queryFn: () =>
      adminApi.listBranchFeedback(selectedBranchId!, {
        recoveryStatus: recoveryFilter || undefined,
      }),
    enabled: Boolean(selectedBranchId),
  });

  const saveUrlMutation = useMutation({
    mutationFn: () => {
      if (!selectedBranchId) throw new Error('Select a branch first');
      return adminApi.updateBranchGoogleReviewUrl(
        selectedBranchId,
        googleUrlInput.trim() || null,
      );
    },
    onSuccess: () => {
      setSavedUrlMsg('Google Review URL saved');
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId, 'details'],
      });
    },
  });

  const recoveryMutation = useMutation({
    mutationFn: (params: {
      feedbackId: string;
      recoveryStatus: 'IN_PROGRESS' | 'RESOLVED';
      recoveryNotes?: string;
    }) => {
      if (!selectedBranchId) throw new Error('Select a branch first');
      return adminApi.updateFeedbackRecovery(selectedBranchId, params.feedbackId, {
        recoveryStatus: params.recoveryStatus,
        recoveryNotes: params.recoveryNotes,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['branch', selectedBranchId, 'feedback'],
      });
    },
  });

  const handleSaveGoogleUrl = (e: FormEvent) => {
    e.preventDefault();
    setSavedUrlMsg(null);
    saveUrlMutation.mutate();
  };

  if (!selectedBranchId) {
    return (
      <p className="text-sm text-slate-500">
        Select a branch from the sidebar to review customer feedback and
        service recovery tickets.
      </p>
    );
  }

  const summary = summaryQuery.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Customer Feedback &amp; Google Reviews
        </h1>
        <p className="text-sm text-slate-500">
          Monitor guest ratings, track equal-access Google Review clicks, and
          resolve private negative-feedback recovery alerts.
        </p>
      </div>

      {summary ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">Average Rating</p>
              <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-slate-900">
                <Star className="h-5 w-5 fill-amber-400 text-amber-500" />
                {summary.averageRating.toFixed(1)} / 5
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {summary.totalCount} total responses
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">Pending Recovery Alerts</p>
              <p className="mt-1 text-2xl font-bold text-rose-600">
                {summary.recovery.pendingCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {summary.recovery.inProgressCount} in progress ·{' '}
                {summary.recovery.resolvedCount} resolved
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">Google Review Invites</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {summary.googleReviews.invitedCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Equal opportunity shown to all diners
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">Google Review Clicks</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {summary.googleReviews.clickedCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {summary.googleReviews.clickThroughRatePercent}% CTR
              </p>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ExternalLink className="h-5 w-5 text-orange-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Branch Google Review Link (Equal Invitation Policy)
            </h2>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveGoogleUrl} className="space-y-3">
            <p className="text-xs text-slate-600">
              Every customer who leaves post-meal feedback (1–5 stars) receives an
              equal invitation to post an honest review at this link. Negative
              ratings additionally raise private recovery alerts below.
            </p>
            <div className="flex flex-wrap gap-2">
              <Input
                className="min-w-64 flex-1"
                type="url"
                placeholder="https://g.page/r/your-restaurant-review-id/review"
                disabled={!canUpdateBranch}
                value={googleUrlInput}
                onChange={(e) => setGoogleUrlInput(e.target.value)}
              />
              {canUpdateBranch ? (
                <Button
                  type="submit"
                  size="sm"
                  disabled={saveUrlMutation.isPending}
                >
                  <Save className="mr-1.5 h-4 w-4" />
                  {saveUrlMutation.isPending ? 'Saving...' : 'Save Review Link'}
                </Button>
              ) : null}
            </div>
            {savedUrlMsg ? (
              <p className="flex items-center gap-1.5 text-xs text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                {savedUrlMsg}
              </p>
            ) : null}
            {saveUrlMutation.error ? (
              <p className="text-xs text-rose-600">
                {(saveUrlMutation.error as Error).message}
              </p>
            ) : null}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MessageCircleWarning className="h-5 w-5 text-orange-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Feedback &amp; Service Recovery Queue
              </h2>
            </div>
            <select
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700"
              value={recoveryFilter}
              onChange={(e) =>
                setRecoveryFilter(e.target.value as ServiceRecoveryStatus | '')
              }
            >
              <option value="">All Feedback</option>
              <option value="PENDING">Pending Recovery</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="RESOLVED">Resolved</option>
              <option value="NONE">Positive (No Recovery Needed)</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {listQuery.isLoading ? (
            <p className="text-sm text-slate-500">Loading feedback...</p>
          ) : (listQuery.data?.items.length ?? 0) === 0 ? (
            <p className="text-sm text-slate-500">
              No feedback records match your filter.
            </p>
          ) : (
            <div className="space-y-3">
              {listQuery.data?.items.map((fb) => (
                <div
                  key={fb.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="flex items-center gap-1 font-bold text-slate-900">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                          {fb.rating} / 5
                        </span>
                        {fb.tableNumberSnapshot ? (
                          <span className="text-slate-500">
                            Table {fb.tableNumberSnapshot}
                          </span>
                        ) : null}
                        {fb.customerName ? (
                          <span className="text-slate-700">
                            · {fb.customerName}
                          </span>
                        ) : null}
                        <span className="text-slate-400">
                          · {formatTimeAgo(fb.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-slate-800">
                        {fb.comment ?? 'No written comment'}
                      </p>
                      {fb.googleReviewClickedAt ? (
                        <p className="mt-1 text-[11px] text-emerald-700">
                          Guest clicked Google Review invitation
                        </p>
                      ) : null}
                    </div>

                    <Badge variant={recoveryBadgeVariant(fb.recoveryStatus)}>
                      Recovery: {fb.recoveryStatus}
                    </Badge>
                  </div>

                  {fb.recoveryNotes ? (
                    <p className="mt-2 rounded-lg bg-slate-50 p-2 text-slate-600">
                      Notes: {fb.recoveryNotes}
                    </p>
                  ) : null}

                  {canUpdateBranch &&
                  (fb.recoveryStatus === 'PENDING' ||
                    fb.recoveryStatus === 'IN_PROGRESS') ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      <Input
                        className="min-w-52 flex-1"
                        placeholder="Recovery follow-up notes..."
                        value={notesByFeedbackId[fb.id] ?? fb.recoveryNotes ?? ''}
                        onChange={(e) =>
                          setNotesByFeedbackId((prev) => ({
                            ...prev,
                            [fb.id]: e.target.value,
                          }))
                        }
                      />
                      {fb.recoveryStatus === 'PENDING' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={recoveryMutation.isPending}
                          onClick={() =>
                            recoveryMutation.mutate({
                              feedbackId: fb.id,
                              recoveryStatus: 'IN_PROGRESS',
                              recoveryNotes: notesByFeedbackId[fb.id],
                            })
                          }
                        >
                          Mark In Progress
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        disabled={recoveryMutation.isPending}
                        onClick={() =>
                          recoveryMutation.mutate({
                            feedbackId: fb.id,
                            recoveryStatus: 'RESOLVED',
                            recoveryNotes: notesByFeedbackId[fb.id],
                          })
                        }
                      >
                        Resolve Recovery
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
