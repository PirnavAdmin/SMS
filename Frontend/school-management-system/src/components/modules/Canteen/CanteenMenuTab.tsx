import React, { useMemo, useState } from 'react';
import {
  AlertCircle, Plus, Edit, Trash2, RotateCcw, Search, Loader2, X, Layers, UtensilsCrossed
} from 'lucide-react';
import {
  CanteenCategoryDto,
  CanteenMenuItemDto,
  CanteenOutletDto,
  createCanteenCategoryApi,
  createCanteenMenuItemApi,
  deleteCanteenCategoryApi,
  deleteCanteenMenuItemApi,
  resetCanteenMenuCapacityApi,
  toggleCanteenCategoryStatusApi,
  toggleCanteenMenuPublishApi,
  toggleCanteenMenuStatusApi,
  updateCanteenCategoryApi,
  updateCanteenMenuItemApi,
} from '../../../api/canteen';
import { useToast } from '../../../context/ToastContext';
import { CANTEEN_UI, formatInr, getStockStatusBadgeClass, validateCanteenSearchInput } from './canteenStyles';

interface CanteenMenuTabProps {
  menuItems: CanteenMenuItemDto[];
  categories: CanteenCategoryDto[];
  outlets: CanteenOutletDto[];
  selectedOutletId: string;
  branch?: string;
  isReadOnly: boolean;
  onRefresh: () => Promise<void>;
}

export const CanteenMenuTab: React.FC<CanteenMenuTabProps> = ({
  menuItems,
  categories,
  outlets,
  selectedOutletId,
  branch,
  isReadOnly,
  onRefresh,
}) => {
  const { addToast } = useToast();
  const [subTab, setSubTab] = useState<'items' | 'categories'>('items');
  const [search, setSearch] = useState('');
  const [searchError, setSearchError] = useState('');
  const [foodTypeFilter, setFoodTypeFilter] = useState('ALL');
  const [resetBusy, setResetBusy] = useState(false);

  // Menu Item Modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CanteenMenuItemDto | null>(null);
  const [itemSubmitting, setItemSubmitting] = useState(false);
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});
  const [itemForm, setItemForm] = useState({
    outletId: '',
    categoryId: '',
    code: '',
    name: '',
    description: '',
    foodType: '',
    price: '',
    dailyCapacity: '',
    servingSize: '',
    calories: '',
    startTime: '',
    endTime: '',
    publicationStatus: 'Published',
    status: 'Active',
  });

  // Category Modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CanteenCategoryDto | null>(null);
  const [catSubmitting, setCatSubmitting] = useState(false);
  const [catErrors, setCatErrors] = useState<Record<string, string>>({});
  const [catForm, setCatForm] = useState({
    name: '',
    description: '',
    displayOrder: '',
    status: 'Active',
  });

  const filteredItems = useMemo(() => {
    return menuItems.filter((m) => {
      if (foodTypeFilter !== 'ALL' && m.foodType.toLowerCase() !== foodTypeFilter.toLowerCase()) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!`${m.name} ${m.code} ${m.categoryName || ''}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [menuItems, foodTypeFilter, search]);

  const openAddItem = () => {
    if (isReadOnly) return;
    setEditingItem(null);
    setItemErrors({});
    setItemForm({
      outletId: '',
      categoryId: '',
      code: '',
      name: '',
      description: '',
      foodType: '',
      price: '',
      dailyCapacity: '',
      servingSize: '',
      calories: '',
      startTime: '',
      endTime: '',
      publicationStatus: 'Published',
      status: 'Active',
    });
    setItemModalOpen(true);
  };

  const openEditItem = (m: CanteenMenuItemDto) => {
    if (isReadOnly) return;
    setEditingItem(m);
    setItemErrors({});
    setItemForm({
      outletId: String(m.outletId || ''),
      categoryId: String(m.categoryId || ''),
      code: m.code,
      name: m.name,
      description: m.description || '',
      foodType: m.foodType || '',
      price: String(m.price),
      dailyCapacity: String(m.dailyCapacity),
      servingSize: m.servingSize || '',
      calories: m.calories || '',
      startTime: m.startTime || '',
      endTime: m.endTime || '',
      publicationStatus: m.publicationStatus || 'Published',
      status: m.status || 'Active',
    });
    setItemModalOpen(true);
  };

  const handleItemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || itemSubmitting) return;

    const errs: Record<string, string> = {};
    if (!itemForm.outletId) errs.outletId = 'Please select an outlet.';
    if (!itemForm.categoryId) errs.categoryId = 'Please select a category / station.';
    if (!itemForm.name.trim() || itemForm.name.trim().length < 2) {
      errs.name = 'Please enter an item name (at least 2 characters).';
    }
    if (!itemForm.foodType) errs.foodType = 'Please select a food type.';
    const priceNum = Number(itemForm.price);
    if (!itemForm.price || Number.isNaN(priceNum) || priceNum <= 0) {
      errs.price = 'Enter a valid price greater than ₹0.';
    }
    const capNum = Number(itemForm.dailyCapacity);
    if (!itemForm.dailyCapacity || Number.isNaN(capNum) || capNum < 1 || !Number.isInteger(capNum)) {
      errs.dailyCapacity = 'Enter a valid whole capacity (at least 1).';
    }
    if (itemForm.code.trim() && !/^[A-Za-z0-9\-_]{2,20}$/.test(itemForm.code.trim())) {
      errs.code = 'Use 2-20 letters, numbers, "-" or "_".';
    }
    if (itemForm.description.trim().length > 300) {
      errs.description = 'Description cannot exceed 300 characters.';
    }

    if (Object.keys(errs).length > 0) {
      setItemErrors(errs);
      return;
    }

    try {
      setItemSubmitting(true);
      const payload = {
        outletId: Number(itemForm.outletId),
        categoryId: Number(itemForm.categoryId),
        code: itemForm.code.trim() || undefined,
        name: itemForm.name.trim(),
        description: itemForm.description.trim() || undefined,
        foodType: itemForm.foodType,
        price: priceNum,
        dailyCapacity: capNum,
        servingSize: itemForm.servingSize.trim() || undefined,
        calories: itemForm.calories.trim() || undefined,
        startTime: itemForm.startTime || undefined,
        endTime: itemForm.endTime || undefined,
        publicationStatus: itemForm.publicationStatus,
        status: itemForm.status,
        branchName: branch,
      };
      if (editingItem) {
        await updateCanteenMenuItemApi(editingItem.menuItemId, payload);
        addToast('success', 'Menu Updated', `${payload.name} updated.`);
      } else {
        await createCanteenMenuItemApi(payload);
        addToast('success', 'Menu Item Added', `${payload.name} created.`);
      }
      setItemModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      addToast('error', 'Save Failed', err?.message || 'Unable to save menu item.');
    } finally {
      setItemSubmitting(false);
    }
  };

  const handleCatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || catSubmitting) return;

    const errs: Record<string, string> = {};
    if (!catForm.name.trim() || catForm.name.trim().length < 2) {
      errs.name = 'Please enter a category name (at least 2 characters).';
    }
    const orderNum = Number(catForm.displayOrder);
    if (catForm.displayOrder && (Number.isNaN(orderNum) || orderNum < 1)) {
      errs.displayOrder = 'Display order must be 1 or greater.';
    }
    if (catForm.description.trim().length > 250) {
      errs.description = 'Description cannot exceed 250 characters.';
    }

    if (Object.keys(errs).length > 0) {
      setCatErrors(errs);
      return;
    }

    try {
      setCatSubmitting(true);
      const payload = {
        name: catForm.name.trim(),
        description: catForm.description.trim() || undefined,
        displayOrder: orderNum || 1,
        status: catForm.status,
        branchName: branch,
      };
      if (editingCat) {
        await updateCanteenCategoryApi(editingCat.categoryId, payload);
        addToast('success', 'Category Updated', `${payload.name} saved.`);
      } else {
        await createCanteenCategoryApi(payload);
        addToast('success', 'Category Created', `${payload.name} added.`);
      }
      setCatModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      addToast('error', 'Save Failed', err?.message || 'Unable to save category.');
    } finally {
      setCatSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${CANTEEN_UI.panel} space-y-3`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className={CANTEEN_UI.subTabBar}>
            <button type="button" onClick={() => setSubTab('items')} className={CANTEEN_UI.subTabBtn(subTab === 'items')}>
              <UtensilsCrossed className="w-3.5 h-3.5" />
              Menu Items ({menuItems.length})
            </button>
            <button type="button" onClick={() => setSubTab('categories')} className={CANTEEN_UI.subTabBtn(subTab === 'categories')}>
              <Layers className="w-3.5 h-3.5" />
              Categories ({categories.length})
            </button>
          </div>

          {!isReadOnly && (
            <div className="flex flex-wrap items-center gap-2">
              {subTab === 'items' ? (
                <>
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={async () => {
                      try {
                        setResetBusy(true);
                        await resetCanteenMenuCapacityApi(selectedOutletId !== 'ALL' ? Number(selectedOutletId) : undefined);
                        addToast('success', 'Capacity Reset', 'All daily menu capacities restored.');
                        await onRefresh();
                      } finally {
                        setResetBusy(false);
                      }
                    }}
                    className={CANTEEN_UI.btnSecondary}
                  >
                    {resetBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                    Reset Daily Capacity
                  </button>
                  <button type="button" onClick={openAddItem} className={CANTEEN_UI.btnPrimary}>
                    <Plus className="w-3.5 h-3.5" />
                    Add Menu Item
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCat(null);
                    setCatErrors({});
                    setCatForm({ name: '', description: '', displayOrder: String(categories.length + 1), status: 'Active' });
                    setCatModalOpen(true);
                  }}
                  className={CANTEEN_UI.btnPrimary}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Category
                </button>
              )}
            </div>
          )}
        </div>

        {subTab === 'items' && (
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="w-full sm:w-80">
              <div className="relative">
                <Search
                  className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
                    searchError ? 'text-rose-500' : 'text-slate-400'
                  }`}
                />
                <input
                  type="text"
                  data-skip-global-validation="true"
                  data-search-input="true"
                  maxLength={55}
                  value={search}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearch(val);
                    setSearchError(validateCanteenSearchInput(val));
                  }}
                  onBlur={() => setSearchError(validateCanteenSearchInput(search))}
                  aria-invalid={Boolean(searchError)}
                  placeholder="Search food or code..."
                  className={`${CANTEEN_UI.searchInput} h-[38px] pr-8 ${searchError ? CANTEEN_UI.inputError : ''}`}
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearch('');
                      setSearchError('');
                    }}
                    className="p-0.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {searchError && (
                <p className={`${CANTEEN_UI.fieldError} flex items-center gap-1.5 mt-1.5`}>
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{searchError}</span>
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
              <select
                aria-label="Filter by food type"
                value={foodTypeFilter}
                onChange={(e) => setFoodTypeFilter(e.target.value)}
                className={`${CANTEEN_UI.filterSelect} w-full sm:w-auto min-w-[140px] h-[38px]`}
              >
                <option value="ALL">All Types</option>
                <option value="Veg">Veg</option>
                <option value="Non-Veg">Non-Veg</option>
                <option value="Egg">Egg</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {subTab === 'items' ? (
        <div className={CANTEEN_UI.tableWrapper}>
          <div className="overflow-x-auto">
            <table className={CANTEEN_UI.table}>
              <thead>
                <tr className={CANTEEN_UI.theadTr}>
                  <th className={CANTEEN_UI.th}>Item</th>
                  <th className={CANTEEN_UI.th}>Category / Outlet</th>
                  <th className={CANTEEN_UI.th}>Type</th>
                  <th className={CANTEEN_UI.th}>Price</th>
                  <th className={CANTEEN_UI.th}>Daily Capacity</th>
                  <th className={CANTEEN_UI.th}>Status</th>
                  {!isReadOnly && <th className={`${CANTEEN_UI.th} text-right`}>Actions</th>}
                </tr>
              </thead>
              <tbody className={CANTEEN_UI.tbody}>
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={isReadOnly ? 6 : 7} className="py-8 text-center text-slate-400">
                      No menu items configured yet.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((m) => (
                    <tr key={m.menuItemId} className={CANTEEN_UI.tr}>
                      <td className={CANTEEN_UI.td}>
                        <div className="font-bold text-slate-900 dark:text-white">{m.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{m.code}</div>
                      </td>
                      <td className={CANTEEN_UI.td}>
                        <div className="font-semibold">{m.categoryName || '—'}</div>
                        <div className="text-[11px] text-slate-500">{m.outletName || '—'}</div>
                      </td>
                      <td className={CANTEEN_UI.td}>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                          m.foodType === 'Veg'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : m.foodType === 'Egg'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}>
                          {m.foodType}
                        </span>
                      </td>
                      <td className={`${CANTEEN_UI.td} font-black`}>{formatInr(m.price)}</td>
                      <td className={CANTEEN_UI.td}>
                        <div className="font-bold">
                          {m.remainingCapacity} / {m.dailyCapacity}
                        </div>
                        <div className="w-24 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden mt-1">
                          <div
                            className="h-full bg-sky-500"
                            style={{ width: `${Math.min(100, m.dailyCapacity > 0 ? (m.remainingCapacity / m.dailyCapacity) * 100 : 0)}%` }}
                          />
                        </div>
                      </td>
                      <td className={CANTEEN_UI.td}>
                        <div className="flex flex-wrap gap-1">
                          <span className={`${CANTEEN_UI.badgeBase} ${getStockStatusBadgeClass(m.status)}`}>{m.status}</span>
                          <span className={`${CANTEEN_UI.badgeBase} bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800`}>
                            {m.publicationStatus}
                          </span>
                        </div>
                      </td>
                      {!isReadOnly && (
                        <td className={`${CANTEEN_UI.td} text-right`}>
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                await toggleCanteenMenuStatusApi(m.menuItemId);
                                await onRefresh();
                              }}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[10.5px] font-bold cursor-pointer"
                            >
                              {m.status === 'Active' ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await toggleCanteenMenuPublishApi(m.menuItemId);
                                await onRefresh();
                              }}
                              className="px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 text-[10.5px] font-bold cursor-pointer"
                            >
                              {m.publicationStatus === 'Published' ? 'Unpublish' : 'Publish'}
                            </button>
                            <button type="button" onClick={() => openEditItem(m)} className={CANTEEN_UI.iconBtnEdit}>
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteCanteenMenuItemApi(m.menuItemId);
                                addToast('success', 'Item Removed', `${m.name} deleted.`);
                                await onRefresh();
                              }}
                              className={CANTEEN_UI.iconBtnDelete}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className={CANTEEN_UI.tableWrapper}>
          <div className="overflow-x-auto">
            <table className={CANTEEN_UI.table}>
              <thead>
                <tr className={CANTEEN_UI.theadTr}>
                  <th className={CANTEEN_UI.th}>Order</th>
                  <th className={CANTEEN_UI.th}>Category Name (KDS Station)</th>
                  <th className={CANTEEN_UI.th}>Description</th>
                  <th className={CANTEEN_UI.th}>Status</th>
                  {!isReadOnly && <th className={`${CANTEEN_UI.th} text-right`}>Actions</th>}
                </tr>
              </thead>
              <tbody className={CANTEEN_UI.tbody}>
                {categories.length === 0 ? (
                  <tr>
                    <td colSpan={isReadOnly ? 4 : 5} className="py-8 text-center text-slate-400">
                      No categories configured yet.
                    </td>
                  </tr>
                ) : (
                  categories.map((c) => (
                    <tr key={c.categoryId} className={CANTEEN_UI.tr}>
                      <td className={`${CANTEEN_UI.td} font-bold`}>#{c.displayOrder}</td>
                      <td className={`${CANTEEN_UI.td} font-extrabold text-slate-900 dark:text-white`}>{c.name}</td>
                      <td className={CANTEEN_UI.td}>{c.description || '—'}</td>
                      <td className={CANTEEN_UI.td}>
                        <span className={`${CANTEEN_UI.badgeBase} ${getStockStatusBadgeClass(c.status)}`}>{c.status}</span>
                      </td>
                      {!isReadOnly && (
                        <td className={`${CANTEEN_UI.td} text-right`}>
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await toggleCanteenCategoryStatusApi(c.categoryId);
                                await onRefresh();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold cursor-pointer"
                            >
                              {c.status === 'Active' ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCat(c);
                                setCatForm({
                                  name: c.name,
                                  description: c.description || '',
                                  displayOrder: String(c.displayOrder),
                                  status: c.status,
                                });
                                setCatModalOpen(true);
                              }}
                              className={CANTEEN_UI.iconBtnEdit}
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await deleteCanteenCategoryApi(c.categoryId);
                                  addToast('success', 'Category Deleted', `${c.name} deleted.`);
                                  await onRefresh();
                                } catch (err: any) {
                                  addToast('error', 'Cannot Delete', err?.message || 'Category is in use.');
                                }
                              }}
                              className={CANTEEN_UI.iconBtnDelete}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Menu Item Modal */}
      {itemModalOpen && !isReadOnly && (
        <div className={CANTEEN_UI.modalBackdrop} onClick={() => !itemSubmitting && setItemModalOpen(false)}>
          <div className={`${CANTEEN_UI.modalBox} max-w-xl`} onClick={(e) => e.stopPropagation()}>
            <div className={CANTEEN_UI.modalHeader}>
              <div>
                <h3 className={CANTEEN_UI.modalTitle}>{editingItem ? 'Edit Menu Item' : 'Add Menu Item'}</h3>
                <p className={CANTEEN_UI.modalSubtitle}>Configure pricing, dietary tag & daily capacity.</p>
              </div>
              <button type="button" disabled={itemSubmitting} onClick={() => setItemModalOpen(false)} className={CANTEEN_UI.modalCloseBtn}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form noValidate onSubmit={handleItemSubmit} className={CANTEEN_UI.modalBody}>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={CANTEEN_UI.label}>Outlet <span className="text-red-500">*</span></label>
                  <select
                    value={itemForm.outletId}
                    onChange={(e) => {
                      setItemForm({ ...itemForm, outletId: e.target.value });
                      setItemErrors((p) => ({ ...p, outletId: '' }));
                    }}
                    className={`${CANTEEN_UI.select} ${itemErrors.outletId ? CANTEEN_UI.inputError : ''}`}
                  >
                    <option value="">Select Outlet</option>
                    {outlets.map((o) => <option key={o.outletId} value={o.outletId}>{o.name}</option>)}
                  </select>
                  {itemErrors.outletId && <p className={CANTEEN_UI.fieldError}>{itemErrors.outletId}</p>}
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Category / Station <span className="text-red-500">*</span></label>
                  <select
                    value={itemForm.categoryId}
                    onChange={(e) => {
                      setItemForm({ ...itemForm, categoryId: e.target.value });
                      setItemErrors((p) => ({ ...p, categoryId: '' }));
                    }}
                    className={`${CANTEEN_UI.select} ${itemErrors.categoryId ? CANTEEN_UI.inputError : ''}`}
                  >
                    <option value="">Select Category</option>
                    {categories.map((c) => <option key={c.categoryId} value={c.categoryId}>{c.name}</option>)}
                  </select>
                  {itemErrors.categoryId && <p className={CANTEEN_UI.fieldError}>{itemErrors.categoryId}</p>}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={CANTEEN_UI.label}>Item Name <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={itemForm.name}
                    onChange={(e) => {
                      setItemForm({ ...itemForm, name: e.target.value });
                      setItemErrors((p) => ({ ...p, name: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${itemErrors.name ? CANTEEN_UI.inputError : ''}`}
                    placeholder="e.g., Masala Dosa"
                  />
                  {itemErrors.name && <p className={CANTEEN_UI.fieldError}>{itemErrors.name}</p>}
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Food Type <span className="text-red-500">*</span></label>
                  <select
                    value={itemForm.foodType}
                    onChange={(e) => {
                      setItemForm({ ...itemForm, foodType: e.target.value });
                      setItemErrors((p) => ({ ...p, foodType: '' }));
                    }}
                    className={`${CANTEEN_UI.select} ${itemErrors.foodType ? CANTEEN_UI.inputError : ''}`}
                  >
                    <option value="">Select Food Type</option>
                    <option value="Veg">Veg</option>
                    <option value="Non-Veg">Non-Veg</option>
                    <option value="Egg">Egg</option>
                  </select>
                  {itemErrors.foodType && <p className={CANTEEN_UI.fieldError}>{itemErrors.foodType}</p>}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={CANTEEN_UI.label}>Price (₹) <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={itemForm.price}
                    onChange={(e) => {
                      setItemForm({ ...itemForm, price: e.target.value });
                      setItemErrors((p) => ({ ...p, price: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${itemErrors.price ? CANTEEN_UI.inputError : ''}`}
                  />
                  {itemErrors.price && <p className={CANTEEN_UI.fieldError}>{itemErrors.price}</p>}
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Daily Capacity <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    min="1"
                    value={itemForm.dailyCapacity}
                    onChange={(e) => {
                      setItemForm({ ...itemForm, dailyCapacity: e.target.value });
                      setItemErrors((p) => ({ ...p, dailyCapacity: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${itemErrors.dailyCapacity ? CANTEEN_UI.inputError : ''}`}
                  />
                  {itemErrors.dailyCapacity && <p className={CANTEEN_UI.fieldError}>{itemErrors.dailyCapacity}</p>}
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Item Code</label>
                  <input
                    type="text"
                    value={itemForm.code}
                    onChange={(e) => {
                      setItemForm({ ...itemForm, code: e.target.value });
                      setItemErrors((p) => ({ ...p, code: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${itemErrors.code ? CANTEEN_UI.inputError : ''}`}
                    placeholder="Auto if blank"
                  />
                  {itemErrors.code && <p className={CANTEEN_UI.fieldError}>{itemErrors.code}</p>}
                </div>
              </div>

              <div>
                <label className={CANTEEN_UI.label}>Description</label>
                <textarea
                  rows={2}
                  value={itemForm.description}
                  onChange={(e) => {
                    setItemForm({ ...itemForm, description: e.target.value });
                    setItemErrors((p) => ({ ...p, description: '' }));
                  }}
                  className={`${CANTEEN_UI.input} ${itemErrors.description ? CANTEEN_UI.inputError : ''}`}
                />
                {itemErrors.description && <p className={CANTEEN_UI.fieldError}>{itemErrors.description}</p>}
              </div>

              <div className={CANTEEN_UI.modalFooter}>
                <button type="button" disabled={itemSubmitting} onClick={() => setItemModalOpen(false)} className={CANTEEN_UI.btnSecondary}>
                  Cancel
                </button>
                <button type="submit" disabled={itemSubmitting} className={CANTEEN_UI.btnPrimary}>
                  {itemSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {itemSubmitting ? 'Saving...' : (editingItem ? 'Save Changes' : 'Create Menu Item')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {catModalOpen && !isReadOnly && (
        <div className={CANTEEN_UI.modalBackdrop} onClick={() => !catSubmitting && setCatModalOpen(false)}>
          <div className={`${CANTEEN_UI.modalBox} max-w-md`} onClick={(e) => e.stopPropagation()}>
            <div className={CANTEEN_UI.modalHeader}>
              <div>
                <h3 className={CANTEEN_UI.modalTitle}>{editingCat ? 'Edit Category' : 'Add Category'}</h3>
                <p className={CANTEEN_UI.modalSubtitle}>Categories also define KDS Kitchen Prep Stations.</p>
              </div>
              <button type="button" disabled={catSubmitting} onClick={() => setCatModalOpen(false)} className={CANTEEN_UI.modalCloseBtn}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form noValidate onSubmit={handleCatSubmit} className={CANTEEN_UI.modalBody}>
              <div>
                <label className={CANTEEN_UI.label}>Category Name <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={catForm.name}
                  onChange={(e) => {
                    setCatForm({ ...catForm, name: e.target.value });
                    setCatErrors((p) => ({ ...p, name: '' }));
                  }}
                  className={`${CANTEEN_UI.input} ${catErrors.name ? CANTEEN_UI.inputError : ''}`}
                  placeholder="e.g., South Indian, Beverages"
                />
                {catErrors.name && <p className={CANTEEN_UI.fieldError}>{catErrors.name}</p>}
              </div>
              <div>
                <label className={CANTEEN_UI.label}>Display Order</label>
                <input
                  type="number"
                  min="1"
                  value={catForm.displayOrder}
                  onChange={(e) => {
                    setCatForm({ ...catForm, displayOrder: e.target.value });
                    setCatErrors((p) => ({ ...p, displayOrder: '' }));
                  }}
                  className={`${CANTEEN_UI.input} ${catErrors.displayOrder ? CANTEEN_UI.inputError : ''}`}
                />
                {catErrors.displayOrder && <p className={CANTEEN_UI.fieldError}>{catErrors.displayOrder}</p>}
              </div>
              <div>
                <label className={CANTEEN_UI.label}>Description</label>
                <textarea
                  rows={2}
                  value={catForm.description}
                  onChange={(e) => {
                    setCatForm({ ...catForm, description: e.target.value });
                    setCatErrors((p) => ({ ...p, description: '' }));
                  }}
                  className={`${CANTEEN_UI.input} ${catErrors.description ? CANTEEN_UI.inputError : ''}`}
                />
                {catErrors.description && <p className={CANTEEN_UI.fieldError}>{catErrors.description}</p>}
              </div>
              <div className={CANTEEN_UI.modalFooter}>
                <button type="button" disabled={catSubmitting} onClick={() => setCatModalOpen(false)} className={CANTEEN_UI.btnSecondary}>Cancel</button>
                <button type="submit" disabled={catSubmitting} className={CANTEEN_UI.btnPrimary}>
                  {catSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {catSubmitting ? 'Saving...' : (editingCat ? 'Save Changes' : 'Create Category')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
