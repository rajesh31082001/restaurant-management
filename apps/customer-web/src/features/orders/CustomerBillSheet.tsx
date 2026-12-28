import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ExternalLink, QrCode, Receipt } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SheetDialog } from '@/components/ui/dialog';
import {
  fetchCustomerInvoice,
  fetchDeliveryOrderInvoice,
  initiateCustomerUpiQrPayment,
  initiateDeliveryUpiQrPayment,
} from '@/services/customer-api';

export interface DeliveryBillTarget {
  deliveryToken: string;
  orderId: string;
  trackingToken: string;
}

interface CustomerBillSheetProps {
  open: boolean;
  onClose: () => void;
  token?: string;
  deliveryTarget?: DeliveryBillTarget | null;
}

export function CustomerBillSheet({
  open,
  onClose,
  token,
  deliveryTarget,
}: CustomerBillSheetProps) {
  const [upiResult, setUpiResult] = useState<{
    upiUri: string;
    qrDataUrl: string;
    amount: string;
  } | null>(null);
  const [payError, setPayError] = useState<string | null>(null);

  const isDeliveryMode = Boolean(deliveryTarget);
  const queryKey = deliveryTarget
    ? [
        'delivery',
        deliveryTarget.deliveryToken,
        deliveryTarget.orderId,
        'invoice',
      ]
    : ['qr', token, 'invoice'];

  const invoiceQuery = useQuery({
    queryKey,
    queryFn: () => {
      if (deliveryTarget) {
        return fetchDeliveryOrderInvoice(
          deliveryTarget.deliveryToken,
          deliveryTarget.orderId,
          deliveryTarget.trackingToken,
        );
      }
      return fetchCustomerInvoice(token!);
    },
    enabled: open && (Boolean(deliveryTarget) || Boolean(token)),
  });

  const upiMutation = useMutation({
    mutationFn: () => {
      if (deliveryTarget) {
        return initiateDeliveryUpiQrPayment(
          deliveryTarget.deliveryToken,
          deliveryTarget.orderId,
          deliveryTarget.trackingToken,
          `dlv_upi_${deliveryTarget.orderId.slice(0, 8)}_${Date.now()}`,
        );
      }
      return initiateCustomerUpiQrPayment(
        token!,
        `cust_upi_${(token ?? '').slice(0, 8)}_${Date.now()}`,
      );
    },
    onSuccess: (res) => {
      setPayError(null);
      if (res.payment.upiUri && res.payment.upiQrDataUrl) {
        setUpiResult({
          upiUri: res.payment.upiUri,
          qrDataUrl: res.payment.upiQrDataUrl,
          amount: res.payment.amount,
        });
      }
      void invoiceQuery.refetch();
    },
    onError: (err) => {
      setPayError(
        err instanceof Error ? err.message : 'Unable to generate UPI payment QR',
      );
    },
  });

  const invoice = invoiceQuery.data?.invoice;
  const activePendingUpi =
    upiResult ??
    (() => {
      const found = invoice?.payments.find(
        (p) => p.status === 'PENDING' && p.upiUri && p.upiQrDataUrl,
      );
      if (!found || !found.upiUri || !found.upiQrDataUrl) return null;
      return {
        upiUri: found.upiUri,
        qrDataUrl: found.upiQrDataUrl,
        amount: found.amount,
      };
    })();

  const title = isDeliveryMode
    ? 'Delivery GST Bill & Payment'
    : 'GST Bill & Payment';

  return (
    <SheetDialog open={open} onClose={onClose} title={title}>
      {invoiceQuery.isLoading ? (
        <p className="py-6 text-center text-sm text-stone-500">
          Preparing GST invoice...
        </p>
      ) : invoiceQuery.isError || !invoice ? (
        <p className="py-4 text-sm text-rose-600">
          Place an order first before requesting your GST invoice.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-stone-900">
                <Receipt className="h-4 w-4 text-orange-600" />
                {invoice.invoiceNumber}
              </span>
              <Badge
                variant={
                  invoice.status === 'PAID'
                    ? 'success'
                    : invoice.status === 'PARTIALLY_PAID'
                      ? 'warning'
                      : 'info'
                }
              >
                {invoice.status}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-stone-500">
              {invoice.sellerLegalName}
              {invoice.sellerGstin ? ` • GSTIN ${invoice.sellerGstin}` : ''}
            </p>

            <div className="mt-3 space-y-1 border-t border-stone-200 pt-2 text-xs text-stone-700">
              <div className="flex justify-between">
                <span>Taxable Amount</span>
                <span>
                  {invoice.currency} {invoice.taxableAmount}
                </span>
              </div>
              {invoice.gstType === 'CGST_SGST' ? (
                <>
                  <div className="flex justify-between">
                    <span>CGST</span>
                    <span>
                      {invoice.currency} {invoice.cgstAmount}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>SGST</span>
                    <span>
                      {invoice.currency} {invoice.sgstAmount}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between">
                  <span>IGST</span>
                  <span>
                    {invoice.currency} {invoice.igstAmount}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-1 text-sm font-bold text-stone-900">
                <span>Total Due</span>
                <span>
                  {invoice.currency} {invoice.balanceDue}
                </span>
              </div>
            </div>
          </div>

          {payError && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {payError}
            </p>
          )}

          {Number.parseFloat(invoice.balanceDue) > 0 && !activePendingUpi && (
            <Button
              size="lg"
              className="w-full"
              disabled={upiMutation.isPending}
              onClick={() => upiMutation.mutate()}
            >
              <QrCode className="h-4 w-4" />
              {upiMutation.isPending
                ? 'Generating UPI QR...'
                : `Pay ${invoice.currency} ${invoice.balanceDue} via UPI QR`}
            </Button>
          )}

          {activePendingUpi && Number.parseFloat(invoice.balanceDue) > 0 && (
            <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                Scan or Tap to Pay ({invoice.currency} {activePendingUpi.amount})
              </p>
              <img
                src={activePendingUpi.qrDataUrl}
                alt="UPI Payment QR"
                className="mx-auto h-44 w-44 rounded-xl border border-stone-200 p-1.5"
              />
              <a
                href={activePendingUpi.upiUri}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
              >
                <ExternalLink className="h-4 w-4" />
                Open UPI App
              </a>
              <p className="text-[11px] text-stone-500">
                After completing UPI payment, our cashier verifies and marks
                your invoice paid.
              </p>
            </div>
          )}
        </div>
      )}
    </SheetDialog>
  );
}
