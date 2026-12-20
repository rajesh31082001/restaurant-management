import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, Plus, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatMoney } from '@/lib/utils';
import { adminApi, type OrderItemInputPayload } from '@/services/admin-api';
import type { BranchMenuItem } from '@/types/admin';

interface DraftLine {
  menuItemId: string;
  itemName: string;
  variantId?: string;
  variantName?: string;
  unitPrice: string;
  quantity: number;
}

interface OrderComposerDialogProps {
  open: boolean;
  onClose: () => void;
  branchId: string;
  tableId: string;
  tableNumber: string;
  existingOrderId?: string;
  existingOrderNumber?: string;
}

export function OrderComposerDialog({
  open,
  onClose,
  branchId,
  tableId,
  tableNumber,
  existingOrderId,
  existingOrderNumber,
}: OrderComposerDialogProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [notes, setNotes] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [error, setError] = useState<string | null>(null);

  const menuQuery = useQuery({
    queryKey: ['branch', branchId, 'menu'],
    queryFn: () => adminApi.getBranchMenu(branchId),
    enabled: open && Boolean(branchId),
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      const items: OrderItemInputPayload[] = draftLines.map((line) => ({
        menuItemId: line.menuItemId,
        ...(line.variantId ? { variantId: line.variantId } : {}),
        quantity: line.quantity,
      }));

      if (existingOrderId) {
        return adminApi.addItemsToOrder(branchId, existingOrderId, {
          items,
          notes: notes.trim() || undefined,
        });
      }
      return adminApi.createStaffOrder(branchId, {
        tableId,
        idempotencyKey: `staff_${tableId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        specialInstructions: notes.trim() || undefined,
        items,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['branch', branchId] });
      setDraftLines([]);
      setNotes('');
      setError(null);
      onClose();
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Failed to submit order items');
    },
  });

  const addItem = (item: BranchMenuItem, variant?: BranchMenuItem['variants'][number]) => {
    setError(null);
    const keyVariantId = variant?.id;
    const price = variant ? variant.price : item.effectivePrice;
    setDraftLines((prev) => {
      const idx = prev.findIndex(
        (line) =>
          line.menuItemId === item.id && line.variantId === keyVariantId,
      );
      if (idx >= 0) {
        return prev.map((line, i) =>
          i === idx ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [
        ...prev,
        {
          menuItemId: item.id,
          itemName: item.name,
          variantId: variant?.id,
          variantName: variant?.name,
          unitPrice: price,
          quantity: 1,
        },
      ];
    });
  };

  const updateQty = (index: number, delta: number) => {
    setDraftLines((prev) =>
      prev
        .map((line, i) =>
          i === index ? { ...line, quantity: line.quantity + delta } : line,
        )
        .filter((line) => line.quantity > 0),
    );
  };

  const filteredCategories = (menuQuery.data?.categories ?? [])
    .map((cat) => ({
      ...cat,
      items: (cat.items ?? []).filter(
        (item) =>
          item.isPublished !== false &&
          item.isActive !== false &&
          item.isAvailable &&
          !item.isSoldOut &&
          item.name.toLowerCase().includes(search.trim().toLowerCase()),
      ),
    }))
    .filter((cat) => cat.items.length > 0);

  const estimatedSubtotal = draftLines.reduce(
    (sum, line) => sum + Number.parseFloat(line.unitPrice) * line.quantity,
    0,
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      title={
        existingOrderId
          ? `Add Items to ${existingOrderNumber ?? 'Order'} (Table ${tableNumber})`
          : `New Staff Order — Table ${tableNumber}`
      }
    >
      <div className="space-y-4">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search available branch dishes..."
        />

        {menuQuery.isLoading ? (
          <p className="text-sm text-slate-500">Loading branch menu...</p>
        ) : filteredCategories.length === 0 ? (
          <p className="text-sm text-slate-500">
            No matching available dishes found in this branch.
          </p>
        ) : (
          <div className="max-h-60 space-y-3 overflow-y-auto pr-1">
            {filteredCategories.map((cat) => (
              <div key={cat.id} className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {cat.name}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {cat.items.map((item) =>
                    item.variants.length > 0 ? (
                      item.variants
                        .filter((v) => v.isAvailable)
                        .map((variant) => (
                          <button
                            key={variant.id}
                            type="button"
                            onClick={() => addItem(item, variant)}
                            className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:border-orange-400 hover:bg-orange-50/40"
                          >
                            <div>
                              <p className="font-medium text-slate-900">
                                {item.name}
                              </p>
                              <p className="text-xs text-slate-500">
                                {variant.name}
                              </p>
                            </div>
                            <span className="font-semibold text-slate-800">
                              {formatMoney(variant.price)}
                            </span>
                          </button>
                        ))
                    ) : (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => addItem(item)}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:border-orange-400 hover:bg-orange-50/40"
                      >
                        <span className="font-medium text-slate-900">
                          {item.name}
                        </span>
                        <span className="font-semibold text-slate-800">
                          {formatMoney(item.effectivePrice)}
                        </span>
                      </button>
                    ),
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <ShoppingBag className="h-4 w-4 text-orange-600" />
              Selected Items ({draftLines.reduce((s, l) => s + l.quantity, 0)})
            </span>
            <span className="text-sm font-bold text-slate-900">
              {formatMoney(estimatedSubtotal)}
            </span>
          </div>

          {draftLines.length === 0 ? (
            <p className="text-xs text-slate-500">
              Click dishes above to add them to this order.
            </p>
          ) : (
            <div className="space-y-2">
              {draftLines.map((line, index) => (
                <div
                  key={`${line.menuItemId}-${line.variantId ?? 'base'}`}
                  className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-sm shadow-2xs"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      {line.itemName}
                      {line.variantName ? ` (${line.variantName})` : ''}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatMoney(line.unitPrice)} each
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => updateQty(index, -1)}
                      aria-label={`Decrease ${line.itemName}`}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </Button>
                    <span className="w-6 text-center font-semibold">
                      {line.quantity}
                    </span>
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => updateQty(index, 1)}
                      aria-label={`Increase ${line.itemName}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <Input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={
            existingOrderId
              ? 'Optional note for kitchen/audit...'
              : 'Special kitchen instructions (e.g. Less spicy)...'
          }
        />

        {error && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={draftLines.length === 0 || submitMutation.isPending}
            onClick={() => submitMutation.mutate()}
          >
            {submitMutation.isPending
              ? 'Submitting...'
              : existingOrderId
                ? 'Append Items to Order'
                : 'Send Order to Kitchen'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
