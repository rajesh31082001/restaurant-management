import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Banknote,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  QrCode,
  Receipt,
  RotateCcw,
  Truck,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  TableCloseModal,
  type CloseableSessionInfo,
} from '@/features/tables/TableCloseModal';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { hasPermission } from '@/lib/permissions';
import { formatMoney, formatTimeAgo } from '@/lib/utils';
import { adminApi } from '@/services/admin-api';
import type {
  InvoicePaymentRecord,
  PaymentMethod,
  PaymentProviderType,
} from '@/types/admin';

export function CashierDeskPage() {
  const queryClient = useQueryClient();
  const { selectedBranchId, permissions } = useAdminBranch();
  const canManageBilling = hasPermission(permissions, 'billing:manage');

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null,
  );
  const [selectedDeliveryOrderId, setSelectedDeliveryOrderId] = useState<
    string | null
  >(null);
  const [closeTarget, setCloseTarget] = useState<CloseableSessionInfo | null>(
    null,
  );
  const [closeError, setCloseError] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const [payAmountInput, setPayAmountInput] = useState('');
  const [tipInput, setTipInput] = useState('');
  const [utrInputs, setUtrInputs] = useState<Record<string, string>>({});
  const [refundTarget, setRefundTarget] = useState<InvoicePaymentRecord | null>(
    null,
  );
  const [refundReason, setRefundReason] = useState('');

  const sessionsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'sessions', 'active'],
    queryFn: () => adminApi.listBranchSessions(selectedBranchId!, true),
    enabled: Boolean(selectedBranchId),
  });

  const deliveryOrdersQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'orders', 'delivery-billing'],
    queryFn: () =>
      adminApi.listOrders(selectedBranchId!, {
        orderType: 'DELIVERY',
        limit: 30,
      }),
    enabled: Boolean(selectedBranchId),
  });

  const selectedDeliveryOrder =
    (deliveryOrdersQuery.data?.items ?? []).find(
      (o) => o.id === selectedDeliveryOrderId,
    ) ?? null;

  const selectedDeliveryInvoiceQuery = useQuery({
    queryKey: [
      'branch',
      selectedBranchId,
      'invoice',
      selectedDeliveryOrder?.invoiceId,
    ],
    queryFn: () =>
      adminApi.getInvoice(selectedBranchId!, selectedDeliveryOrder!.invoiceId!),
    enabled: Boolean(selectedBranchId && selectedDeliveryOrder?.invoiceId),
  });

  const detailQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'session-detail', selectedSessionId],
    queryFn: () =>
      adminApi.getBranchSession(selectedBranchId!, selectedSessionId!),
    enabled: Boolean(selectedBranchId && selectedSessionId),
  });

  const invoicesQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'invoices', selectedSessionId],
    queryFn: () =>
      adminApi.listInvoices(selectedBranchId!, {
        tableSessionId: selectedSessionId!,
      }),
    enabled: Boolean(selectedBranchId && selectedSessionId),
  });

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ['branch', selectedBranchId] });

  const completeOrderMutation = useMutation({
    mutationFn: (orderId: string) =>
      adminApi.transitionOrderStatus(selectedBranchId!, orderId, 'COMPLETED'),
    onSuccess: refresh,
  });

  const requestBillMutation = useMutation({
    mutationFn: (sessionId: string) =>
      adminApi.requestBill(selectedBranchId!, sessionId),
    onSuccess: refresh,
  });

  const issueInvoiceMutation = useMutation({
    mutationFn: (sessionId: string) =>
      adminApi.createInvoiceFromSession(selectedBranchId!, sessionId),
    onSuccess: () => {
      setPaymentError(null);
      void refresh();
    },
    onError: (err) => {
      setPaymentError(
        err instanceof Error ? err.message : 'Unable to generate GST invoice',
      );
    },
  });

  const issueDeliveryInvoiceMutation = useMutation({
    mutationFn: (orderId: string) =>
      adminApi.createInvoiceFromOrder(selectedBranchId!, orderId),
    onSuccess: () => {
      setPaymentError(null);
      void refresh();
    },
    onError: (err) => {
      setPaymentError(
        err instanceof Error ? err.message : 'Unable to generate GST invoice',
      );
    },
  });

  const createPaymentMutation = useMutation({
    mutationFn: (payload: {
      invoiceId: string;
      method: PaymentMethod;
      provider?: PaymentProviderType;
      amount?: number;
      tipAmount?: number;
    }) =>
      adminApi.createPayment(selectedBranchId!, payload.invoiceId, {
        idempotencyKey: `cashier_${payload.invoiceId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        method: payload.method,
        provider: payload.provider,
        amount: payload.amount,
        tipAmount: payload.tipAmount,
        confirmImmediately: payload.method === 'CASH',
      }),
    onSuccess: () => {
      setPayAmountInput('');
      setTipInput('');
      setPaymentError(null);
      void refresh();
    },
    onError: (err) => {
      setPaymentError(
        err instanceof Error ? err.message : 'Payment initiation failed',
      );
    },
  });

  const confirmManualMutation = useMutation({
    mutationFn: ({ paymentId, utr }: { paymentId: string; utr: string }) =>
      adminApi.confirmManualPayment(selectedBranchId!, paymentId, utr),
    onSuccess: () => {
      setPaymentError(null);
      void refresh();
    },
    onError: (err) => {
      setPaymentError(
        err instanceof Error ? err.message : 'Failed to confirm UPI/manual payment',
      );
    },
  });

  const refundMutation = useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string }) =>
      adminApi.createRefund(selectedBranchId!, paymentId, {
        idempotencyKey: `refund_${paymentId}_${Date.now()}`,
        reason,
      }),
    onSuccess: () => {
      setRefundTarget(null);
      setRefundReason('');
      void refresh();
    },
  });

  const closeSessionMutation = useMutation({
    mutationFn: (payload: {
      sessionId: string;
      notes?: string;
      force?: boolean;
      forceReason?: string;
    }) =>
      adminApi.closeSession(selectedBranchId!, payload.sessionId, {
        notes: payload.notes,
        force: payload.force,
        forceReason: payload.forceReason,
      }),
    onSuccess: () => {
      setCloseTarget(null);
      setCloseError(null);
      setSelectedSessionId(null);
      void refresh();
    },
    onError: (err) => {
      setCloseError(
        err instanceof Error ? err.message : 'Unable to close table session',
      );
    },
  });

  if (!selectedBranchId) return null;

  const sessions = [...(sessionsQuery.data ?? [])].sort((a, b) =>
    a.status === b.status ? 0 : a.status === 'BILL_REQUESTED' ? -1 : 1,
  );
  const deliveryOrders = (deliveryOrdersQuery.data?.items ?? []).filter(
    (o) => o.status !== 'CANCELLED' && o.status !== 'REJECTED',
  );
  const detail = detailQuery.data;
  const sessionInvoices = invoicesQuery.data?.items ?? [];
  const sessionActiveInvoice =
    sessionInvoices.find((inv) => inv.status !== 'VOID') ?? null;
  const activeInvoice = selectedSessionId
    ? sessionActiveInvoice
    : (selectedDeliveryInvoiceQuery.data ?? null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Cashier, GST Billing & Settlement
        </h1>
        <p className="text-sm text-slate-500">
          Generate CGST/SGST/IGST invoices, collect Cash, free NPCI UPI QR (
          <code>upi://pay</code>) or gateway payments, issue refunds, and close
          settled tables.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-4">
          {sessions.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-sm text-slate-500">
                No open table checks right now.
              </CardContent>
            </Card>
          ) : (
            sessions.map((session) => (
              <Card
                key={session.id}
                className={`cursor-pointer transition-colors ${
                  selectedSessionId === session.id
                    ? 'border-orange-500 ring-1 ring-orange-500'
                    : 'hover:border-slate-300'
                }`}
                onClick={() => {
                  setPaymentError(null);
                  setSelectedDeliveryOrderId(null);
                  setSelectedSessionId(session.id);
                }}
              >
                <CardContent className="flex items-center justify-between gap-3 p-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">
                        Table {session.table.tableNumber}
                      </span>
                      <Badge
                        variant={
                          session.status === 'BILL_REQUESTED'
                            ? 'warning'
                            : 'info'
                        }
                      >
                        {session.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {session.ordersCount} order(s) ·{' '}
                      {session.unresolvedOrdersCount} unresolved ·{' '}
                      {formatTimeAgo(session.openedAt)}
                    </p>
                  </div>
                  <span className="text-base font-bold text-slate-900">
                    {formatMoney(session.billTotal, session.currency)}
                  </span>
                </CardContent>
              </Card>
            ))
          )}

          {deliveryOrders.length > 0 && (
            <div className="space-y-2 pt-3">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                <Truck className="h-3.5 w-3.5 text-sky-600" />
                Delivery Orders ({deliveryOrders.length})
              </p>
              {deliveryOrders.map((dOrder) => (
                <Card
                  key={dOrder.id}
                  className={`cursor-pointer transition-colors ${
                    selectedDeliveryOrderId === dOrder.id
                      ? 'border-sky-500 ring-1 ring-sky-500'
                      : 'hover:border-slate-300'
                  }`}
                  onClick={() => {
                    setPaymentError(null);
                    setSelectedSessionId(null);
                    setSelectedDeliveryOrderId(dOrder.id);
                  }}
                >
                  <CardContent className="flex items-center justify-between gap-3 p-3.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {dOrder.orderNumber}
                        </span>
                        <Badge
                          variant={
                            dOrder.status === 'COMPLETED' ? 'success' : 'info'
                          }
                        >
                          {dOrder.status}
                        </Badge>
                      </div>
                      {dOrder.deliveryAddress && (
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {dOrder.deliveryAddress}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-sm font-bold text-slate-900">
                      {formatMoney(dOrder.totalAmount, dOrder.currency)}
                    </span>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4 lg:col-span-8">
          {!selectedSessionId && !selectedDeliveryOrder ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-slate-500">
                Select an open dining session or delivery order on the left to
                inspect orders, issue a GST invoice, and process payments.
              </CardContent>
            </Card>
          ) : selectedDeliveryOrder ? (
            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900">
                      Delivery Order {selectedDeliveryOrder.orderNumber}
                    </h2>
                    <Badge variant="info">{selectedDeliveryOrder.status}</Badge>
                  </div>
                  {selectedDeliveryOrder.deliveryAddress && (
                    <p className="mt-1 text-xs text-sky-800">
                      Deliver to: {selectedDeliveryOrder.deliveryAddress}
                    </p>
                  )}
                  {selectedDeliveryOrder.customerWhatsapp && (
                    <p className="text-xs text-slate-500">
                      WhatsApp: {selectedDeliveryOrder.customerWhatsapp}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canManageBilling && !activeInvoice && (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={issueDeliveryInvoiceMutation.isPending}
                      onClick={() =>
                        issueDeliveryInvoiceMutation.mutate(
                          selectedDeliveryOrder.id,
                        )
                      }
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Generate GST Invoice
                    </Button>
                  )}
                  <span className="text-xl font-extrabold text-slate-900">
                    {formatMoney(
                      selectedDeliveryOrder.totalAmount,
                      selectedDeliveryOrder.currency,
                    )}
                  </span>
                </div>
              </CardHeader>

              <CardContent className="space-y-2 text-xs text-slate-700">
                {selectedDeliveryOrder.items.map((item) => (
                  <div key={item.id} className="flex justify-between">
                    <span>
                      {item.quantity}× {item.itemName}
                      {item.variantName ? ` (${item.variantName})` : ''}
                    </span>
                    <span>
                      {formatMoney(
                        item.totalPrice,
                        selectedDeliveryOrder.currency,
                      )}
                    </span>
                  </div>
                ))}

                {canManageBilling &&
                  selectedDeliveryOrder.status === 'SERVED' && (
                    <div className="flex justify-end pt-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={completeOrderMutation.isPending}
                        onClick={() =>
                          completeOrderMutation.mutate(selectedDeliveryOrder.id)
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Delivered / Completed
                      </Button>
                    </div>
                  )}
              </CardContent>
            </Card>
          ) : detailQuery.isLoading || !detail ? (
            <Card>
              <CardContent className="p-6 text-sm text-slate-500">
                Loading check breakdown...
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      Table {detail.table.tableNumber} Check Summary
                    </h2>
                    <p className="text-xs text-slate-500">
                      Waiter: {detail.assignedWaiter?.name ?? 'Unassigned'} ·
                      Status {detail.status}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canManageBilling && detail.orders.length > 0 && (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={issueInvoiceMutation.isPending}
                        onClick={() => issueInvoiceMutation.mutate(detail.id)}
                      >
                        <FileText className="h-3.5 w-3.5" />
                        {activeInvoice
                          ? 'Check / Issue Unbilled GST Invoice'
                          : 'Generate GST Invoice'}
                      </Button>
                    )}
                    <span className="text-xl font-extrabold text-slate-900">
                      {formatMoney(
                        detail.summary.billTotal,
                        detail.summary.currency,
                      )}
                    </span>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  {detail.orders.map((order) => (
                    <div
                      key={order.id}
                      className="rounded-xl border border-slate-200 p-3 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold">
                            {order.orderNumber}
                          </span>
                          <Badge
                            variant={
                              order.status === 'COMPLETED'
                                ? 'success'
                                : order.status === 'SERVED'
                                  ? 'warning'
                                  : 'default'
                            }
                          >
                            {order.status}
                          </Badge>
                        </div>
                        <span className="font-bold">
                          {formatMoney(order.totalAmount, order.currency)}
                        </span>
                      </div>

                      <ul className="mt-2 space-y-1 text-xs text-slate-600">
                        {order.items.map((item) => (
                          <li key={item.id} className="flex justify-between">
                            <span>
                              {item.quantity}× {item.itemName}
                              {item.variantName ? ` (${item.variantName})` : ''}
                            </span>
                            <span>
                              {formatMoney(item.totalPrice, order.currency)}
                            </span>
                          </li>
                        ))}
                      </ul>

                      {canManageBilling && order.status === 'SERVED' && (
                        <div className="mt-2.5 flex justify-end">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={completeOrderMutation.isPending}
                            onClick={() =>
                              completeOrderMutation.mutate(order.id)
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Served Order Completed
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>

              {canManageBilling && (
                <div className="flex flex-wrap justify-end gap-2">
                  {detail.status === 'OPEN' && (
                    <Button
                      variant="outline"
                      disabled={requestBillMutation.isPending}
                      onClick={() => requestBillMutation.mutate(detail.id)}
                    >
                      <Receipt className="h-4 w-4" />
                      Mark Bill Requested
                    </Button>
                  )}

                  <Button
                    variant={
                      detail.summary.canCloseNormally ? 'primary' : 'outline'
                    }
                    onClick={() => {
                      setCloseError(null);
                      setCloseTarget({
                        id: detail.id,
                        tableNumber: detail.table.tableNumber,
                        unresolvedOrdersCount:
                          detail.summary.unresolvedOrdersCount,
                        billTotal: detail.summary.billTotal,
                        currency: detail.summary.currency,
                      });
                    }}
                  >
                    {!detail.summary.canCloseNormally && (
                      <Lock className="h-4 w-4" />
                    )}
                    Close Table Session
                  </Button>
                </div>
              )}
            </>
          )}

          {activeInvoice && (
            <Card>
                  <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">
                          {activeInvoice.invoiceNumber}
                        </h3>
                        <Badge
                          variant={
                            activeInvoice.status === 'PAID'
                              ? 'success'
                              : activeInvoice.status === 'PARTIALLY_PAID'
                                ? 'warning'
                                : 'info'
                          }
                        >
                          {activeInvoice.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500">
                        {activeInvoice.sellerLegalName}
                        {activeInvoice.sellerGstin
                          ? ` · GSTIN ${activeInvoice.sellerGstin}`
                          : ''}
                        {activeInvoice.taxRateNameSnapshot
                          ? ` · ${activeInvoice.taxRateNameSnapshot}`
                          : ''}
                      </p>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void adminApi.downloadInvoicePdf(
                          selectedBranchId,
                          activeInvoice.id,
                          activeInvoice.invoiceNumber,
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download PDF
                    </Button>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-2">
                      <div className="space-y-1">
                        <p className="flex justify-between">
                          <span className="text-slate-500">Taxable Value:</span>
                          <span className="font-semibold">
                            {formatMoney(
                              activeInvoice.taxableAmount,
                              activeInvoice.currency,
                            )}
                          </span>
                        </p>
                        {activeInvoice.gstType === 'CGST_SGST' ? (
                          <>
                            <p className="flex justify-between">
                              <span className="text-slate-500">CGST:</span>
                              <span>
                                {formatMoney(
                                  activeInvoice.cgstAmount,
                                  activeInvoice.currency,
                                )}
                              </span>
                            </p>
                            <p className="flex justify-between">
                              <span className="text-slate-500">SGST:</span>
                              <span>
                                {formatMoney(
                                  activeInvoice.sgstAmount,
                                  activeInvoice.currency,
                                )}
                              </span>
                            </p>
                          </>
                        ) : (
                          <p className="flex justify-between">
                            <span className="text-slate-500">IGST:</span>
                            <span>
                              {formatMoney(
                                activeInvoice.igstAmount,
                                activeInvoice.currency,
                              )}
                            </span>
                          </p>
                        )}
                      </div>

                      <div className="space-y-1">
                        <p className="flex justify-between">
                          <span className="text-slate-500">Grand Total:</span>
                          <span className="font-bold text-slate-900">
                            {formatMoney(
                              activeInvoice.totalAmount,
                              activeInvoice.currency,
                            )}
                          </span>
                        </p>
                        <p className="flex justify-between">
                          <span className="text-slate-500">Paid:</span>
                          <span className="font-semibold text-emerald-700">
                            {formatMoney(
                              activeInvoice.paidAmount,
                              activeInvoice.currency,
                            )}
                          </span>
                        </p>
                        <p className="flex justify-between text-sm font-bold">
                          <span className="text-slate-700">Balance Due:</span>
                          <span className="text-orange-700">
                            {formatMoney(
                              activeInvoice.balanceDue,
                              activeInvoice.currency,
                            )}
                          </span>
                        </p>
                      </div>
                    </div>

                    {paymentError && (
                      <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                        {paymentError}
                      </p>
                    )}

                    {canManageBilling &&
                      Number.parseFloat(activeInvoice.balanceDue) > 0 && (
                        <div className="space-y-3 rounded-xl border border-slate-200 p-3">
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                            Collect Payment (Full or Split)
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <Input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={payAmountInput}
                              onChange={(e) => setPayAmountInput(e.target.value)}
                              placeholder={`Amount (default ${activeInvoice.balanceDue})`}
                            />
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              value={tipInput}
                              onChange={(e) => setTipInput(e.target.value)}
                              placeholder="Optional Tip (0.00)"
                            />
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="success"
                              disabled={createPaymentMutation.isPending}
                              onClick={() =>
                                createPaymentMutation.mutate({
                                  invoiceId: activeInvoice.id,
                                  method: 'CASH',
                                  amount: payAmountInput
                                    ? Number.parseFloat(payAmountInput)
                                    : undefined,
                                  tipAmount: tipInput
                                    ? Number.parseFloat(tipInput)
                                    : undefined,
                                })
                              }
                            >
                              <Banknote className="h-3.5 w-3.5" />
                              Settle Cash
                            </Button>

                            <Button
                              size="sm"
                              variant="primary"
                              disabled={createPaymentMutation.isPending}
                              onClick={() =>
                                createPaymentMutation.mutate({
                                  invoiceId: activeInvoice.id,
                                  method: 'UPI_QR',
                                  provider: 'UPI_DEEP_LINK',
                                  amount: payAmountInput
                                    ? Number.parseFloat(payAmountInput)
                                    : undefined,
                                  tipAmount: tipInput
                                    ? Number.parseFloat(tipInput)
                                    : undefined,
                                })
                              }
                            >
                              <QrCode className="h-3.5 w-3.5" />
                              Generate Free UPI QR
                            </Button>

                            <Button
                              size="sm"
                              variant="outline"
                              disabled={createPaymentMutation.isPending}
                              onClick={() =>
                                createPaymentMutation.mutate({
                                  invoiceId: activeInvoice.id,
                                  method: 'GATEWAY_LINK',
                                  amount: payAmountInput
                                    ? Number.parseFloat(payAmountInput)
                                    : undefined,
                                  tipAmount: tipInput
                                    ? Number.parseFloat(tipInput)
                                    : undefined,
                                })
                              }
                            >
                              Initiate Gateway Order
                            </Button>
                          </div>
                        </div>
                      )}

                    {activeInvoice.payments.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                          Payments ({activeInvoice.payments.length})
                        </p>
                        {activeInvoice.payments.map((payment) => (
                          <div
                            key={payment.id}
                            className="space-y-2 rounded-lg border border-slate-200 p-3 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-900">
                                  {payment.method}
                                </span>
                                <Badge>{payment.provider}</Badge>
                                <Badge
                                  variant={
                                    payment.status === 'CAPTURED'
                                      ? 'success'
                                      : payment.status === 'FAILED'
                                        ? 'danger'
                                        : 'warning'
                                  }
                                >
                                  {payment.status}
                                </Badge>
                              </div>
                              <span className="font-bold text-slate-900">
                                {formatMoney(payment.amount, payment.currency)}
                              </span>
                            </div>

                            {payment.upiQrDataUrl &&
                              payment.status === 'PENDING' && (
                                <div className="flex flex-wrap items-center gap-4 rounded-lg bg-slate-50 p-2.5">
                                  <img
                                    src={payment.upiQrDataUrl}
                                    alt="NPCI UPI Payment QR"
                                    className="h-28 w-28 rounded-lg border border-slate-200 bg-white p-1"
                                  />
                                  <div className="min-w-0 flex-1 space-y-2">
                                    <p className="truncate font-mono text-[11px] text-slate-600">
                                      {payment.upiUri}
                                    </p>
                                    {canManageBilling && (
                                      <div className="flex flex-wrap gap-2">
                                        <Input
                                          className="h-8 max-w-xs text-xs"
                                          value={utrInputs[payment.id] ?? ''}
                                          onChange={(e) =>
                                            setUtrInputs((prev) => ({
                                              ...prev,
                                              [payment.id]: e.target.value,
                                            }))
                                          }
                                          placeholder="Enter verified UPI UTR reference..."
                                        />
                                        <Button
                                          size="sm"
                                          variant="success"
                                          disabled={
                                            confirmManualMutation.isPending ||
                                            (utrInputs[payment.id] ?? '').trim()
                                              .length < 3
                                          }
                                          onClick={() =>
                                            confirmManualMutation.mutate({
                                              paymentId: payment.id,
                                              utr: (
                                                utrInputs[payment.id] ?? ''
                                              ).trim(),
                                            })
                                          }
                                        >
                                          Verify & Confirm UTR
                                        </Button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}

                            {payment.referenceNumber && (
                              <p className="text-slate-500">
                                Ref: <span className="font-mono">{payment.referenceNumber}</span>
                              </p>
                            )}

                            {canManageBilling &&
                              payment.status === 'CAPTURED' && (
                                <div className="flex justify-end">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setRefundTarget(payment)}
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    Refund
                                  </Button>
                                </div>
                              )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
        </div>
      </div>

      <TableCloseModal
        open={Boolean(closeTarget)}
        onClose={() => setCloseTarget(null)}
        session={closeTarget}
        canForceClose={canManageBilling}
        isSubmitting={closeSessionMutation.isPending}
        errorMessage={closeError}
        onConfirmClose={(payload) => {
          if (!closeTarget) return;
          closeSessionMutation.mutate({
            sessionId: closeTarget.id,
            ...payload,
          });
        }}
      />

      <Dialog
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title="Issue Auditable Refund"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Refund captured payment of{' '}
            <strong>
              {refundTarget
                ? formatMoney(refundTarget.amount, refundTarget.currency)
                : ''}
            </strong>
            . Provide an audit reason:
          </p>
          <Input
            value={refundReason}
            onChange={(e) => setRefundReason(e.target.value)}
            placeholder="e.g. Dish quality issue / Overcharge adjustment"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRefundTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={refundReason.trim().length < 3 || refundMutation.isPending}
              onClick={() => {
                if (!refundTarget) return;
                refundMutation.mutate({
                  paymentId: refundTarget.id,
                  reason: refundReason.trim(),
                });
              }}
            >
              Confirm Full Refund
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
