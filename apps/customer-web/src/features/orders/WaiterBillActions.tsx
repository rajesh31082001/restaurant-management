import { BellRing, Receipt } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { SheetDialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

interface WaiterBillActionsProps {
  sessionStatus: 'OPEN' | 'BILL_REQUESTED' | 'CLOSED' | null;
  hasOrders: boolean;
  onCallWaiter: (reason?: string) => Promise<void>;
  onRequestBill: () => Promise<void>;
  isCallingWaiter: boolean;
  isRequestingBill: boolean;
}

const QUICK_REASONS = [
  'Need drinking water',
  'Extra plates / cutlery',
  'Need assistance with menu',
];

export function WaiterBillActions({
  sessionStatus,
  hasOrders,
  onCallWaiter,
  onRequestBill,
  isCallingWaiter,
  isRequestingBill,
}: WaiterBillActionsProps) {
  const [waiterDialogOpen, setWaiterDialogOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleCallWaiter = async (selectedReason?: string) => {
    await onCallWaiter(selectedReason ?? (reason.trim() || undefined));
    setWaiterDialogOpen(false);
    setReason('');
    setFeedback('Waiter has been notified for your table.');
  };

  const handleRequestBill = async () => {
    await onRequestBill();
    setFeedback('Bill requested! Our staff will bring it shortly.');
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => setWaiterDialogOpen(true)}
          disabled={isCallingWaiter}
        >
          <BellRing className="h-4 w-4 text-orange-600" />
          Call Waiter
        </Button>

        <Button
          size="sm"
          variant="secondary"
          onClick={handleRequestBill}
          disabled={
            isRequestingBill ||
            !hasOrders ||
            sessionStatus === 'BILL_REQUESTED'
          }
        >
          <Receipt className="h-4 w-4" />
          {sessionStatus === 'BILL_REQUESTED' ? 'Bill Requested' : 'Get Bill'}
        </Button>
      </div>

      {feedback && (
        <div
          role="status"
          className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
        >
          {feedback}
        </div>
      )}

      <SheetDialog
        open={waiterDialogOpen}
        onClose={() => setWaiterDialogOpen(false)}
        title="Call a Waiter"
      >
        <div className="space-y-3">
          <p className="text-sm text-stone-600">
            Let our staff know how we can help at your table.
          </p>
          <div className="flex flex-wrap gap-2">
            {QUICK_REASONS.map((preset) => (
              <Button
                key={preset}
                size="sm"
                variant="outline"
                disabled={isCallingWaiter}
                onClick={() => handleCallWaiter(preset)}
              >
                {preset}
              </Button>
            ))}
          </div>
          <div className="space-y-2 pt-2">
            <Input
              placeholder="Or type a custom note..."
              maxLength={150}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <Button
              className="w-full"
              disabled={isCallingWaiter}
              onClick={() => handleCallWaiter()}
            >
              {isCallingWaiter ? 'Sending...' : 'Notify Waiter'}
            </Button>
          </div>
        </div>
      </SheetDialog>
    </>
  );
}
