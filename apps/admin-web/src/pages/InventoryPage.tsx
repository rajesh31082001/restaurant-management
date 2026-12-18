import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Boxes,
  ChefHat,
  PackagePlus,
  RefreshCw,
  ShoppingCart,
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
  InventoryUnit,
  StockMovementType,
} from '@/types/admin';

const UNITS: InventoryUnit[] = [
  'GRAM',
  'KILOGRAM',
  'MILLILITER',
  'LITER',
  'PIECE',
  'PACKET',
];

export function InventoryPage() {
  const queryClient = useQueryClient();
  const { selectedRestaurantId, selectedBranchId, permissions } =
    useAdminBranch();

  const canManageBranchInventory = hasPermission(permissions, 'inventory:manage');
  const canManageRestaurantCatalog = hasPermission(
    permissions,
    'restaurant:update',
  );

  // New Ingredient State
  const [itemName, setItemName] = useState('');
  const [itemUnit, setItemUnit] = useState<InventoryUnit>('KILOGRAM');
  const [itemReorder, setItemReorder] = useState('1');

  // Purchase Order State
  const [poItemId, setPoItemId] = useState('');
  const [poQuantity, setPoQuantity] = useState('');
  const [poUnitCost, setPoUnitCost] = useState('');
  const [poInvoiceNumber, setPoInvoiceNumber] = useState('');

  // Adjustment / Wastage State
  const [adjItemId, setAdjItemId] = useState('');
  const [adjType, setAdjType] = useState<
    'OPENING_STOCK' | 'MANUAL_ADJUSTMENT' | 'WASTAGE'
  >('MANUAL_ADJUSTMENT');
  const [adjQuantity, setAdjQuantity] = useState('');
  const [adjReason, setAdjReason] = useState('');

  // Recipe Builder State
  const [recipeMenuItemId, setRecipeMenuItemId] = useState('');
  const [recipeInvItemId, setRecipeInvItemId] = useState('');
  const [recipeQty, setRecipeQty] = useState('');
  const [recipeUnit, setRecipeUnit] = useState<InventoryUnit>('GRAM');

  const stockQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'inventory', 'stock'],
    queryFn: () => adminApi.getBranchStock(selectedBranchId!),
    enabled: Boolean(selectedBranchId),
  });

  const catalogQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'inventory', 'catalog'],
    queryFn: () => adminApi.getBranchInventoryCatalog(selectedBranchId!),
    enabled: Boolean(selectedBranchId),
  });

  const movementsQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'inventory', 'movements'],
    queryFn: () => adminApi.listStockMovements(selectedBranchId!, { limit: 30 }),
    enabled: Boolean(selectedBranchId),
  });

  const menuQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'menu'],
    queryFn: () => adminApi.getBranchMenu(selectedBranchId!),
    enabled: Boolean(selectedBranchId),
  });

  const refreshInventory = () => {
    void queryClient.invalidateQueries({
      queryKey: ['branch', selectedBranchId, 'inventory'],
    });
  };

  const createItemMutation = useMutation({
    mutationFn: () => {
      if (!selectedRestaurantId) throw new Error('Select a restaurant');
      return adminApi.createInventoryItem(selectedRestaurantId, {
        name: itemName.trim(),
        unit: itemUnit,
        defaultReorderLevel: Number(itemReorder || '0'),
      });
    },
    onSuccess: () => {
      setItemName('');
      refreshInventory();
    },
  });

  const purchaseMutation = useMutation({
    mutationFn: () => {
      if (!selectedBranchId) throw new Error('Select a branch');
      return adminApi.createPurchaseOrder(selectedBranchId, {
        idempotencyKey: `ui-po-${Date.now()}`,
        invoiceNumber: poInvoiceNumber.trim() || undefined,
        receiveImmediately: true,
        items: [
          {
            inventoryItemId: poItemId,
            quantity: Number(poQuantity),
            unitCost: Number(poUnitCost || '0'),
          },
        ],
      });
    },
    onSuccess: () => {
      setPoQuantity('');
      setPoUnitCost('');
      setPoInvoiceNumber('');
      refreshInventory();
    },
  });

  const adjustMutation = useMutation({
    mutationFn: () => {
      if (!selectedBranchId) throw new Error('Select a branch');
      return adminApi.adjustBranchStock(selectedBranchId, {
        inventoryItemId: adjItemId,
        movementType: adjType,
        quantity: Number(adjQuantity),
        reason: adjReason.trim(),
      });
    },
    onSuccess: () => {
      setAdjQuantity('');
      setAdjReason('');
      refreshInventory();
    },
  });

  const recipeMutation = useMutation({
    mutationFn: () => {
      if (!selectedRestaurantId) throw new Error('Select a restaurant');
      return adminApi.upsertRecipe(selectedRestaurantId, {
        menuItemId: recipeMenuItemId,
        ingredients: [
          {
            inventoryItemId: recipeInvItemId,
            quantityRequired: Number(recipeQty),
            unit: recipeUnit,
          },
        ],
      });
    },
    onSuccess: () => {
      setRecipeQty('');
      refreshInventory();
    },
  });

  const handleCreateItem = (e: FormEvent) => {
    e.preventDefault();
    if (!itemName.trim()) return;
    createItemMutation.mutate();
  };

  const handlePurchase = (e: FormEvent) => {
    e.preventDefault();
    if (!poItemId || !poQuantity) return;
    purchaseMutation.mutate();
  };

  const handleAdjust = (e: FormEvent) => {
    e.preventDefault();
    if (!adjItemId || !adjQuantity || !adjReason.trim()) return;
    adjustMutation.mutate();
  };

  const handleRecipe = (e: FormEvent) => {
    e.preventDefault();
    if (!recipeMenuItemId || !recipeInvItemId || !recipeQty) return;
    recipeMutation.mutate();
  };

  if (!selectedBranchId) {
    return (
      <p className="text-sm text-slate-500">
        Select a branch from the sidebar to manage inventory and recipes.
      </p>
    );
  }

  const stockRows = stockQuery.data ?? [];
  const lowStockCount = stockRows.filter((s) => s.isLowStock).length;
  const ingredients = catalogQuery.data?.items ?? [];
  const recipes = catalogQuery.data?.recipes ?? [];
  const menuItems =
    (menuQuery.data?.categories ?? []).flatMap((c) => c.items ?? []).length > 0
      ? (menuQuery.data?.categories ?? []).flatMap((c) => c.items ?? [])
      : ((menuQuery.data as unknown as { items?: Array<{ id: string; name: string }> })
          ?.items ?? []);

  function movementVariant(
    type: StockMovementType,
  ): 'success' | 'danger' | 'warning' | 'info' | 'default' {
    switch (type) {
      case 'PURCHASE_RECEIPT':
      case 'OPENING_STOCK':
      case 'ORDER_REVERSAL':
        return 'success';
      case 'WASTAGE':
        return 'danger';
      case 'ORDER_DEDUCTION':
        return 'warning';
      default:
        return 'info';
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Inventory &amp; Recipe Stock
          </h1>
          <p className="text-sm text-slate-500">
            Track branch ingredients, purchase entries, wastage, recipe ratios,
            and automatic low-stock / sold-out rules.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refreshInventory}>
          <RefreshCw className="mr-1.5 h-4 w-4" />
          Refresh Stock
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-slate-500">Tracked Ingredients</p>
              <p className="text-2xl font-bold text-slate-900">
                {stockRows.length}
              </p>
            </div>
            <Boxes className="h-6 w-6 text-slate-400" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-slate-500">Low-Stock Alerts</p>
              <p className="text-2xl font-bold text-rose-600">{lowStockCount}</p>
            </div>
            <AlertTriangle className="h-6 w-6 text-rose-500" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-slate-500">Mapped Recipes</p>
              <p className="text-2xl font-bold text-slate-900">
                {recipes.length}
              </p>
            </div>
            <ChefHat className="h-6 w-6 text-orange-600" />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-slate-900">
            Branch Stock Levels
          </h2>
        </CardHeader>
        <CardContent>
          {stockQuery.isLoading ? (
            <p className="text-sm text-slate-500">Loading branch stock...</p>
          ) : stockRows.length === 0 ? (
            <p className="text-sm text-slate-500">
              No ingredients created yet. Add ingredients below to begin
              tracking.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Ingredient</th>
                    <th className="py-2 pr-3 font-medium">Unit</th>
                    <th className="py-2 pr-3 font-medium">Available</th>
                    <th className="py-2 pr-3 font-medium">Reorder Threshold</th>
                    <th className="py-2 pr-3 font-medium">Last Unit Cost</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stockRows.map((row) => (
                    <tr key={row.inventoryItemId} className="text-slate-700">
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        {row.name}
                        {row.sku ? (
                          <span className="ml-1.5 text-[11px] text-slate-400">
                            ({row.sku})
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-3">{row.unit}</td>
                      <td className="py-2.5 pr-3 font-mono">
                        {row.currentQuantity}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {row.reorderLevel}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {row.lastUnitCost ? `₹${row.lastUnitCost}` : '—'}
                      </td>
                      <td className="py-2.5">
                        {row.isLowStock ? (
                          <Badge variant="danger">Low Stock</Badge>
                        ) : (
                          <Badge variant="success">Healthy</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {canManageBranchInventory ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-5 w-5 text-orange-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Receive Purchase Entry
                </h2>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePurchase} className="space-y-3">
                <select
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700"
                  value={poItemId}
                  onChange={(e) => setPoItemId(e.target.value)}
                >
                  <option value="">Select Ingredient...</option>
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.unit})
                    </option>
                  ))}
                </select>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    type="number"
                    step="0.001"
                    min="0.001"
                    placeholder="Qty"
                    value={poQuantity}
                    onChange={(e) => setPoQuantity(e.target.value)}
                  />
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Unit cost (₹)"
                    value={poUnitCost}
                    onChange={(e) => setPoUnitCost(e.target.value)}
                  />
                  <Input
                    placeholder="Supplier bill #"
                    value={poInvoiceNumber}
                    onChange={(e) => setPoInvoiceNumber(e.target.value)}
                  />
                </div>
                {purchaseMutation.error ? (
                  <p className="text-xs text-rose-600">
                    {(purchaseMutation.error as Error).message}
                  </p>
                ) : null}
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    purchaseMutation.isPending || !poItemId || !poQuantity
                  }
                >
                  Receive Into Branch Stock
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <PackagePlus className="h-5 w-5 text-orange-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Stock Adjustment &amp; Wastage
                </h2>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAdjust} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <select
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700"
                    value={adjItemId}
                    onChange={(e) => setAdjItemId(e.target.value)}
                  >
                    <option value="">Select Ingredient...</option>
                    {ingredients.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </select>
                  <select
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700"
                    value={adjType}
                    onChange={(e) =>
                      setAdjType(
                        e.target.value as
                          | 'OPENING_STOCK'
                          | 'MANUAL_ADJUSTMENT'
                          | 'WASTAGE',
                      )
                    }
                  >
                    <option value="MANUAL_ADJUSTMENT">Manual Adjustment (+/-)</option>
                    <option value="OPENING_STOCK">Opening Stock</option>
                    <option value="WASTAGE">Wastage Deduction</option>
                  </select>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    type="number"
                    step="0.001"
                    placeholder="Quantity (base unit)"
                    value={adjQuantity}
                    onChange={(e) => setAdjQuantity(e.target.value)}
                  />
                  <Input
                    placeholder="Reason (e.g. Spoilage / Count)"
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                  />
                </div>
                {adjustMutation.error ? (
                  <p className="text-xs text-rose-600">
                    {(adjustMutation.error as Error).message}
                  </p>
                ) : null}
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    adjustMutation.isPending ||
                    !adjItemId ||
                    !adjQuantity ||
                    !adjReason.trim()
                  }
                >
                  Apply Stock Adjustment
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {canManageRestaurantCatalog ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-slate-900">
                Add Restaurant Ingredient
              </h2>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateItem} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    placeholder="Ingredient name (e.g. Chicken)"
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                  />
                  <select
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700"
                    value={itemUnit}
                    onChange={(e) =>
                      setItemUnit(e.target.value as InventoryUnit)
                    }
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <Input
                    type="number"
                    step="0.001"
                    min="0"
                    placeholder="Default reorder"
                    value={itemReorder}
                    onChange={(e) => setItemReorder(e.target.value)}
                  />
                </div>
                {createItemMutation.error ? (
                  <p className="text-xs text-rose-600">
                    {(createItemMutation.error as Error).message}
                  </p>
                ) : null}
                <Button
                  type="submit"
                  size="sm"
                  disabled={createItemMutation.isPending || !itemName.trim()}
                >
                  Create Ingredient
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-slate-900">
                Quick Menu Recipe Mapping
              </h2>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleRecipe} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <select
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700"
                    value={recipeMenuItemId}
                    onChange={(e) => setRecipeMenuItemId(e.target.value)}
                  >
                    <option value="">Select Menu Dish...</option>
                    {menuItems.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700"
                    value={recipeInvItemId}
                    onChange={(e) => setRecipeInvItemId(e.target.value)}
                  >
                    <option value="">Select Ingredient...</option>
                    {ingredients.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    type="number"
                    step="0.001"
                    min="0.001"
                    placeholder="Qty per dish"
                    value={recipeQty}
                    onChange={(e) => setRecipeQty(e.target.value)}
                  />
                  <select
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700"
                    value={recipeUnit}
                    onChange={(e) =>
                      setRecipeUnit(e.target.value as InventoryUnit)
                    }
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                {recipeMutation.error ? (
                  <p className="text-xs text-rose-600">
                    {(recipeMutation.error as Error).message}
                  </p>
                ) : null}
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    recipeMutation.isPending ||
                    !recipeMenuItemId ||
                    !recipeInvItemId ||
                    !recipeQty
                  }
                >
                  Save Recipe Mapping
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-slate-900">
            Recent Stock Movement Audit Ledger
          </h2>
        </CardHeader>
        <CardContent>
          {movementsQuery.isLoading ? (
            <p className="text-sm text-slate-500">Loading ledger...</p>
          ) : (movementsQuery.data?.items.length ?? 0) === 0 ? (
            <p className="text-sm text-slate-500">No stock movements recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Ingredient</th>
                    <th className="py-2 pr-3 font-medium">Type</th>
                    <th className="py-2 pr-3 font-medium">Delta</th>
                    <th className="py-2 pr-3 font-medium">Balance</th>
                    <th className="py-2 pr-3 font-medium">Reason</th>
                    <th className="py-2 font-medium">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movementsQuery.data?.items.map((mov) => (
                    <tr key={mov.id} className="text-slate-700">
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        {mov.inventoryItem.name}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge variant={movementVariant(mov.movementType)}>
                          {mov.movementType}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {mov.quantityDelta} {mov.unit}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {mov.balanceBefore} → {mov.balanceAfter}
                      </td>
                      <td className="py-2.5 pr-3">
                        {mov.reason ?? mov.referenceNumber ?? '—'}
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-slate-500">
                        {formatTimeAgo(mov.createdAt)}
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
