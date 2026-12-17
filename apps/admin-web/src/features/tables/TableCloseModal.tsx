import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatMoney } from '@/lib/utils';

export interface CloseableSessionInfo {
  id: string;
  tableNumber: string;
  unresolvedOrdersCount: number;
  billTotal: string;
  currency: string;
}

interface TableCloseModalProps {
  open: boolean;
  onClose: () => void;
  session: CloseableSessionInfo | null;
  canForceClose: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  onConfirmClose: (payload: {
    notes?: string;
    force?: boolean;
    forceReason?: string;
  }) => void;
}

export function TableCloseModal({
  open,
  onClose,
  session,
  canForceClose,
  isSubmitting,
  errorMessage,
  onConfirmClose,
}: TableCloseModalProps) {
  const [notes, setNotes] = useState('');
  const [force, setForce] = useState(false);
  const [forceReason, setForceReason] = useState('');

  if (!session) return null;

  const hasUnresolved = session.unresolvedOrdersCount > 0;
  const blockedWithoutForce = hasUnresolved && !force;
  const blockedNoForcePerm = hasUnresolved && !canForceClose;
  const disableSubmit =
    isSubmitting ||
    blockedWithoutForce ||
    blockedNoForcePerm ||
    (force && forceReason.trim().length < 3);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Close Table ${session.tableNumber}`}
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-600">Session Bill Total</span>
            <span className="font-bold text-slate-900">
              {formatMoney(session.billTotal, session.currency)}
            </span>
          </div>
          <div className="mt-1 flex justify-between">
            <span className="text-slate-600">Unsettled / Open Orders</span>
            <span
              className={`font-semibold ${
                hasUnresolved ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              {session.unresolvedOrdersCount}
            </span>
          </div>
        </div>

        {hasUnresolved ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">
                  Unresolved order obligations detected
                </p>
                <p className="mt-0.5 text-xs text-amber-800">
                  Tables cannot normally be closed while active or uncompleted
                  orders remain. Settle/complete or cancel those orders first.
                </p>
              </div>
            </div>

            {canForceClose ? (
              <label className="mt-3 flex cursor-pointer items-center gap-2 border-t border-amber-200 pt-2 text-xs font-semibold text-amber-950">
                <input
                  type="checkbox"
                  checked={force}
                  onChange={(e) => setForce(e.target.checked)}
                />
                Override & force-close with billing authorization
              </label>
            ) : (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-rose-700">
                <Lock className="h-3.5 w-3.5" />
                Billing authorization (`billing:manage`) is required to override.
              </p>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              All orders in this session are settled/terminal. Ready to close and
              mark Table {session.tableNumber} available.
            </span>
          </div>
        )}

        {force && canForceClose && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Mandatory Force-Close Audit Reason
            </label>
            <Input
              value={forceReason}
              onChange={(e) => setForceReason(e.target.value)}
              placeholder="e.g. Comped by manager / Paid at main register"
            />
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Closing Notes (optional)
          </label>
          <Input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Guests departed..."
          />
        </div>

        {errorMessage && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {errorMessage}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={force ? 'destructive' : 'primary'}
            disabled={disableSubmit}
            onClick={() =>
              onConfirmClose({
                notes: notes.trim() || undefined,
                ...(force
                  ? { force: true, forceReason: forceReason.trim() }
                  : {}),
              })
            }
          >
            {isSubmitting
              ? 'Closing...'
              : force
                ? 'Force Close Table'
                : 'Close & Free Table'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
