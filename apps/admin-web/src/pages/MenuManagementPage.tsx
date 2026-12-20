import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Eye,
  EyeOff,
  FolderPlus,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { hasPermission } from '@/lib/permissions';
import { formatMoney } from '@/lib/utils';
import { adminApi } from '@/services/admin-api';
import type {
  BranchMenuItem,
  DietaryType,
  SpiceLevel,
} from '@/types/admin';

const DIETARY_LABELS: Record<DietaryType, string> = {
  VEG: 'Veg',
  NON_VEG: 'Non-Veg',
  EGG: 'Egg',
  VEGAN: 'Vegan',
};

const SPICE_LABELS: Record<SpiceLevel, string> = {
  NONE: 'No Spice',
  MILD: 'Mild',
  MEDIUM: 'Medium',
  HOT: 'Hot',
  EXTRA_HOT: 'Extra Hot',
};

export function MenuManagementPage() {
  const queryClient = useQueryClient();
  const { selectedRestaurantId, selectedBranchId, permissions } =
    useAdminBranch();
  const canManageMenu = hasPermission(permissions, 'menu:manage');

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [dietFilter, setDietFilter] = useState<'ALL' | DietaryType>('ALL');
  const [search, setSearch] = useState('');
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // New Menu dialog
  const [menuDialogOpen, setMenuDialogOpen] = useState(false);
  const [menuName, setMenuName] = useState('');
  const [menuDesc, setMenuDesc] = useState('');

  // New Category dialog
  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catMenuId, setCatMenuId] = useState('');

  // Add / Edit Dish dialog
  const [dishDialogOpen, setDishDialogOpen] = useState(false);
  const [editingDish, setEditingDish] = useState<BranchMenuItem | null>(null);
  const [dishCategoryId, setDishCategoryId] = useState('');
  const [dishName, setDishName] = useState('');
  const [dishDescription, setDishDescription] = useState('');
  const [dishPrice, setDishPrice] = useState('');
  const [dishDiet, setDishDiet] = useState<DietaryType>('VEG');
  const [dishSpice, setDishSpice] = useState<SpiceLevel>('MILD');
  const [dishPrep, setDishPrep] = useState('15');
  const [dishPublished, setDishPublished] = useState(true);
  const [dishDialogError, setDishDialogError] = useState<string | null>(null);

  const menusQuery = useQuery({
    queryKey: ['restaurants', selectedRestaurantId, 'menus'],
    queryFn: () => adminApi.listMenus(selectedRestaurantId!),
    enabled: Boolean(selectedRestaurantId),
  });

  const branchMenuQuery = useQuery({
    queryKey: ['branch', selectedBranchId, 'menu'],
    queryFn: () => adminApi.getBranchMenu(selectedBranchId!),
    enabled: Boolean(selectedBranchId),
  });

  const refreshMenus = () => {
    void queryClient.invalidateQueries({
      queryKey: ['restaurants', selectedRestaurantId, 'menus'],
    });
    void queryClient.invalidateQueries({
      queryKey: ['branch', selectedBranchId, 'menu'],
    });
  };

  const applyTemplateMutation = useMutation({
    mutationFn: () => adminApi.applyMultiCuisineMenu(selectedRestaurantId!),
    onSuccess: (res) => {
      setBannerError(null);
      setBannerMsg(
        `Multi-cuisine menu ready ("${res.menuName}"): ${res.categoriesCreated} categories and ${res.itemsCreated} dishes added${res.skippedItems > 0 ? ` (${res.skippedItems} already present)` : ''}.`,
      );
      refreshMenus();
    },
    onError: (err) => {
      setBannerMsg(null);
      setBannerError(
        err instanceof Error
          ? err.message
          : 'Failed to load multi-cuisine template',
      );
    },
  });

  const createMenuMutation = useMutation({
    mutationFn: () =>
      adminApi.createMenu(selectedRestaurantId!, {
        name: menuName.trim(),
        description: menuDesc.trim() || undefined,
        isDefault: (menusQuery.data ?? []).length === 0,
      }),
    onSuccess: () => {
      setMenuDialogOpen(false);
      setMenuName('');
      setMenuDesc('');
      refreshMenus();
    },
  });

  const toggleMenuPublishMutation = useMutation({
    mutationFn: ({ menuId, next }: { menuId: string; next: boolean }) =>
      adminApi.setMenuPublished(selectedRestaurantId!, menuId, next),
    onSuccess: refreshMenus,
  });

  const createCategoryMutation = useMutation({
    mutationFn: () =>
      adminApi.createMenuCategory(selectedRestaurantId!, {
        name: catName.trim(),
        description: catDesc.trim() || undefined,
        menuId: catMenuId || menusQuery.data?.[0]?.id || undefined,
        isActive: true,
      }),
    onSuccess: (created) => {
      setCatDialogOpen(false);
      setCatName('');
      setCatDesc('');
      setSelectedCategoryId(created.id);
      setBannerMsg(`Category "${created.name}" created.`);
      setBannerError(null);
      refreshMenus();
    },
    onError: (err) => {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to create category',
      );
    },
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: (categoryId: string) =>
      adminApi.deleteMenuCategory(selectedRestaurantId!, categoryId),
    onSuccess: () => {
      setSelectedCategoryId('ALL');
      setBannerError(null);
      setBannerMsg('Empty category removed.');
      refreshMenus();
    },
    onError: (err) => {
      setBannerMsg(null);
      setBannerError(
        err instanceof Error ? err.message : 'Unable to delete category',
      );
    },
  });

  const saveDishMutation = useMutation({
    mutationFn: () => {
      const priceNum = Number.parseFloat(dishPrice);
      const prepNum = dishPrep ? Number.parseInt(dishPrep, 10) : undefined;
      if (editingDish) {
        return adminApi.updateMenuItem(selectedRestaurantId!, editingDish.id, {
          categoryId: dishCategoryId,
          name: dishName.trim(),
          description: dishDescription.trim() || undefined,
          basePrice: priceNum,
          dietaryType: dishDiet,
          spiceLevel: dishSpice,
          prepTimeMinutes: prepNum,
          isPublished: dishPublished,
        });
      }
      return adminApi.createMenuItem(selectedRestaurantId!, {
        categoryId: dishCategoryId,
        name: dishName.trim(),
        description: dishDescription.trim() || undefined,
        basePrice: priceNum,
        dietaryType: dishDiet,
        spiceLevel: dishSpice,
        prepTimeMinutes: prepNum,
        isPublished: dishPublished,
        isActive: true,
      });
    },
    onSuccess: () => {
      setDishDialogOpen(false);
      setEditingDish(null);
      setDishDialogError(null);
      setBannerMsg(editingDish ? 'Dish updated.' : 'New dish added to menu.');
      setBannerError(null);
      refreshMenus();
    },
    onError: (err) => {
      setDishDialogError(
        err instanceof Error ? err.message : 'Unable to save dish',
      );
    },
  });

  const deleteDishMutation = useMutation({
    mutationFn: (itemId: string) =>
      adminApi.deleteMenuItem(selectedRestaurantId!, itemId),
    onSuccess: () => {
      setBannerError(null);
      setBannerMsg('Dish removed from menu.');
      refreshMenus();
    },
    onError: (err) => {
      setBannerMsg(null);
      setBannerError(
        err instanceof Error ? err.message : 'Unable to remove dish',
      );
    },
  });

  const togglePublishDishMutation = useMutation({
    mutationFn: ({ itemId, next }: { itemId: string; next: boolean }) =>
      adminApi.setMenuItemPublished(selectedRestaurantId!, itemId, next),
    onSuccess: refreshMenus,
  });

  const branchAvailabilityMutation = useMutation({
    mutationFn: ({
      itemId,
      isAvailable,
      isSoldOut,
    }: {
      itemId: string;
      isAvailable?: boolean;
      isSoldOut?: boolean;
    }) =>
      adminApi.upsertBranchItemAvailability(selectedBranchId!, itemId, {
        isAvailable,
        isSoldOut,
      }),
    onSuccess: refreshMenus,
  });

  if (!selectedRestaurantId || !selectedBranchId) return null;

  const menus = menusQuery.data ?? [];
  const categories = branchMenuQuery.data?.categories ?? [];
  const allItems = branchMenuQuery.data?.items ?? [];

  const filteredItems = allItems.filter((item) => {
    if (selectedCategoryId !== 'ALL' && item.categoryId !== selectedCategoryId) {
      return false;
    }
    if (dietFilter !== 'ALL' && item.dietaryType !== dietFilter) {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (
      q &&
      !item.name.toLowerCase().includes(q) &&
      !(item.description ?? '').toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const openAddDishDialog = () => {
    setEditingDish(null);
    setDishCategoryId(
      selectedCategoryId !== 'ALL'
        ? selectedCategoryId
        : (categories[0]?.id ?? ''),
    );
    setDishName('');
    setDishDescription('');
    setDishPrice('');
    setDishDiet('VEG');
    setDishSpice('MILD');
    setDishPrep('15');
    setDishPublished(true);
    setDishDialogError(null);
    setDishDialogOpen(true);
  };

  const openEditDishDialog = (item: BranchMenuItem) => {
    setEditingDish(item);
    setDishCategoryId(item.categoryId);
    setDishName(item.name);
    setDishDescription(item.description ?? '');
    setDishPrice(item.basePrice);
    setDishDiet(item.dietaryType);
    setDishSpice(item.spiceLevel);
    setDishPrep(item.prepTimeMinutes ? String(item.prepTimeMinutes) : '');
    setDishPublished(item.isPublished);
    setDishDialogError(null);
    setDishDialogOpen(true);
  };

  const handleSaveDish = (e: FormEvent) => {
    e.preventDefault();
    if (!dishCategoryId) {
      setDishDialogError('Create or select a category first.');
      return;
    }
    if (Number.isNaN(Number.parseFloat(dishPrice))) {
      setDishDialogError('Enter a valid price.');
      return;
    }
    saveDishMutation.mutate();
  };

  const selectedCategory = categories.find((c) => c.id === selectedCategoryId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Multi-Cuisine Menu Builder
          </h1>
          <p className="text-sm text-slate-500">
            Create categories, add or remove dishes, publish to QR ordering, and
            control branch sold-out states.
          </p>
        </div>

        {canManageMenu && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={applyTemplateMutation.isPending}
              onClick={() => applyTemplateMutation.mutate()}
            >
              <Sparkles className="h-4 w-4" />
              {applyTemplateMutation.isPending
                ? 'Loading Starter Menu...'
                : 'Load Multi-Cuisine Starter Menu'}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setCatMenuId(menus[0]?.id ?? '');
                setCatDialogOpen(true);
              }}
            >
              <FolderPlus className="h-4 w-4" />
              New Category
            </Button>
            <Button
              variant="primary"
              disabled={categories.length === 0}
              onClick={openAddDishDialog}
            >
              <Plus className="h-4 w-4" />
              Add Dish
            </Button>
          </div>
        )}
      </div>

      {bannerMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {bannerMsg}
        </div>
      )}
      {bannerError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          {bannerError}
        </div>
      )}

      {/* Restaurant Menus Card */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-orange-600" />
            <h2 className="text-base font-bold text-slate-900">
              Menus ({menus.length})
            </h2>
          </div>
          {canManageMenu && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setMenuDialogOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              New Menu
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {menus.length === 0 ? (
            <p className="text-sm text-slate-500">
              No menu created yet. Click{' '}
              <strong>Load Multi-Cuisine Starter Menu</strong> above or create a
              custom menu.
            </p>
          ) : (
            <div className="flex flex-wrap gap-3">
              {menus.map((menu) => (
                <div
                  key={menu.id}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{menu.name}</p>
                    <p className="text-xs text-slate-500">
                      {menu.isPublished ? 'Published to QR menu' : 'Draft'}
                      {menu.isDefault ? ' · Default' : ''}
                    </p>
                  </div>
                  {canManageMenu && (
                    <Button
                      size="sm"
                      variant={menu.isPublished ? 'outline' : 'success'}
                      disabled={toggleMenuPublishMutation.isPending}
                      onClick={() =>
                        toggleMenuPublishMutation.mutate({
                          menuId: menu.id,
                          next: !menu.isPublished,
                        })
                      }
                    >
                      {menu.isPublished ? 'Unpublish' : 'Publish'}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Filters & Category Pills */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="max-w-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search dishes or descriptions..."
          />
          {(['ALL', 'VEG', 'NON_VEG', 'EGG', 'VEGAN'] as const).map((diet) => (
            <Button
              key={diet}
              size="sm"
              variant={dietFilter === diet ? 'primary' : 'outline'}
              onClick={() => setDietFilter(diet)}
            >
              {diet === 'ALL' ? 'All Diets' : DIETARY_LABELS[diet]}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={selectedCategoryId === 'ALL' ? 'secondary' : 'outline'}
            onClick={() => setSelectedCategoryId('ALL')}
          >
            All Categories ({allItems.length})
          </Button>
          {categories.map((cat) => (
            <Button
              key={cat.id}
              size="sm"
              variant={selectedCategoryId === cat.id ? 'secondary' : 'outline'}
              onClick={() => setSelectedCategoryId(cat.id)}
            >
              {cat.name} ({cat.items.length})
            </Button>
          ))}

          {canManageMenu &&
            selectedCategory &&
            selectedCategory.items.length === 0 && (
              <Button
                size="sm"
                variant="destructive"
                disabled={deleteCategoryMutation.isPending}
                onClick={() =>
                  deleteCategoryMutation.mutate(selectedCategory.id)
                }
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Empty Category
              </Button>
            )}
        </div>
      </div>

      {/* Dish Catalog */}
      {branchMenuQuery.isLoading ? (
        <p className="text-sm text-slate-500">Loading restaurant menu...</p>
      ) : filteredItems.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-slate-500">
            No dishes match the selected category or filter.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredItems.map((item) => {
            const dietVariant =
              item.dietaryType === 'NON_VEG'
                ? 'danger'
                : item.dietaryType === 'EGG'
                  ? 'warning'
                  : 'success';

            return (
              <Card key={item.id}>
                <CardContent className="flex h-full flex-col justify-between gap-3 p-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={dietVariant}>
                            {DIETARY_LABELS[item.dietaryType]}
                          </Badge>
                          <span className="text-xs font-medium text-slate-500">
                            {item.category?.name ?? 'Uncategorized'}
                          </span>
                          {!item.isPublished && (
                            <Badge variant="warning">Draft</Badge>
                          )}
                          {item.isSoldOut && (
                            <Badge variant="danger">Sold Out</Badge>
                          )}
                          {!item.isAvailable && (
                            <Badge variant="default">Hidden in Branch</Badge>
                          )}
                        </div>
                        <h3 className="mt-1 text-base font-bold text-slate-900">
                          {item.name}
                        </h3>
                      </div>

                      <div className="text-right">
                        <p className="text-base font-bold text-slate-900">
                          {formatMoney(item.effectivePrice)}
                        </p>
                        {item.priceOverride && (
                          <p className="text-[11px] text-slate-400 line-through">
                            {formatMoney(item.basePrice)}
                          </p>
                        )}
                      </div>
                    </div>

                    {item.description && (
                      <p className="text-xs text-slate-600">
                        {item.description}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-500">
                      <span>Spice: {SPICE_LABELS[item.spiceLevel]}</span>
                      {item.prepTimeMinutes ? (
                        <span>· {item.prepTimeMinutes} mins</span>
                      ) : null}
                      {item.variants.length > 0 && (
                        <span>
                          · Variants:{' '}
                          {item.variants
                            .map((v) => `${v.name} (${formatMoney(v.price)})`)
                            .join(', ')}
                        </span>
                      )}
                      {item.addons.length > 0 && (
                        <span>
                          · Add-ons:{' '}
                          {item.addons.map((a) => a.name).join(', ')}
                        </span>
                      )}
                    </div>
                  </div>

                  {canManageMenu && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      <Button
                        size="sm"
                        variant={item.isSoldOut ? 'success' : 'outline'}
                        disabled={branchAvailabilityMutation.isPending}
                        onClick={() =>
                          branchAvailabilityMutation.mutate({
                            itemId: item.id,
                            isSoldOut: !item.isSoldOut,
                          })
                        }
                      >
                        {item.isSoldOut ? 'Mark In Stock' : 'Mark Sold Out'}
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        disabled={togglePublishDishMutation.isPending}
                        onClick={() =>
                          togglePublishDishMutation.mutate({
                            itemId: item.id,
                            next: !item.isPublished,
                          })
                        }
                      >
                        {item.isPublished ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            Unpublish
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            Publish
                          </>
                        )}
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEditDishDialog(item)}
                      >
                        Edit
                      </Button>

                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={deleteDishMutation.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Remove "${item.name}" from the menu? Historical orders remain preserved.`,
                            )
                          ) {
                            deleteDishMutation.mutate(item.id);
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Menu Dialog */}
      <Dialog
        open={menuDialogOpen}
        onClose={() => setMenuDialogOpen(false)}
        title="Create Menu"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!menuName.trim()) return;
            createMenuMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Menu Name *
            </label>
            <Input
              required
              value={menuName}
              onChange={(e) => setMenuName(e.target.value)}
              placeholder="e.g. All-Day Multi-Cuisine Menu"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Description
            </label>
            <Input
              value={menuDesc}
              onChange={(e) => setMenuDesc(e.target.value)}
              placeholder="Optional description"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setMenuDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={createMenuMutation.isPending || !menuName.trim()}
            >
              Create Menu
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Create Category Dialog */}
      <Dialog
        open={catDialogOpen}
        onClose={() => setCatDialogOpen(false)}
        title="Create Food Category"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!catName.trim()) return;
            createCategoryMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Category Name *
            </label>
            <Input
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="e.g. Tandoori Starters"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Description
            </label>
            <Input
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              placeholder="Optional subtitle shown on QR menu"
            />
          </div>
          {menus.length > 0 && (
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Menu
              </label>
              <select
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                value={catMenuId}
                onChange={(e) => setCatMenuId(e.target.value)}
              >
                {menus.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCatDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={createCategoryMutation.isPending || !catName.trim()}
            >
              Create Category
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add / Edit Dish Dialog */}
      <Dialog
        open={dishDialogOpen}
        onClose={() => setDishDialogOpen(false)}
        title={editingDish ? `Edit Dish — ${editingDish.name}` : 'Add New Dish'}
      >
        <form onSubmit={handleSaveDish} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Dish Name *
              </label>
              <Input
                required
                value={dishName}
                onChange={(e) => setDishName(e.target.value)}
                placeholder="e.g. Paneer Tikka Masala"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Category *
              </label>
              <select
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                value={dishCategoryId}
                onChange={(e) => setDishCategoryId(e.target.value)}
                required
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Description
            </label>
            <Input
              value={dishDescription}
              onChange={(e) => setDishDescription(e.target.value)}
              placeholder="Ingredients, preparation style, serving notes..."
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Base Price (INR) *
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                required
                value={dishPrice}
                onChange={(e) => setDishPrice(e.target.value)}
                placeholder="299"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Dietary Label
              </label>
              <select
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                value={dishDiet}
                onChange={(e) => setDishDiet(e.target.value as DietaryType)}
              >
                <option value="VEG">Veg</option>
                <option value="NON_VEG">Non-Veg</option>
                <option value="EGG">Egg</option>
                <option value="VEGAN">Vegan</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Spice Level
              </label>
              <select
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                value={dishSpice}
                onChange={(e) => setDishSpice(e.target.value as SpiceLevel)}
              >
                <option value="NONE">No Spice</option>
                <option value="MILD">Mild</option>
                <option value="MEDIUM">Medium</option>
                <option value="HOT">Hot</option>
                <option value="EXTRA_HOT">Extra Hot</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Prep Time (mins)
              </label>
              <Input
                type="number"
                min="1"
                max="180"
                value={dishPrep}
                onChange={(e) => setDishPrep(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 pt-6 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={dishPublished}
                onChange={(e) => setDishPublished(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-orange-600"
              />
              Publish on customer QR menu immediately
            </label>
          </div>

          {dishDialogError && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {dishDialogError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDishDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={saveDishMutation.isPending}
            >
              {saveDishMutation.isPending
                ? 'Saving...'
                : editingDish
                  ? 'Save Changes'
                  : 'Add Dish'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
