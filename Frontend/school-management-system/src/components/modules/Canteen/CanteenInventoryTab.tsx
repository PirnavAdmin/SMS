import React, { useMemo, useState } from 'react';
import {
  Boxes, AlertTriangle, Send, History, Plus, Edit, Loader2, X, CheckCircle2, XCircle, Trash2
} from 'lucide-react';
import {
  CanteenInventoryItemDto,
  CanteenOutletDto,
  CanteenStockMovementDto,
  CanteenStockRequestDto,
  createCanteenInventoryItemApi,
  createCanteenStockRequestApi,
  deleteCanteenStockRequestApi,
  dispatchCanteenStockRequestApi,
  receiveCanteenStockRequestApi,
  recordCanteenStockMovementApi,
  rejectCanteenStockRequestApi,
  updateCanteenInventoryItemApi,
} from '../../../api/canteen';
import { useToast } from '../../../context/ToastContext';
import { CANTEEN_UI, formatIstDateTime, getStockStatusBadgeClass, validateCanteenSearchInput } from './canteenStyles';

interface CanteenInventoryTabProps {
  initialSection?: 'stock' | 'expiry' | 'requests' | 'ledger';
  inventory: CanteenInventoryItemDto[];
  batches: any[];
  ledger: CanteenStockMovementDto[];
  stockRequests: CanteenStockRequestDto[];
  outlets: CanteenOutletDto[];
  selectedOutletId: string;
  branch?: string;
  isReadOnly: boolean;
  onRefresh: () => Promise<void>;
}

export const CanteenInventoryTab: React.FC<CanteenInventoryTabProps> = ({
  initialSection = 'stock',
  inventory,
  batches,
  ledger,
  stockRequests,
  outlets,
  selectedOutletId: _selectedOutletId,
  branch,
  isReadOnly,
  onRefresh,
}) => {
  const { addToast } = useToast();
  const [section, setSection] = useState<'stock' | 'expiry' | 'requests' | 'ledger'>(initialSection);
  const [search, setSearch] = useState('');
  const [searchError, setSearchError] = useState('');
  const [movFilter, setMovFilter] = useState('ALL');

  // Add/Edit Item Modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CanteenInventoryItemDto | null>(null);
  const [itemBusy, setItemBusy] = useState(false);
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});
  const [itemForm, setItemForm] = useState({
    outletId: '',
    ingredientName: '',
    category: '',
    availableQuantity: '',
    unit: '',
    reorderLevel: '',
    costPerUnit: '',
    batchNumber: '',
    expiryDate: '',
    supplierName: '',
  });

  // Usage / Wastage Modal
  const [usageTarget, setUsageTarget] = useState<CanteenInventoryItemDto | null>(null);
  const [usageType, setUsageType] = useState<'Stock Out' | 'Wastage'>('Stock Out');
  const [usageQty, setUsageQty] = useState('');
  const [usageReason, setUsageReason] = useState('');
  const [usageBusy, setUsageBusy] = useState(false);
  const [usageErrors, setUsageErrors] = useState<Record<string, string>>({});

  // Stock Requisition Modal
  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [reqBusy, setReqBusy] = useState(false);
  const [reqErrors, setReqErrors] = useState<Record<string, string>>({});
  const [reqForm, setReqForm] = useState({
    outletId: '',
    itemId: '',
    itemName: '',
    category: '',
    requestedQuantity: '',
    unit: '',
    urgency: '',
    notes: '',
  });

  // Confirm Receipt / Action busy state
  const [reqActionId, setReqActionId] = useState<number | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<CanteenStockRequestDto | null>(null);
  const [receiptQty, setReceiptQty] = useState('');
  const [receiptRemarks, setReceiptRemarks] = useState('');
  const [receiptError, setReceiptError] = useState('');

  React.useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const existingCategories = useMemo(
    () => Array.from(new Set(inventory.map((i) => i.category).filter(Boolean))).sort(),
    [inventory]
  );

  const existingUnits = useMemo(
    () => Array.from(new Set(inventory.map((i) => i.unit).filter(Boolean))).sort(),
    [inventory]
  );

  const filteredStock = useMemo(() => {
    if (!search.trim()) return inventory;
    const q = search.trim().toLowerCase();
    return inventory.filter((i) => `${i.ingredientName} ${i.itemCode} ${i.category}`.toLowerCase().includes(q));
  }, [inventory, search]);

  const filteredLedger = useMemo(() => {
    if (movFilter === 'ALL') return ledger;
    return ledger.filter((m) => m.movementType.toLowerCase() === movFilter.toLowerCase());
  }, [ledger, movFilter]);

  const stockStats = useMemo(() => ({
    total: inventory.length,
    healthy: inventory.filter((i) => i.status === 'In Stock').length,
    low: inventory.filter((i) => i.status === 'Low Stock' || i.status === 'Critical').length,
    out: inventory.filter((i) => i.status === 'Out of Stock').length,
  }), [inventory]);

  const expiryStats = useMemo(() => ({
    expired: batches.filter((b) => b.daysToExpiry < 0).length,
    today: batches.filter((b) => b.daysToExpiry === 0).length,
    critical: batches.filter((b) => b.daysToExpiry >= 1 && b.daysToExpiry <= 3).length,
    upcoming: batches.filter((b) => b.daysToExpiry >= 4 && b.daysToExpiry <= 7).length,
  }), [batches]);

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || itemBusy) return;

    const errs: Record<string, string> = {};
    if (!itemForm.outletId) errs.outletId = 'Please select an outlet.';
    if (!itemForm.ingredientName.trim() || itemForm.ingredientName.trim().length < 2) {
      errs.ingredientName = 'Please enter an ingredient name (at least 2 characters).';
    }
    if (!itemForm.category.trim() || itemForm.category.trim().length < 2) {
      errs.category = 'Please enter or select a category.';
    }
    const qtyNum = Number(itemForm.availableQuantity);
    if (itemForm.availableQuantity === '' || Number.isNaN(qtyNum) || qtyNum < 0) {
      errs.availableQuantity = 'Enter a valid quantity (0 or more).';
    }
    if (!itemForm.unit.trim()) {
      errs.unit = 'Please enter a unit (e.g., kg, L, pcs).';
    }
    const reorderNum = Number(itemForm.reorderLevel);
    if (itemForm.reorderLevel === '' || Number.isNaN(reorderNum) || reorderNum < 0) {
      errs.reorderLevel = 'Enter a valid reorder level (0 or more).';
    }
    if (Object.keys(errs).length > 0) {
      setItemErrors(errs);
      return;
    }

    try {
      setItemBusy(true);
      const payload = {
        outletId: Number(itemForm.outletId),
        ingredientName: itemForm.ingredientName.trim(),
        category: itemForm.category.trim(),
        availableQuantity: qtyNum,
        unit: itemForm.unit.trim(),
        reorderLevel: reorderNum,
        costPerUnit: Number(itemForm.costPerUnit) || 0,
        batchNumber: itemForm.batchNumber.trim() || undefined,
        expiryDate: itemForm.expiryDate || undefined,
        supplierName: itemForm.supplierName.trim() || undefined,
        branchName: branch,
      };
      if (editingItem) {
        await updateCanteenInventoryItemApi(editingItem.itemId, payload);
        addToast('success', 'Stock Updated', `${payload.ingredientName} updated.`);
      } else {
        await createCanteenInventoryItemApi(payload);
        addToast('success', 'Ingredient Added', `${payload.ingredientName} added to inventory.`);
      }
      setItemModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      addToast('error', 'Save Failed', err?.message || 'Unable to save inventory item.');
    } finally {
      setItemBusy(false);
    }
  };

  const handleRecordUsage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !usageTarget || usageBusy) return;
    const errs: Record<string, string> = {};
    const qty = Number(usageQty);
    if (!usageQty || Number.isNaN(qty) || qty <= 0) {
      errs.usageQty = 'Enter a quantity greater than 0.';
    } else if (qty > usageTarget.availableQuantity) {
      errs.usageQty = `Cannot exceed available stock (${usageTarget.availableQuantity} ${usageTarget.unit}).`;
    }
    if (!usageReason.trim() || usageReason.trim().length < 3) {
      errs.usageReason = 'Please enter a reason (at least 3 characters).';
    }
    if (Object.keys(errs).length > 0) {
      setUsageErrors(errs);
      return;
    }

    try {
      setUsageBusy(true);
      await recordCanteenStockMovementApi({
        ingredientId: usageTarget.itemId,
        movementType: usageType,
        quantity: qty,
        reason: usageReason.trim(),
      });
      addToast('success', `${usageType} Recorded`, `${qty} ${usageTarget.unit} of ${usageTarget.ingredientName} deducted.`);
      setUsageTarget(null);
      await onRefresh();
    } catch (err: any) {
      addToast('error', 'Failed', err?.message || 'Unable to record movement.');
    } finally {
      setUsageBusy(false);
    }
  };

  const handleSubmitRequisition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || reqBusy) return;

    const errs: Record<string, string> = {};
    const oid = Number(reqForm.outletId);
    if (!reqForm.outletId || !oid) errs.outletId = 'Please select an outlet.';
    if (!reqForm.itemName.trim() || reqForm.itemName.trim().length < 2) {
      errs.itemName = 'Please enter an ingredient name (at least 2 characters).';
    }
    const reqQtyNum = Number(reqForm.requestedQuantity);
    if (!reqForm.requestedQuantity || Number.isNaN(reqQtyNum) || reqQtyNum <= 0) {
      errs.requestedQuantity = 'Enter a quantity greater than 0.';
    }
    if (!reqForm.unit.trim()) {
      errs.unit = 'Please enter a unit.';
    }
    if (!reqForm.urgency) {
      errs.urgency = 'Please select urgency level.';
    }
    if (Object.keys(errs).length > 0) {
      setReqErrors(errs);
      return;
    }

    try {
      setReqBusy(true);
      await createCanteenStockRequestApi({
        outletId: oid,
        itemId: reqForm.itemId ? Number(reqForm.itemId) : undefined,
        itemName: reqForm.itemName.trim(),
        category: reqForm.category,
        requestedQuantity: reqQtyNum,
        unit: reqForm.unit.trim(),
        urgency: reqForm.urgency,
        notes: reqForm.notes.trim() || undefined,
        branchName: branch,
      });
      addToast('success', 'Requisition Submitted', `${reqForm.itemName} requested.`);
      setReqModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      addToast('error', 'Request Failed', err?.message || 'Unable to submit stock requisition.');
    } finally {
      setReqBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <div className={`${CANTEEN_UI.panel} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
        <div className={CANTEEN_UI.subTabBar}>
          <button type="button" onClick={() => setSection('stock')} className={CANTEEN_UI.subTabBtn(section === 'stock')}>
            <Boxes className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Kitchen Stock ({inventory.length})
          </button>
          <button type="button" onClick={() => setSection('expiry')} className={CANTEEN_UI.subTabBtn(section === 'expiry')}>
            <AlertTriangle className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Expiry Tracking ({batches.length})
          </button>
          <button type="button" onClick={() => setSection('requests')} className={CANTEEN_UI.subTabBtn(section === 'requests')}>
            <Send className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Stock Requisitions ({stockRequests.length})
          </button>
          <button type="button" onClick={() => setSection('ledger')} className={CANTEEN_UI.subTabBtn(section === 'ledger')}>
            <History className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Stock Ledger ({ledger.length})
          </button>
        </div>

        {!isReadOnly && (
          <div className="flex items-center gap-2">
            {section === 'stock' && (
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setItemErrors({});
                  setItemForm({
                    outletId: '',
                    ingredientName: '',
                    category: '',
                    availableQuantity: '',
                    unit: '',
                    reorderLevel: '',
                    costPerUnit: '',
                    batchNumber: '',
                    expiryDate: '',
                    supplierName: '',
                  });
                  setItemModalOpen(true);
                }}
                className={CANTEEN_UI.btnPrimary}
              >
                <Plus className="w-3.5 h-3.5" />
                Add Ingredient
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setReqErrors({});
                setReqForm({
                  outletId: '',
                  itemId: '',
                  itemName: '',
                  category: '',
                  requestedQuantity: '',
                  unit: '',
                  urgency: '',
                  notes: '',
                });
                setReqModalOpen(true);
              }}
              className={section === 'requests' ? CANTEEN_UI.btnPrimary : CANTEEN_UI.btnSecondary}
            >
              <Send className="w-3.5 h-3.5" />
              Request Stock
            </button>
          </div>
        )}
      </div>

      {/* SECTION 1: KITCHEN STOCK */}
      {section === 'stock' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Total Ingredients', val: stockStats.total },
              { label: 'Healthy Stock', val: stockStats.healthy },
              { label: 'Low / Critical', val: stockStats.low },
              { label: 'Out of Stock', val: stockStats.out },
            ].map((c) => (
              <div key={c.label} className={CANTEEN_UI.panel}>
                <p className="text-[10.5px] font-bold uppercase text-slate-500">{c.label}</p>
                <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5">{c.val}</p>
              </div>
            ))}
          </div>

          <div className={CANTEEN_UI.tableWrapper}>
            <div className="p-3 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="w-full max-w-xs">
                <input
                  type="text"
                  data-skip-global-validation="true"
                  value={search}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearch(val);
                    setSearchError(validateCanteenSearchInput(val));
                  }}
                  placeholder="Search ingredient, code, or category..."
                  className={`${CANTEEN_UI.input} ${searchError ? CANTEEN_UI.inputError : ''}`}
                />
                {searchError && <p className={CANTEEN_UI.fieldError}>{searchError}</p>}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className={CANTEEN_UI.table}>
                <thead>
                  <tr className={CANTEEN_UI.theadTr}>
                    <th className={CANTEEN_UI.th}>Ingredient</th>
                    <th className={CANTEEN_UI.th}>Category</th>
                    <th className={CANTEEN_UI.th}>Available</th>
                    <th className={CANTEEN_UI.th}>Reorder Level</th>
                    <th className={CANTEEN_UI.th}>Batch / Expiry</th>
                    <th className={CANTEEN_UI.th}>Status</th>
                    {!isReadOnly && <th className={`${CANTEEN_UI.th} text-right`}>Actions</th>}
                  </tr>
                </thead>
                <tbody className={CANTEEN_UI.tbody}>
                  {filteredStock.length === 0 ? (
                    <tr><td colSpan={isReadOnly ? 6 : 7} className="py-8 text-center text-slate-400">No kitchen inventory records yet.</td></tr>
                  ) : (
                    filteredStock.map((item) => (
                      <tr key={item.itemId} className={CANTEEN_UI.tr}>
                        <td className={CANTEEN_UI.td}>
                          <div className="font-extrabold text-slate-900 dark:text-white">{item.ingredientName}</div>
                          <div className="text-[11px] font-mono text-slate-400">{item.itemCode}</div>
                        </td>
                        <td className={CANTEEN_UI.td}>{item.category}</td>
                        <td className={`${CANTEEN_UI.td} font-black`}>{item.availableQuantity} {item.unit}</td>
                        <td className={CANTEEN_UI.td}>{item.reorderLevel} {item.unit}</td>
                        <td className={CANTEEN_UI.td}>
                          <div>{item.batchNumber || '—'}</div>
                          <div className="text-[11px] text-slate-400">
                            {item.expiryDate ? new Date(item.expiryDate).toLocaleDateString('en-IN') : 'No expiry'}
                          </div>
                        </td>
                        <td className={CANTEEN_UI.td}>
                          <span className={`${CANTEEN_UI.badgeBase} ${getStockStatusBadgeClass(item.status)}`}>{item.status}</span>
                        </td>
                        {!isReadOnly && (
                          <td className={`${CANTEEN_UI.td} text-right`}>
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setUsageTarget(item);
                                  setUsageType('Stock Out');
                                  setUsageQty('');
                                  setUsageReason('');
                                }}
                                className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer"
                              >
                                Use / Waste
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReqErrors({});
                                  setReqForm({
                                    outletId: String(item.outletId || ''),
                                    itemId: String(item.itemId),
                                    itemName: item.ingredientName,
                                    category: item.category,
                                    requestedQuantity: String(item.reorderLevel || ''),
                                    unit: item.unit,
                                    urgency: '',
                                    notes: '',
                                  });
                                  setReqModalOpen(true);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[11px] font-bold cursor-pointer"
                              >
                                Request
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingItem(item);
                                  setItemErrors({});
                                  setItemForm({
                                    outletId: String(item.outletId || ''),
                                    ingredientName: item.ingredientName,
                                    category: item.category,
                                    availableQuantity: String(item.availableQuantity),
                                    unit: item.unit,
                                    reorderLevel: String(item.reorderLevel),
                                    costPerUnit: String(item.costPerUnit),
                                    batchNumber: item.batchNumber || '',
                                    expiryDate: item.expiryDate ? item.expiryDate.split('T')[0] : '',
                                    supplierName: item.supplierName || '',
                                  });
                                  setItemModalOpen(true);
                                }}
                                className={CANTEEN_UI.iconBtnEdit}
                              >
                                <Edit className="w-3.5 h-3.5" />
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
        </>
      )}

      {/* SECTION 2: EXPIRY TRACKING */}
      {section === 'expiry' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Expired', val: expiryStats.expired },
              { label: 'Expiring Today', val: expiryStats.today },
              { label: 'Critical (1-3d)', val: expiryStats.critical },
              { label: 'Upcoming (4-7d)', val: expiryStats.upcoming },
            ].map((c) => (
              <div key={c.label} className={CANTEEN_UI.panel}>
                <p className="text-[10.5px] font-bold uppercase text-slate-500">{c.label}</p>
                <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5">{c.val}</p>
              </div>
            ))}
          </div>

          <div className={CANTEEN_UI.tableWrapper}>
            <div className="overflow-x-auto">
              <table className={CANTEEN_UI.table}>
                <thead>
                  <tr className={CANTEEN_UI.theadTr}>
                    <th className={CANTEEN_UI.th}>Ingredient & Batch</th>
                    <th className={CANTEEN_UI.th}>Stock Remaining</th>
                    <th className={CANTEEN_UI.th}>Expiry Date</th>
                    <th className={CANTEEN_UI.th}>Window</th>
                    {!isReadOnly && <th className={`${CANTEEN_UI.th} text-right`}>Actions</th>}
                  </tr>
                </thead>
                <tbody className={CANTEEN_UI.tbody}>
                  {batches.length === 0 ? (
                    <tr><td colSpan={isReadOnly ? 4 : 5} className="py-8 text-center text-slate-400">No expiring batches within 14 days.</td></tr>
                  ) : (
                    batches.map((b) => {
                      const label = b.daysToExpiry < 0 ? 'Expired' : b.daysToExpiry === 0 ? 'Expires Today' : `${b.daysToExpiry}d left`;
                      return (
                        <tr key={b.itemId} className={CANTEEN_UI.tr}>
                          <td className={CANTEEN_UI.td}>
                            <div className="font-bold text-slate-900 dark:text-white">{b.ingredientName}</div>
                            <div className="text-[11px] font-mono text-slate-400">Batch: {b.batchNumber || '—'}</div>
                          </td>
                          <td className={`${CANTEEN_UI.td} font-bold`}>{b.availableQuantity} {b.unit}</td>
                          <td className={CANTEEN_UI.td}>{new Date(b.expiryDate).toLocaleDateString('en-IN')}</td>
                          <td className={CANTEEN_UI.td}>
                            <span className={`${CANTEEN_UI.badgeBase} ${getStockStatusBadgeClass(b.daysToExpiry <= 1 ? 'Expired' : 'Low Stock')}`}>
                              {label}
                            </span>
                          </td>
                          {!isReadOnly && (
                            <td className={`${CANTEEN_UI.td} text-right`}>
                              <button
                                type="button"
                                onClick={() => {
                                  const match = inventory.find((i) => i.itemId === b.itemId);
                                  if (match) {
                                    setUsageTarget(match);
                                    setUsageType('Wastage');
                                    setUsageQty(String(match.availableQuantity));
                                    setUsageReason('Expired batch disposal');
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer"
                              >
                                Discard Waste
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* SECTION 3: STOCK REQUISITIONS */}
      {section === 'requests' && (
        <div className={CANTEEN_UI.tableWrapper}>
          <div className="overflow-x-auto">
            <table className={CANTEEN_UI.table}>
              <thead>
                <tr className={CANTEEN_UI.theadTr}>
                  <th className={CANTEEN_UI.th}>Req Code</th>
                  <th className={CANTEEN_UI.th}>Ingredient</th>
                  <th className={CANTEEN_UI.th}>Requested / Issued</th>
                  <th className={CANTEEN_UI.th}>Urgency</th>
                  <th className={CANTEEN_UI.th}>Status</th>
                  <th className={CANTEEN_UI.th}>Requested By</th>
                  {!isReadOnly && <th className={`${CANTEEN_UI.th} text-right`}>Actions</th>}
                </tr>
              </thead>
              <tbody className={CANTEEN_UI.tbody}>
                {stockRequests.length === 0 ? (
                  <tr><td colSpan={isReadOnly ? 6 : 7} className="py-8 text-center text-slate-400">No stock requisitions submitted yet.</td></tr>
                ) : (
                  stockRequests.map((req) => {
                    const st = req.status.toLowerCase();
                    const busy = reqActionId === req.requestId;
                    return (
                      <tr key={req.requestId} className={CANTEEN_UI.tr}>
                        <td className={CANTEEN_UI.td}><span className={CANTEEN_UI.codePill}>{req.requestCode}</span></td>
                        <td className={CANTEEN_UI.td}>
                          <div className="font-bold text-slate-900 dark:text-white">{req.itemName}</div>
                          <div className="text-[11px] text-slate-400">{req.category} • {req.outletName}</div>
                        </td>
                        <td className={`${CANTEEN_UI.td} font-bold`}>
                          {req.requestedQuantity} {req.unit}
                          {req.issuedQuantity != null && <div className="text-[11px] text-emerald-600">Issued: {req.issuedQuantity} {req.unit}</div>}
                        </td>
                        <td className={CANTEEN_UI.td}>{req.urgency}</td>
                        <td className={CANTEEN_UI.td}>
                          <span className={`${CANTEEN_UI.badgeBase} ${getStockStatusBadgeClass(req.status)}`}>{req.status}</span>
                        </td>
                        <td className={CANTEEN_UI.td}>{req.requestedBy}</td>
                        {!isReadOnly && (
                          <td className={`${CANTEEN_UI.td} text-right`}>
                            <div className="inline-flex items-center gap-1.5">
                              {st.startsWith('pending') && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      setReqActionId(req.requestId);
                                      try {
                                        await dispatchCanteenStockRequestApi(req.requestId, { issuedQuantity: req.requestedQuantity });
                                        addToast('success', 'Dispatched', `${req.requestCode} marked Dispatched.`);
                                        await onRefresh();
                                      } finally {
                                        setReqActionId(null);
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                  >
                                    Dispatch
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      setReqActionId(req.requestId);
                                      try {
                                        await rejectCanteenStockRequestApi(req.requestId, 'Rejected by supervisor');
                                        addToast('info', 'Rejected', `${req.requestCode} rejected.`);
                                        await onRefresh();
                                      } finally {
                                        setReqActionId(null);
                                      }
                                    }}
                                    className={CANTEEN_UI.iconBtnDelete}
                                    title="Reject"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      setReqActionId(req.requestId);
                                      try {
                                        await deleteCanteenStockRequestApi(req.requestId);
                                        await onRefresh();
                                      } finally {
                                        setReqActionId(null);
                                      }
                                    }}
                                    className={CANTEEN_UI.iconBtnView}
                                    title="Cancel Request"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {(st === 'dispatched' || st === 'pending review') && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setReceiptTarget(req);
                                    setReceiptQty(String(req.issuedQuantity ?? req.requestedQuantity));
                                    setReceiptRemarks('');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  Confirm Receipt
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 4: STOCK LEDGER */}
      {section === 'ledger' && (
        <div className={CANTEEN_UI.tableWrapper}>
          <div className="p-3 border-b border-slate-200/70 dark:border-slate-800 flex items-center gap-2">
            <select value={movFilter} onChange={(e) => setMovFilter(e.target.value)} className={CANTEEN_UI.filterSelect}>
              <option value="ALL">All Movements</option>
              <option value="Stock In">Stock In</option>
              <option value="Stock Out">Stock Out</option>
              <option value="Wastage">Wastage</option>
              <option value="Adjustment">Adjustment</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className={CANTEEN_UI.table}>
              <thead>
                <tr className={CANTEEN_UI.theadTr}>
                  <th className={CANTEEN_UI.th}>Date/Time</th>
                  <th className={CANTEEN_UI.th}>Ingredient</th>
                  <th className={CANTEEN_UI.th}>Type</th>
                  <th className={CANTEEN_UI.th}>Qty / Balance</th>
                  <th className={CANTEEN_UI.th}>Reason / Ref</th>
                  <th className={CANTEEN_UI.th}>By</th>
                </tr>
              </thead>
              <tbody className={CANTEEN_UI.tbody}>
                {filteredLedger.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-slate-400">No ledger movements recorded yet.</td></tr>
                ) : (
                  filteredLedger.map((m) => (
                    <tr key={m.movementId} className={CANTEEN_UI.tr}>
                      <td className={CANTEEN_UI.td}>{formatIstDateTime(m.dateTime)}</td>
                      <td className={`${CANTEEN_UI.td} font-bold`}>{m.ingredientName}</td>
                      <td className={CANTEEN_UI.td}>
                        <span className={`${CANTEEN_UI.badgeBase} ${
                          m.movementType === 'Stock In'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : m.movementType === 'Wastage'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-sky-50 text-sky-700 border-sky-200'
                        }`}>
                          {m.movementType}
                        </span>
                      </td>
                      <td className={CANTEEN_UI.td}>
                        <strong>{m.quantity} {m.unit}</strong> <span className="text-slate-400">(Bal: {m.balanceAfter})</span>
                      </td>
                      <td className={CANTEEN_UI.td}>
                        <div>{m.reason}</div>
                        <div className="text-[10.5px] font-mono text-slate-400">{m.reference || '—'}</div>
                      </td>
                      <td className={CANTEEN_UI.td}>{m.performedBy}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Ingredient Modal */}
      {itemModalOpen && !isReadOnly && (
        <div className={CANTEEN_UI.modalBackdrop} onClick={() => !itemBusy && setItemModalOpen(false)}>
          <div className={`${CANTEEN_UI.modalBox} max-w-lg`} onClick={(e) => e.stopPropagation()}>
            <div className={CANTEEN_UI.modalHeader}>
              <div>
                <h3 className={CANTEEN_UI.modalTitle}>{editingItem ? 'Edit Kitchen Ingredient' : 'Add Kitchen Ingredient'}</h3>
                <p className={CANTEEN_UI.modalSubtitle}>Track available stock, reorder threshold & batch expiry.</p>
              </div>
              <button type="button" disabled={itemBusy} onClick={() => setItemModalOpen(false)} className={CANTEEN_UI.modalCloseBtn}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form noValidate onSubmit={handleSaveItem} className={CANTEEN_UI.modalBody}>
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
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={CANTEEN_UI.label}>Ingredient Name <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={itemForm.ingredientName}
                    onChange={(e) => {
                      setItemForm({ ...itemForm, ingredientName: e.target.value });
                      setItemErrors((p) => ({ ...p, ingredientName: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${itemErrors.ingredientName ? CANTEEN_UI.inputError : ''}`}
                  />
                  {itemErrors.ingredientName && <p className={CANTEEN_UI.fieldError}>{itemErrors.ingredientName}</p>}
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Category <span className="text-red-500">*</span></label>
                  <input
                    list="canteen-inv-categories"
                    type="text"
                    value={itemForm.category}
                    onChange={(e) => {
                      setItemForm({ ...itemForm, category: e.target.value });
                      setItemErrors((p) => ({ ...p, category: '' }));
                    }}
                    placeholder="e.g., Dairy, Spices, Vegetables"
                    className={`${CANTEEN_UI.input} ${itemErrors.category ? CANTEEN_UI.inputError : ''}`}
                  />
                  {itemErrors.category && <p className={CANTEEN_UI.fieldError}>{itemErrors.category}</p>}
                  <datalist id="canteen-inv-categories">
                    {existingCategories.map((c) => <option key={c} value={c} />)}
                  </datalist>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={CANTEEN_UI.label}>Quantity <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={itemForm.availableQuantity}
                    onChange={(e) => {
                      setItemForm({ ...itemForm, availableQuantity: e.target.value });
                      setItemErrors((p) => ({ ...p, availableQuantity: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${itemErrors.availableQuantity ? CANTEEN_UI.inputError : ''}`}
                  />
                  {itemErrors.availableQuantity && <p className={CANTEEN_UI.fieldError}>{itemErrors.availableQuantity}</p>}
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Unit <span className="text-red-500">*</span></label>
                  <input
                    list="canteen-inv-units"
                    type="text"
                    value={itemForm.unit}
                    onChange={(e) => {
                      setItemForm({ ...itemForm, unit: e.target.value });
                      setItemErrors((p) => ({ ...p, unit: '' }));
                    }}
                    placeholder="e.g., kg, L, pcs"
                    className={`${CANTEEN_UI.input} ${itemErrors.unit ? CANTEEN_UI.inputError : ''}`}
                  />
                  {itemErrors.unit && <p className={CANTEEN_UI.fieldError}>{itemErrors.unit}</p>}
                  <datalist id="canteen-inv-units">
                    {existingUnits.map((u) => <option key={u} value={u} />)}
                  </datalist>
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Reorder Level <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={itemForm.reorderLevel}
                    onChange={(e) => {
                      setItemForm({ ...itemForm, reorderLevel: e.target.value });
                      setItemErrors((p) => ({ ...p, reorderLevel: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${itemErrors.reorderLevel ? CANTEEN_UI.inputError : ''}`}
                  />
                  {itemErrors.reorderLevel && <p className={CANTEEN_UI.fieldError}>{itemErrors.reorderLevel}</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={CANTEEN_UI.label}>Batch Number</label>
                  <input type="text" value={itemForm.batchNumber} onChange={(e) => setItemForm({ ...itemForm, batchNumber: e.target.value })} className={CANTEEN_UI.input} />
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Expiry Date</label>
                  <input type="date" value={itemForm.expiryDate} onChange={(e) => setItemForm({ ...itemForm, expiryDate: e.target.value })} className={CANTEEN_UI.input} />
                </div>
              </div>
              <div className={CANTEEN_UI.modalFooter}>
                <button type="button" disabled={itemBusy} onClick={() => setItemModalOpen(false)} className={CANTEEN_UI.btnSecondary}>Cancel</button>
                <button type="submit" disabled={itemBusy} className={CANTEEN_UI.btnPrimary}>
                  {itemBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {itemBusy ? 'Saving...' : 'Save Ingredient'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Log Usage / Wastage Modal */}
      {usageTarget && !isReadOnly && (
        <div className={CANTEEN_UI.modalBackdrop} onClick={() => !usageBusy && setUsageTarget(null)}>
          <div className={`${CANTEEN_UI.modalBox} max-w-md`} onClick={(e) => e.stopPropagation()}>
            <div className={CANTEEN_UI.modalHeader}>
              <div>
                <h3 className={CANTEEN_UI.modalTitle}>Log Kitchen Consumption / Wastage</h3>
                <p className={CANTEEN_UI.modalSubtitle}>{usageTarget.ingredientName} (Available: {usageTarget.availableQuantity} {usageTarget.unit})</p>
              </div>
              <button type="button" disabled={usageBusy} onClick={() => { setUsageTarget(null); setUsageErrors({}); }} className={CANTEEN_UI.modalCloseBtn}><X className="w-4 h-4" /></button>
            </div>
            <form noValidate onSubmit={handleRecordUsage} className={CANTEEN_UI.modalBody}>
              <div className="grid grid-cols-2 gap-2">
                {(['Stock Out', 'Wastage'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setUsageType(t)}
                    className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      usageType === t ? 'btn-glass-primary' : 'btn-glass-secondary'
                    }`}
                  >
                    {t === 'Stock Out' ? 'Kitchen Consumption' : 'Wastage / Spoilage'}
                  </button>
                ))}
              </div>
              <div>
                <label className={CANTEEN_UI.label}>Quantity ({usageTarget.unit}) <span className="text-red-500">*</span></label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={usageTarget.availableQuantity}
                  value={usageQty}
                  onChange={(e) => {
                    setUsageQty(e.target.value);
                    setUsageErrors((p) => ({ ...p, usageQty: '' }));
                  }}
                  className={`${CANTEEN_UI.input} ${usageErrors.usageQty ? CANTEEN_UI.inputError : ''}`}
                />
                {usageErrors.usageQty && <p className={CANTEEN_UI.fieldError}>{usageErrors.usageQty}</p>}
                {usageQty && !usageErrors.usageQty && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Remaining balance after deduction: <strong>{Math.max(0, usageTarget.availableQuantity - Number(usageQty)).toFixed(2)} {usageTarget.unit}</strong>
                  </p>
                )}
              </div>
              <div>
                <label className={CANTEEN_UI.label}>Reason <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={usageReason}
                  onChange={(e) => {
                    setUsageReason(e.target.value);
                    setUsageErrors((p) => ({ ...p, usageReason: '' }));
                  }}
                  className={`${CANTEEN_UI.input} ${usageErrors.usageReason ? CANTEEN_UI.inputError : ''}`}
                  placeholder="e.g., Morning breakfast prep"
                />
                {usageErrors.usageReason && <p className={CANTEEN_UI.fieldError}>{usageErrors.usageReason}</p>}
              </div>
              <div className={CANTEEN_UI.modalFooter}>
                <button type="button" disabled={usageBusy} onClick={() => { setUsageTarget(null); setUsageErrors({}); }} className={CANTEEN_UI.btnSecondary}>Cancel</button>
                <button type="submit" disabled={usageBusy} className={CANTEEN_UI.btnPrimary}>
                  {usageBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {usageBusy ? 'Recording...' : 'Confirm Deduction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Submit Stock Requisition Modal */}
      {reqModalOpen && !isReadOnly && (
        <div className={CANTEEN_UI.modalBackdrop} onClick={() => !reqBusy && setReqModalOpen(false)}>
          <div className={`${CANTEEN_UI.modalBox} max-w-md`} onClick={(e) => e.stopPropagation()}>
            <div className={CANTEEN_UI.modalHeader}>
              <div>
                <h3 className={CANTEEN_UI.modalTitle}>Submit Stock Requisition</h3>
                <p className={CANTEEN_UI.modalSubtitle}>Request replenishment for kitchen ingredients.</p>
              </div>
              <button type="button" disabled={reqBusy} onClick={() => setReqModalOpen(false)} className={CANTEEN_UI.modalCloseBtn}><X className="w-4 h-4" /></button>
            </div>
            <form noValidate onSubmit={handleSubmitRequisition} className={CANTEEN_UI.modalBody}>
              <div>
                <label className={CANTEEN_UI.label}>Outlet <span className="text-red-500">*</span></label>
                <select
                  value={reqForm.outletId}
                  onChange={(e) => {
                    setReqForm({ ...reqForm, outletId: e.target.value });
                    setReqErrors((p) => ({ ...p, outletId: '' }));
                  }}
                  className={`${CANTEEN_UI.select} ${reqErrors.outletId ? CANTEEN_UI.inputError : ''}`}
                >
                  <option value="">Select Outlet</option>
                  {outlets.map((o) => <option key={o.outletId} value={o.outletId}>{o.name}</option>)}
                </select>
                {reqErrors.outletId && <p className={CANTEEN_UI.fieldError}>{reqErrors.outletId}</p>}
              </div>
              <div>
                <label className={CANTEEN_UI.label}>Ingredient Name <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={reqForm.itemName}
                  onChange={(e) => {
                    setReqForm({ ...reqForm, itemName: e.target.value });
                    setReqErrors((p) => ({ ...p, itemName: '' }));
                  }}
                  className={`${CANTEEN_UI.input} ${reqErrors.itemName ? CANTEEN_UI.inputError : ''}`}
                  placeholder="e.g., Cooking Oil"
                />
                {reqErrors.itemName && <p className={CANTEEN_UI.fieldError}>{reqErrors.itemName}</p>}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={CANTEEN_UI.label}>Quantity <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.1"
                    value={reqForm.requestedQuantity}
                    onChange={(e) => {
                      setReqForm({ ...reqForm, requestedQuantity: e.target.value });
                      setReqErrors((p) => ({ ...p, requestedQuantity: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${reqErrors.requestedQuantity ? CANTEEN_UI.inputError : ''}`}
                  />
                  {reqErrors.requestedQuantity && <p className={CANTEEN_UI.fieldError}>{reqErrors.requestedQuantity}</p>}
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Unit <span className="text-red-500">*</span></label>
                  <input
                    list="canteen-inv-units"
                    type="text"
                    value={reqForm.unit}
                    onChange={(e) => {
                      setReqForm({ ...reqForm, unit: e.target.value });
                      setReqErrors((p) => ({ ...p, unit: '' }));
                    }}
                    placeholder="e.g., kg, L, pcs"
                    className={`${CANTEEN_UI.input} ${reqErrors.unit ? CANTEEN_UI.inputError : ''}`}
                  />
                  {reqErrors.unit && <p className={CANTEEN_UI.fieldError}>{reqErrors.unit}</p>}
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Urgency <span className="text-red-500">*</span></label>
                  <select
                    value={reqForm.urgency}
                    onChange={(e) => {
                      setReqForm({ ...reqForm, urgency: e.target.value });
                      setReqErrors((p) => ({ ...p, urgency: '' }));
                    }}
                    className={`${CANTEEN_UI.select} ${reqErrors.urgency ? CANTEEN_UI.inputError : ''}`}
                  >
                    <option value="">Select Urgency</option>
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                    <option value="Emergency">Emergency</option>
                  </select>
                  {reqErrors.urgency && <p className={CANTEEN_UI.fieldError}>{reqErrors.urgency}</p>}
                </div>
              </div>
              <div>
                <label className={CANTEEN_UI.label}>Notes</label>
                <textarea rows={2} value={reqForm.notes} onChange={(e) => setReqForm({ ...reqForm, notes: e.target.value })} className={CANTEEN_UI.input} />
              </div>
              <div className={CANTEEN_UI.modalFooter}>
                <button type="button" disabled={reqBusy} onClick={() => setReqModalOpen(false)} className={CANTEEN_UI.btnSecondary}>Cancel</button>
                <button type="submit" disabled={reqBusy} className={CANTEEN_UI.btnPrimary}>
                  {reqBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {reqBusy ? 'Submitting...' : 'Submit Requisition'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Stock Receipt Modal */}
      {receiptTarget && !isReadOnly && (
        <div className={CANTEEN_UI.modalBackdrop} onClick={() => !reqActionId && setReceiptTarget(null)}>
          <div className={`${CANTEEN_UI.modalBox} max-w-md`} onClick={(e) => e.stopPropagation()}>
            <div className={CANTEEN_UI.modalHeader}>
              <div>
                <h3 className={CANTEEN_UI.modalTitle}>Confirm Stock Receipt</h3>
                <p className={CANTEEN_UI.modalSubtitle}>{receiptTarget.requestCode} • {receiptTarget.itemName}</p>
              </div>
              <button type="button" onClick={() => { setReceiptTarget(null); setReceiptError(''); }} className={CANTEEN_UI.modalCloseBtn}><X className="w-4 h-4" /></button>
            </div>
            <div className={CANTEEN_UI.modalBody}>
              <div>
                <label className={CANTEEN_UI.label}>Received Quantity ({receiptTarget.unit}) <span className="text-red-500">*</span></label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={receiptQty}
                  onChange={(e) => {
                    setReceiptQty(e.target.value);
                    setReceiptError('');
                  }}
                  className={`${CANTEEN_UI.input} ${receiptError ? CANTEEN_UI.inputError : ''}`}
                />
                {receiptError && <p className={CANTEEN_UI.fieldError}>{receiptError}</p>}
              </div>
              <div>
                <label className={CANTEEN_UI.label}>Inspection Remarks</label>
                <input type="text" value={receiptRemarks} onChange={(e) => setReceiptRemarks(e.target.value)} className={CANTEEN_UI.input} placeholder="Quality verified & stocked" />
              </div>
            </div>
            <div className={`${CANTEEN_UI.modalFooter} px-5 pb-4`}>
              <button type="button" onClick={() => { setReceiptTarget(null); setReceiptError(''); }} className={CANTEEN_UI.btnSecondary}>Cancel</button>
              <button
                type="button"
                disabled={reqActionId === receiptTarget.requestId}
                onClick={async () => {
                  const num = Number(receiptQty);
                  if (!receiptQty || Number.isNaN(num) || num <= 0) {
                    setReceiptError('Enter a valid received quantity greater than 0.');
                    return;
                  }
                  setReqActionId(receiptTarget.requestId);
                  try {
                    await receiveCanteenStockRequestApi(receiptTarget.requestId, {
                      receivedQuantity: num,
                      remarks: receiptRemarks,
                    });
                    addToast('success', 'Stock Inwarded', `${receiptTarget.itemName} added to kitchen stock.`);
                    setReceiptTarget(null);
                    setReceiptError('');
                    await onRefresh();
                  } finally {
                    setReqActionId(null);
                  }
                }}
                className={CANTEEN_UI.btnPrimary}
              >
                {reqActionId === receiptTarget.requestId && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm & Inward Stock
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
