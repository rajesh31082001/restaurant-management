import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Building2,
  CalendarClock,
  CreditCard,
  FileSpreadsheet,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { formatMoney } from '@/lib/utils';
import { adminApi } from '@/services/admin-api';
import type {
  OrderStatus,
  PaymentMethod,
  ReportGranularity,
} from '@/types/admin';

function defaultStartDate(): string {
  const dt = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000);
  return dt.toISOString().slice(0, 10);
}

function defaultEndDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ReportsPage() {
  const queryClient = useQueryClient();
  const {
    branches,
    selectedRestaurantId,
    selectedBranchId,
    branchContext,
  } = useAdminBranch();

  const isTenantAdmin = Boolean(branchContext?.tenantRole);
  const [scopeMode, setScopeMode] = useState<'ALL_BRANCHES' | 'CURRENT_BRANCH'>(
    isTenantAdmin ? 'ALL_BRANCHES' : 'CURRENT_BRANCH',
  );
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [granularity, setGranularity] = useState<ReportGranularity>('DAILY');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [orderStatus, setOrderStatus] = useState<OrderStatus | ''>('');
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const effectiveScopePath =
    isTenantAdmin && scopeMode === 'ALL_BRANCHES' && selectedRestaurantId
      ? `/restaurants/${selectedRestaurantId}`
      : selectedBranchId
        ? `/branches/${selectedBranchId}`
        : null;

  const filterParams = {
    ...(isTenantAdmin && scopeMode === 'CURRENT_BRANCH' && selectedBranchId
      ? { branchId: selectedBranchId }
      : {}),
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    granularity,
    ...(paymentMethod ? { paymentMethod } : {}),
    ...(orderStatus ? { orderStatus } : {}),
  };

  const dashboardQuery = useQuery({
    queryKey: [
      'reports',
      'dashboard',
      effectiveScopePath,
      filterParams,
    ],
    queryFn: () => adminApi.getDashboardReport(effectiveScopePath!, filterParams),
    enabled: Boolean(effectiveScopePath),
  });

  const dailySummariesQuery = useQuery({
    queryKey: ['reports', 'daily-summaries', effectiveScopePath],
    queryFn: () => adminApi.listDailySalesSummaries(effectiveScopePath!),
    enabled: Boolean(effectiveScopePath),
  });

  const runDailyMutation = useMutation({
    mutationFn: () => {
      if (!selectedBranchId) throw new Error('Select a branch first');
      return adminApi.runBranchDailySummary(selectedBranchId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['reports', 'daily-summaries'],
      });
    },
  });

  const handleDownloadExcel = async () => {
    if (!effectiveScopePath) return;
    setDownloadError(null);
    setDownloading(true);
    try {
      await adminApi.downloadExcelReport(effectiveScopePath, filterParams);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Failed to download Excel file',
      );
    } finally {
      setDownloading(false);
    }
  };

  if (!effectiveScopePath) {
    return (
      <p className="text-sm text-slate-500">
        Select a restaurant and branch to view analytics and download Excel
        reports.
      </p>
    );
  }

  const data = dashboardQuery.data;
  const currency = data?.currency ?? 'INR';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Owner Dashboard &amp; Analytics
          </h1>
          <p className="text-sm text-slate-500">
            Live branch performance, GST &amp; payment breakdowns, inventory
            health, and multi-sheet Excel exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedBranchId ? (
            <Button
              variant="outline"
              size="sm"
              disabled={runDailyMutation.isPending}
              onClick={() => runDailyMutation.mutate()}
            >
              <CalendarClock className="mr-1.5 h-4 w-4" />
              {runDailyMutation.isPending
                ? 'Generating...'
                : 'Generate 11 PM Closing Summary'}
            </Button>
          ) : null}

          <Button
            size="sm"
            disabled={downloading}
            onClick={() => void handleDownloadExcel()}
          >
            <FileSpreadsheet className="mr-1.5 h-4 w-4" />
            {downloading ? 'Preparing .xlsx...' : 'Download Excel Report (.xlsx)'}
          </Button>
        </div>
      </div>

      {downloadError ? (
        <p className="text-xs text-rose-600">{downloadError}</p>
      ) : null}

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
          {isTenantAdmin ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Branch Scope
              </label>
              <select
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700"
                value={scopeMode}
                onChange={(e) =>
                  setScopeMode(
                    e.target.value as 'ALL_BRANCHES' | 'CURRENT_BRANCH',
                  )
                }
              >
                <option value="ALL_BRANCHES">
                  All Branches ({branches.length})
                </option>
                <option value="CURRENT_BRANCH">Selected Branch Only</option>
              </select>
            </div>
          ) : null}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              From Date
            </label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              To Date
            </label>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Granularity
            </label>
            <select
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700"
              value={granularity}
              onChange={(e) =>
                setGranularity(e.target.value as ReportGranularity)
              }
            >
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Payment Method
            </label>
            <select
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700"
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(e.target.value as PaymentMethod | '')
              }
            >
              <option value="">All Methods</option>
              <option value="CASH">Cash</option>
              <option value="UPI_QR">UPI QR</option>
              <option value="UPI_INTENT">UPI Intent</option>
              <option value="CARD">Card</option>
              <option value="GATEWAY_LINK">Gateway</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Order Status
            </label>
            <select
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700"
              value={orderStatus}
              onChange={(e) =>
                setOrderStatus(e.target.value as OrderStatus | '')
              }
            >
              <option value="">All Statuses</option>
              <option value="PLACED">Placed</option>
              <option value="ACCEPTED">Accepted</option>
              <option value="PREPARING">Preparing</option>
              <option value="READY">Ready</option>
              <option value="SERVED">Served</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {dashboardQuery.isLoading || !data ? (
        <p className="text-sm text-slate-500">Loading analytics...</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">
                  Today&apos;s Sales ({data.todayDate})
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {formatMoney(data.today.salesAmount, currency)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Collected: {formatMoney(data.today.netCollectedAmount, currency)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Orders Today</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {data.today.totalOrders}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {data.today.pendingOrders} pending · {data.today.completedOrders}{' '}
                  completed
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Period Net Collected</p>
                <p className="mt-1 text-2xl font-bold text-emerald-700">
                  {formatMoney(data.summary.netCollected, currency)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  GST Tax: {formatMoney(data.summary.taxTotal, currency)} · Refunds:{' '}
                  {formatMoney(data.summary.refundTotal, currency)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">
                  Active Tables &amp; Inventory
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {data.today.activeTables} / {data.today.totalTables}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Low-stock alerts:{' '}
                  <span
                    className={
                      data.inventoryOverview.lowStockCount > 0
                        ? 'font-semibold text-rose-600'
                        : 'text-emerald-700'
                    }
                  >
                    {data.inventoryOverview.lowStockCount}
                  </span>
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-orange-600" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Branch Performance
                  </h2>
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3 font-medium">Branch</th>
                        <th className="py-2 pr-3 font-medium">Orders</th>
                        <th className="py-2 pr-3 font-medium">Gross Sales</th>
                        <th className="py-2 pr-3 font-medium">GST Tax</th>
                        <th className="py-2 font-medium">Net Collected</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.branchPerformance.map((br) => (
                        <tr key={br.branchId} className="text-slate-700">
                          <td className="py-2 pr-3 font-medium text-slate-900">
                            {br.branchName} ({br.branchCode})
                          </td>
                          <td className="py-2 pr-3">{br.ordersCount}</td>
                          <td className="py-2 pr-3 font-mono">
                            {formatMoney(br.grossSales, currency)}
                          </td>
                          <td className="py-2 pr-3 font-mono">
                            {formatMoney(br.taxTotal, currency)}
                          </td>
                          <td className="py-2 font-mono font-semibold text-emerald-700">
                            {formatMoney(br.netCollected, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CreditCard className="h-5 w-5 text-orange-600" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Payment Method Breakdown
                  </h2>
                </div>
              </CardHeader>
              <CardContent>
                {data.paymentBreakdown.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No captured payments in the selected date range.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.paymentBreakdown.map((pm) => (
                      <div
                        key={pm.method}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-slate-900">
                            {pm.method}
                          </span>
                          <span className="ml-2 text-slate-500">
                            ({pm.count} txns)
                          </span>
                        </div>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatMoney(pm.capturedAmount, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-orange-600" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Best-Selling Dishes
                  </h2>
                </div>
              </CardHeader>
              <CardContent>
                {data.bestSellingItems.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No dish sales recorded for the selected filters.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-3 font-medium">Dish</th>
                          <th className="py-2 pr-3 font-medium">Category</th>
                          <th className="py-2 pr-3 font-medium">Qty Sold</th>
                          <th className="py-2 font-medium">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.bestSellingItems.map((item) => (
                          <tr key={item.menuItemId} className="text-slate-700">
                            <td className="py-2 pr-3 font-medium text-slate-900">
                              {item.itemName}
                            </td>
                            <td className="py-2 pr-3 text-slate-500">
                              {item.categoryName}
                            </td>
                            <td className="py-2 pr-3">{item.quantitySold}</td>
                            <td className="py-2 font-mono font-medium">
                              {formatMoney(item.revenue, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-orange-600" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Revenue Trend ({granularity})
                  </h2>
                </div>
              </CardHeader>
              <CardContent>
                {data.revenueTrend.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No order activity in the selected window.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-3 font-medium">Period</th>
                          <th className="py-2 pr-3 font-medium">Orders</th>
                          <th className="py-2 pr-3 font-medium">Gross Sales</th>
                          <th className="py-2 font-medium">Net Collected</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.revenueTrend.map((row) => (
                          <tr key={row.period} className="text-slate-700">
                            <td className="py-2 pr-3 font-mono text-slate-900">
                              {row.period}
                            </td>
                            <td className="py-2 pr-3">{row.ordersCount}</td>
                            <td className="py-2 pr-3 font-mono">
                              {formatMoney(row.grossSales, currency)}
                            </td>
                            <td className="py-2 font-mono font-semibold text-emerald-700">
                              {formatMoney(row.netCollected, currency)}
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

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-orange-600" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Customer &amp; Staff Overview
                  </h2>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 p-2.5">
                    <p className="text-slate-500">Total Customers</p>
                    <p className="text-lg font-bold text-slate-900">
                      {data.customerStats.totalRestaurantCustomers}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2.5">
                    <p className="text-slate-500">Active in Period</p>
                    <p className="text-lg font-bold text-slate-900">
                      {data.customerStats.activeCustomersInPeriod}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2.5">
                    <p className="text-slate-500">Repeat Diners</p>
                    <p className="text-lg font-bold text-slate-900">
                      {data.customerStats.repeatCustomersInPeriod}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2.5">
                    <p className="text-slate-500">Marketing Opt-Ins</p>
                    <p className="text-lg font-bold text-slate-900">
                      {data.customerStats.marketingOptedInCount}
                    </p>
                  </div>
                </div>

                {data.staffPerformance.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-1.5 pr-3 font-medium">Staff</th>
                          <th className="py-1.5 pr-3 font-medium">Orders</th>
                          <th className="py-1.5 pr-3 font-medium">Sales</th>
                          <th className="py-1.5 font-medium">Calls Resolved</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.staffPerformance.map((st) => (
                          <tr key={st.userId}>
                            <td className="py-1.5 pr-3 font-medium text-slate-900">
                              {st.name}
                            </td>
                            <td className="py-1.5 pr-3">{st.ordersHandled}</td>
                            <td className="py-1.5 pr-3 font-mono">
                              {formatMoney(st.salesHandled, currency)}
                            </td>
                            <td className="py-1.5">{st.waiterCallsResolved}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-5 w-5 text-orange-600" />
                  <h2 className="text-base font-semibold text-slate-900">
                    11 PM Daily Closing Summaries
                  </h2>
                </div>
              </CardHeader>
              <CardContent>
                {(dailySummariesQuery.data?.length ?? 0) === 0 ? (
                  <p className="text-sm text-slate-500">
                    No persisted daily summaries yet. Summaries generate
                    automatically at 11 PM in each branch&apos;s local timezone.
                  </p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {dailySummariesQuery.data?.slice(0, 8).map((sum) => (
                      <div
                        key={sum.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">
                            {sum.branch?.name ?? 'Branch'} · {sum.summaryDate}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {sum.totalOrders} orders · TZ {sum.timezone}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-slate-900">
                            {formatMoney(sum.netCollected, currency)}
                          </span>
                          <Badge
                            variant={sum.summarySentAt ? 'success' : 'default'}
                          >
                            {sum.summarySentAt ? 'Notified' : 'Stored'}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
