import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Package, Plus, Search, Edit2, Trash2, AlertTriangle, ArrowUpRight, ArrowDownLeft, History, X
} from 'lucide-react';
import {
  EquipmentTransactionDto,
  SportDisciplineDto,
  SportsCoachDto,
  SportsEquipmentDto,
  createSportsEquipmentApi,
  deleteSportsEquipmentApi,
  fetchEquipmentTransactionsApi,
  fetchSportsEquipmentApi,
  getLocalTodayIso,
  issueSportsEquipmentApi,
  returnSportsEquipmentApi,
  updateSportsEquipmentApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { DateInput } from '../../common/DateInput';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { Badge } from '../../common/Badge';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';
import { SPORTS_UI } from './sportsStyles';

interface SportsEquipmentTabProps {
  disciplines: SportDisciplineDto[];
  coaches: SportsCoachDto[];
  branch: string;
  canManage: boolean;
  onChanged?: () => void;
}

const CONDITIONS = ['Good', 'Damaged', 'Under Repair'] as const;

export const SportsEquipmentTab: React.FC<SportsEquipmentTabProps> = ({
  disciplines,
  coaches,
  branch,
  canManage,
  onChanged,
}) => {
  const { addToast } = useToast();
  const [subTab, setSubTab] = useState<'inventory' | 'transactions'>('inventory');
  const [items, setItems] = useState<SportsEquipmentDto[]>([]);
  const [transactions, setTransactions] = useState<EquipmentTransactionDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [sportFilter, setSportFilter] = useState('');
  const [conditionFilter, setConditionFilter] = useState('All');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SportsEquipmentDto | null>(null);
  const [deletingItem, setDeletingItem] = useState<SportsEquipmentDto | null>(null);

  const [issueItem, setIssueItem] = useState<SportsEquipmentDto | null>(null);
  const [returnTx, setReturnTx] = useState<EquipmentTransactionDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    equipmentName: '',
    equipmentCode: '',
    sportId: '',
    sportCategory: '',
    equipmentType: 'Playing Gear',
    totalQuantity: '10',
    damagedQuantity: '0',
    lostQuantity: '0',
    purchaseDate: getLocalTodayIso(),
    purchaseCost: '0',
    supplierName: '',
    storageLocation: 'Sports Store Room A',
    equipmentCondition: 'Good' as 'Good' | 'Damaged' | 'Under Repair',
    assignedCoachId: '',
    status: 'Active',
  });

  const [issueForm, setIssueForm] = useState({
    quantity: '1',
    coachId: '',
    issuedToName: '',
    issuedDate: getLocalTodayIso(),
    expectedReturnDate: '',
    remarks: '',
  });

  const [returnForm, setReturnForm] = useState({
    returnedQuantity: '1',
    damagedQuantity: '0',
    lostQuantity: '0',
    conditionOnReturn: 'Good' as 'Good' | 'Damaged' | 'Under Repair',
    remarks: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [eqRes, txRes] = await Promise.all([
        fetchSportsEquipmentApi({
          sportId: sportFilter ? Number(sportFilter) : undefined,
          condition: conditionFilter,
          lowStockOnly: lowStockOnly ? true : undefined,
          search,
          branch,
          page,
          pageSize,
        }),
        fetchEquipmentTransactionsApi(),
      ]);
      setItems(Array.isArray(eqRes?.data) ? eqRes.data : []);
      setTotal(Number(eqRes?.total || 0));
      setTransactions(Array.isArray(txRes?.data) ? txRes.data : []);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load equipment inventory.', 'error');
    } finally {
      setLoading(false);
    }
  }, [sportFilter, conditionFilter, lowStockOnly, search, branch, page, addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const lowStockCount = useMemo(
    () => items.filter((i) => i.availableQuantity <= 3).length,
    [items],
  );

  const openCreate = () => {
    setEditingItem(null);
    setFormError(null);
    setForm({
      equipmentName: '',
      equipmentCode: '',
      sportId: '',
      sportCategory: '',
      equipmentType: 'Playing Gear',
      totalQuantity: '10',
      damagedQuantity: '0',
      lostQuantity: '0',
      purchaseDate: getLocalTodayIso(),
      purchaseCost: '0',
      supplierName: '',
      storageLocation: 'Sports Store Room A',
      equipmentCondition: 'Good',
      assignedCoachId: '',
      status: 'Active',
    });
    setIsModalOpen(true);
  };

  const openEdit = (item: SportsEquipmentDto) => {
    setEditingItem(item);
    setFormError(null);
    setForm({
      equipmentName: item.equipmentName,
      equipmentCode: item.equipmentCode,
      sportId: item.sportId ? String(item.sportId) : '',
      sportCategory: item.sportCategory || '',
      equipmentType: item.equipmentType || '',
      totalQuantity: String(item.totalQuantity),
      damagedQuantity: String(item.damagedQuantity),
      lostQuantity: String(item.lostQuantity || 0),
      purchaseDate: item.purchaseDate ? String(item.purchaseDate).split('T')[0] : '',
      purchaseCost: String(item.purchaseCost),
      supplierName: item.supplierName || '',
      storageLocation: item.storageLocation || '',
      equipmentCondition: item.equipmentCondition,
      assignedCoachId: item.assignedCoachId ? String(item.assignedCoachId) : '',
      status: item.status || 'Active',
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.equipmentName.trim() || !form.equipmentCode.trim()) {
      setFormError('Equipment name and equipment code are required.');
      return;
    }

    setSaving(true);
    try {
      const totalQty = Math.max(0, Number(form.totalQuantity) || 0);
      const dmgQty = Math.max(0, Number(form.damagedQuantity) || 0);
      const lostQty = Math.max(0, Number(form.lostQuantity) || 0);
      if (dmgQty + lostQty > totalQty) {
        setFormError('Damaged + Lost quantities cannot exceed Total quantity.');
        setSaving(false);
        return;
      }
      const payload = {
        equipmentName: form.equipmentName.trim(),
        equipmentCode: form.equipmentCode.trim().toUpperCase(),
        sportId: form.sportId ? Number(form.sportId) : null,
        sportCategory: form.sportCategory.trim() || null,
        equipmentType: form.equipmentType.trim() || null,
        totalQuantity: totalQty,
        damagedQuantity: dmgQty,
        lostQuantity: lostQty,
        purchaseDate: form.purchaseDate || null,
        purchaseCost: Number(form.purchaseCost) || 0,
        supplierName: form.supplierName.trim() || null,
        storageLocation: form.storageLocation.trim() || null,
        equipmentCondition: form.equipmentCondition,
        assignedCoachId: form.assignedCoachId ? Number(form.assignedCoachId) : null,
        status: form.status,
        branchName: branch && branch !== 'All Branches' ? branch : undefined,
      };

      if (editingItem) {
        await updateSportsEquipmentApi(editingItem.equipmentId, payload);
        addToast('Equipment updated.', 'success');
      } else {
        await createSportsEquipmentApi(payload);
        addToast('Equipment added to inventory.', 'success');
      }
      setIsModalOpen(false);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save equipment.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingItem) return;
    setSaving(true);
    try {
      await deleteSportsEquipmentApi(deletingItem.equipmentId);
      addToast('Equipment removed.', 'success');
      setDeletingItem(null);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast(err?.message || 'Failed to delete equipment.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openIssueModal = (item: SportsEquipmentDto) => {
    setIssueItem(item);
    setFormError(null);
    setIssueForm({
      quantity: '1',
      coachId: item.assignedCoachId ? String(item.assignedCoachId) : (coaches[0] ? String(coaches[0].coachId) : ''),
      issuedToName: '',
      issuedDate: getLocalTodayIso(),
      expectedReturnDate: '',
      remarks: '',
    });
  };

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueItem) return;
    const qty = Number(issueForm.quantity) || 0;
    if (qty <= 0 || qty > issueItem.availableQuantity) {
      setFormError(`Quantity must be between 1 and ${issueItem.availableQuantity}.`);
      return;
    }

    setSaving(true);
    try {
      await issueSportsEquipmentApi({
        equipmentId: issueItem.equipmentId,
        quantity: qty,
        coachId: issueForm.coachId ? Number(issueForm.coachId) : null,
        issuedToName: issueForm.issuedToName.trim() || null,
        issuedDate: issueForm.issuedDate || undefined,
        expectedReturnDate: issueForm.expectedReturnDate || null,
        remarks: issueForm.remarks.trim() || null,
      });
      addToast(`Issued ${qty} x ${issueItem.equipmentName}.`, 'success');
      setIssueItem(null);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to issue equipment.');
    } finally {
      setSaving(false);
    }
  };

  const openReturnModal = (tx: EquipmentTransactionDto) => {
    const remaining = Math.max(0, tx.quantity - tx.returnedQuantity - tx.damagedQuantity - (tx.lostQuantity || 0));
    setReturnTx(tx);
    setFormError(null);
    setReturnForm({
      returnedQuantity: String(remaining),
      damagedQuantity: '0',
      lostQuantity: '0',
      conditionOnReturn: 'Good',
      remarks: '',
    });
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTx || saving) return;
    setFormError(null);
    const returnedQty = Number(returnForm.returnedQuantity) || 0;
    const damagedQty = Number(returnForm.damagedQuantity) || 0;
    const lostQty = Number(returnForm.lostQuantity) || 0;
    const pendingQty = Math.max(
      0,
      returnTx.quantity - returnTx.returnedQuantity - returnTx.damagedQuantity - (returnTx.lostQuantity || 0),
    );
    if (returnedQty < 0 || damagedQty < 0 || lostQty < 0) {
      setFormError('Quantities cannot be negative.');
      return;
    }
    if (returnedQty + damagedQty + lostQty <= 0) {
      setFormError('Enter at least one returned, damaged, or lost unit.');
      return;
    }
    if (returnedQty + damagedQty + lostQty > pendingQty) {
      setFormError(`Returned + Damaged + Lost (${returnedQty + damagedQty + lostQty}) cannot exceed pending quantity (${pendingQty}).`);
      return;
    }

    setSaving(true);
    try {
      await returnSportsEquipmentApi({
        transactionId: returnTx.transactionId,
        returnedQuantity: returnedQty,
        damagedQuantity: damagedQty,
        lostQuantity: lostQty,
        conditionOnReturn: returnForm.conditionOnReturn,
        remarks: returnForm.remarks.trim() || null,
      });
      addToast('Equipment return recorded.', 'success');
      setReturnTx(null);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to record return.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {lowStockCount > 0 && (
        <div className="glass-card flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/70 text-xs">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{lowStockCount} equipment item(s) have low available stock (3 or fewer units available).</span>
          </div>
          <button
            onClick={() => setLowStockOnly((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer transition-colors"
          >
            {lowStockOnly ? 'Show All' : 'Filter Low Stock'}
          </button>
        </div>
      )}

      <div className={`${SPORTS_UI.panel} flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className={SPORTS_UI.subTabBar}>
            <button
              onClick={() => setSubTab('inventory')}
              className={SPORTS_UI.subTabBtn(subTab === 'inventory')}
            >
              <Package className="w-3.5 h-3.5" /> Inventory ({total})
            </button>
            <button
              onClick={() => setSubTab('transactions')}
              className={SPORTS_UI.subTabBtn(subTab === 'transactions')}
            >
              <History className="w-3.5 h-3.5" /> Issue / Return Log ({transactions.length})
            </button>
          </div>

          {subTab === 'inventory' && (
            <>
              <div className="relative min-w-[190px] flex-1 max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Search gear, code, supplier..."
                  className={SPORTS_UI.searchInput}
                />
              </div>
              <select
                value={sportFilter}
                onChange={(e) => { setSportFilter(e.target.value); setPage(1); }}
                className={SPORTS_UI.filterSelect}
              >
                <option value="">All Sports</option>
                {disciplines.map((d) => (
                  <option key={d.sportId} value={d.sportId}>{d.sportName}</option>
                ))}
              </select>
              <select
                value={conditionFilter}
                onChange={(e) => { setConditionFilter(e.target.value); setPage(1); }}
                className={SPORTS_UI.filterSelect}
              >
                <option value="All">All Conditions</option>
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </>
          )}
        </div>

        {canManage && (
          <button
            onClick={openCreate}
            className={SPORTS_UI.btnPrimary}
          >
            <Plus className="w-4 h-4" /> Add Equipment
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSpinner text="Loading Equipment & Issue History..." />
      ) : subTab === 'inventory' ? (
        items.length === 0 ? (
          <div className={SPORTS_UI.emptyState}>
            <div className={SPORTS_UI.emptyIconBox}>
              <Package className="w-6 h-6" />
            </div>
            <h3 className={SPORTS_UI.emptyTitle}>No Equipment Records</h3>
            <p className={SPORTS_UI.emptyText}>Add sports kits, gear, and track issue/return cycles with coaches.</p>
          </div>
        ) : (
          <>
            <div className={SPORTS_UI.tableWrapper}>
              <div className="overflow-x-auto">
                <table className={SPORTS_UI.table}>
                  <thead>
                    <tr className={SPORTS_UI.theadTr}>
                      <th className={SPORTS_UI.th}>Code</th>
                      <th className={SPORTS_UI.th}>Equipment & Sport</th>
                      <th className={SPORTS_UI.th}>Stock (Avail / Total)</th>
                      <th className={SPORTS_UI.th}>Issued</th>
                      <th className={SPORTS_UI.th}>Damaged / Lost</th>
                      <th className={SPORTS_UI.th}>Condition</th>
                      <th className={SPORTS_UI.th}>Location / Coach</th>
                      {canManage && <th className={`${SPORTS_UI.th} text-right`}>Actions</th>}
                    </tr>
                  </thead>
                  <tbody className={SPORTS_UI.tbody}>
                    {items.map((eq) => {
                      const isLow = eq.availableQuantity <= 3;
                      const issuedQty = eq.issuedQuantity ?? Math.max(0, eq.totalQuantity - eq.availableQuantity - eq.damagedQuantity - (eq.lostQuantity || 0));
                      return (
                        <tr key={eq.equipmentId} className={SPORTS_UI.tr}>
                          <td className={`${SPORTS_UI.td} font-mono font-semibold text-slate-900 dark:text-white`}>{eq.equipmentCode}</td>
                          <td className={SPORTS_UI.td}>
                            <div className="font-bold text-slate-900 dark:text-white">{eq.equipmentName}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">{eq.sportName || eq.sportCategory || 'General'} • {eq.equipmentType || 'Gear'}</div>
                          </td>
                          <td className={SPORTS_UI.td}>
                            <span className={`font-extrabold ${isLow ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                              {eq.availableQuantity}
                            </span>
                            <span className="text-slate-400 font-medium"> / {eq.totalQuantity}</span>
                            {isLow && (
                              <span className="ml-2">
                                <Badge size="sm" variant="warning">Low</Badge>
                              </span>
                            )}
                          </td>
                          <td className={`${SPORTS_UI.td} font-bold text-sky-600 dark:text-sky-400`}>{issuedQty}</td>
                          <td className={SPORTS_UI.td}>
                            <span className="font-bold text-rose-600 dark:text-rose-400">{eq.damagedQuantity} Dmg</span>
                            <span className="text-slate-400"> / </span>
                            <span className="font-bold text-amber-700 dark:text-amber-400">{eq.lostQuantity || 0} Lost</span>
                          </td>
                          <td className={SPORTS_UI.td}>
                            <Badge
                              size="sm"
                              variant={eq.equipmentCondition === 'Good' ? 'success' : eq.equipmentCondition === 'Damaged' ? 'danger' : 'warning'}
                              showDot
                            >
                              {eq.equipmentCondition}
                            </Badge>
                          </td>
                          <td className={SPORTS_UI.td}>
                            <div className="font-semibold text-slate-800 dark:text-slate-200">{eq.storageLocation || 'Store'}</div>
                            {eq.assignedCoachName && <div className="text-[11px] text-slate-400 font-medium">Coach: {eq.assignedCoachName}</div>}
                          </td>
                          {canManage && (
                            <td className={`${SPORTS_UI.td} text-right whitespace-nowrap`}>
                              <div className="inline-flex items-center gap-1">
                                <button
                                  onClick={() => openIssueModal(eq)}
                                  disabled={eq.availableQuantity <= 0}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 hover:bg-sky-100 rounded-xl disabled:opacity-40 cursor-pointer transition-colors"
                                >
                                  <ArrowUpRight className="w-3.5 h-3.5" /> Issue
                                </button>
                                <button onClick={() => openEdit(eq)} className={SPORTS_UI.iconBtnEdit}>
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button onClick={() => setDeletingItem(eq)} className={SPORTS_UI.iconBtnDelete}>
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <Pagination
              currentPage={page}
              totalItems={total}
              itemsPerPage={pageSize}
              onPageChange={setPage}
              label="equipment items"
            />
          </>
        )
      ) : transactions.length === 0 ? (
        <div className={SPORTS_UI.emptyState}>
          <div className={SPORTS_UI.emptyIconBox}>
            <History className="w-6 h-6" />
          </div>
          <h3 className={SPORTS_UI.emptyTitle}>No Transactions Logged</h3>
          <p className={SPORTS_UI.emptyText}>No equipment issue/return transactions logged yet.</p>
        </div>
      ) : (
        <div className={SPORTS_UI.tableWrapper}>
          <div className="overflow-x-auto">
            <table className={SPORTS_UI.table}>
              <thead>
                <tr className={SPORTS_UI.theadTr}>
                  <th className={SPORTS_UI.th}>Tx Code</th>
                  <th className={SPORTS_UI.th}>Equipment</th>
                  <th className={SPORTS_UI.th}>Issued To</th>
                  <th className={SPORTS_UI.th}>Qty (Issued / Ret / Dmg / Lost)</th>
                  <th className={SPORTS_UI.th}>Dates</th>
                  <th className={SPORTS_UI.th}>Status</th>
                  {canManage && <th className={`${SPORTS_UI.th} text-right`}>Return</th>}
                </tr>
              </thead>
              <tbody className={SPORTS_UI.tbody}>
                {transactions.map((tx) => (
                  <tr key={tx.transactionId} className={SPORTS_UI.tr}>
                    <td className={`${SPORTS_UI.td} font-mono font-semibold text-slate-900 dark:text-white`}>{tx.transactionCode}</td>
                    <td className={SPORTS_UI.td}>
                      <div className="font-bold text-slate-900 dark:text-white">{tx.equipmentName}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{tx.equipmentCode}</div>
                    </td>
                    <td className={SPORTS_UI.td}>{tx.coachName || tx.issuedToName || '—'}</td>
                    <td className={SPORTS_UI.td}>
                      <span className="font-bold text-slate-900 dark:text-white">{tx.quantity}</span> / {tx.returnedQuantity} /{' '}
                      <span className="font-semibold text-rose-600 dark:text-rose-400">{tx.damagedQuantity}</span> /{' '}
                      <span className="font-semibold text-amber-700 dark:text-amber-400">{tx.lostQuantity || 0}</span>
                    </td>
                    <td className={SPORTS_UI.td}>
                      <div>Out: {formatToDDMMYYYY(tx.issuedDate)}</div>
                      {tx.returnedDate && <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">In: {formatToDDMMYYYY(tx.returnedDate)}</div>}
                    </td>
                    <td className={SPORTS_UI.td}>
                      <Badge
                        size="sm"
                        variant={tx.status === 'Returned' ? 'success' : tx.status === 'Issued' ? 'info' : 'warning'}
                        showDot
                      >
                        {tx.status}
                      </Badge>
                    </td>
                    {canManage && (
                      <td className={`${SPORTS_UI.td} text-right`}>
                        {tx.status !== 'Returned' && (
                          <button
                            onClick={() => openReturnModal(tx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 rounded-xl cursor-pointer transition-colors"
                          >
                            <ArrowDownLeft className="w-3.5 h-3.5" /> Record Return
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Equipment Modal */}
      {isModalOpen && createPortal(
        <div className={SPORTS_UI.modalBackdrop}>
          <div className={`${SPORTS_UI.modalBox} max-w-2xl`}>
            <div className={SPORTS_UI.modalHeader}>
              <h3 className={SPORTS_UI.modalTitle}>{editingItem ? `Edit ${editingItem.equipmentCode}` : 'Add Sports Equipment'}</h3>
              <button onClick={() => setIsModalOpen(false)} className={SPORTS_UI.modalCloseBtn}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSave} className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
              {formError && <div className={SPORTS_UI.formError}>{formError}</div>}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={SPORTS_UI.label}>Equipment Name <span className="text-rose-500">*</span></label>
                  <input type="text" value={form.equipmentName} onChange={(e) => setForm({ ...form, equipmentName: e.target.value })} className={SPORTS_UI.input} required />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Equipment Code <span className="text-rose-500">*</span></label>
                  <input type="text" value={form.equipmentCode} onChange={(e) => setForm({ ...form, equipmentCode: e.target.value.toUpperCase() })} placeholder="e.g. EQ-CRK-01" className={`${SPORTS_UI.input} font-mono`} required />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Sport</label>
                  <select value={form.sportId} onChange={(e) => setForm({ ...form, sportId: e.target.value })} className={SPORTS_UI.select}>
                    <option value="">General / All Sports</option>
                    {disciplines.map((d) => <option key={d.sportId} value={d.sportId}>{d.sportName}</option>)}
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Equipment Type</label>
                  <input type="text" value={form.equipmentType} onChange={(e) => setForm({ ...form, equipmentType: e.target.value })} placeholder="Playing Gear / Safety / Training" className={SPORTS_UI.input} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Total Quantity</label>
                  <input type="number" min={0} value={form.totalQuantity} onChange={(e) => setForm({ ...form, totalQuantity: e.target.value })} className={SPORTS_UI.input} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Damaged Quantity</label>
                  <input type="number" min={0} value={form.damagedQuantity} onChange={(e) => setForm({ ...form, damagedQuantity: e.target.value })} className={SPORTS_UI.input} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Lost Quantity</label>
                  <input type="number" min={0} value={form.lostQuantity} onChange={(e) => setForm({ ...form, lostQuantity: e.target.value })} className={SPORTS_UI.input} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Purchase Date</label>
                  <DateInput value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} className={`${SPORTS_UI.input} font-mono`} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Purchase Cost</label>
                  <input type="number" min={0} step="0.01" value={form.purchaseCost} onChange={(e) => setForm({ ...form, purchaseCost: e.target.value })} className={SPORTS_UI.input} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Supplier Name</label>
                  <input type="text" value={form.supplierName} onChange={(e) => setForm({ ...form, supplierName: e.target.value })} className={SPORTS_UI.input} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Storage Location</label>
                  <input type="text" value={form.storageLocation} onChange={(e) => setForm({ ...form, storageLocation: e.target.value })} className={SPORTS_UI.input} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Condition</label>
                  <select value={form.equipmentCondition} onChange={(e) => setForm({ ...form, equipmentCondition: e.target.value as any })} className={SPORTS_UI.select}>
                    {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Custodian Coach</label>
                  <select value={form.assignedCoachId} onChange={(e) => setForm({ ...form, assignedCoachId: e.target.value })} className={SPORTS_UI.select}>
                    <option value="">-- Unassigned --</option>
                    {coaches.map((c) => <option key={c.coachId} value={c.coachId}>{c.coachName}</option>)}
                  </select>
                </div>
              </div>
              <div className={SPORTS_UI.modalFooter}>
                <button type="button" onClick={() => setIsModalOpen(false)} className={SPORTS_UI.btnSecondary}>Cancel</button>
                <button type="submit" disabled={saving} className={SPORTS_UI.btnPrimary}>
                  {saving ? 'Saving...' : 'Save Equipment'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      {/* Issue Equipment Modal */}
      {issueItem && createPortal(
        <div className={SPORTS_UI.modalBackdrop}>
          <div className={`${SPORTS_UI.modalBox} max-w-lg`}>
            <div className={SPORTS_UI.modalHeader}>
              <h3 className={SPORTS_UI.modalTitle}>Issue Equipment — {issueItem.equipmentName}</h3>
              <button onClick={() => setIssueItem(null)} className={SPORTS_UI.modalCloseBtn}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleIssueSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
              {formError && <div className={SPORTS_UI.formError}>{formError}</div>}
              <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Available Stock: <strong className="text-emerald-600 dark:text-emerald-400">{issueItem.availableQuantity}</strong> / {issueItem.totalQuantity}</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={SPORTS_UI.label}>Quantity <span className="text-rose-500">*</span></label>
                  <input type="number" min={1} max={issueItem.availableQuantity} value={issueForm.quantity} onChange={(e) => setIssueForm({ ...issueForm, quantity: e.target.value })} className={SPORTS_UI.input} required />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Issue to Coach</label>
                  <select value={issueForm.coachId} onChange={(e) => setIssueForm({ ...issueForm, coachId: e.target.value })} className={SPORTS_UI.select}>
                    <option value="">-- Select Coach --</option>
                    {coaches.map((c) => <option key={c.coachId} value={c.coachId}>{c.coachName}</option>)}
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Issue Date</label>
                  <DateInput value={issueForm.issuedDate} onChange={(e) => setIssueForm({ ...issueForm, issuedDate: e.target.value })} className={`${SPORTS_UI.input} font-mono`} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Expected Return Date</label>
                  <DateInput value={issueForm.expectedReturnDate} onChange={(e) => setIssueForm({ ...issueForm, expectedReturnDate: e.target.value })} className={`${SPORTS_UI.input} font-mono`} />
                </div>
              </div>
              <div>
                <label className={SPORTS_UI.label}>Or Issued To Name (Captain / Staff)</label>
                <input type="text" value={issueForm.issuedToName} onChange={(e) => setIssueForm({ ...issueForm, issuedToName: e.target.value })} className={SPORTS_UI.input} />
              </div>
              <div>
                <label className={SPORTS_UI.label}>Remarks</label>
                <input type="text" value={issueForm.remarks} onChange={(e) => setIssueForm({ ...issueForm, remarks: e.target.value })} className={SPORTS_UI.input} />
              </div>
              <div className={SPORTS_UI.modalFooter}>
                <button type="button" onClick={() => setIssueItem(null)} className={SPORTS_UI.btnSecondary}>Cancel</button>
                <button type="submit" disabled={saving} className={SPORTS_UI.btnPrimary}>
                  {saving ? 'Issuing...' : 'Confirm Issue'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      {/* Return Equipment Modal */}
      {returnTx && createPortal(
        <div className={SPORTS_UI.modalBackdrop}>
          <div className={`${SPORTS_UI.modalBox} max-w-md`}>
            <div className={SPORTS_UI.modalHeader}>
              <h3 className={SPORTS_UI.modalTitle}>Return — {returnTx.equipmentName}</h3>
              <button onClick={() => setReturnTx(null)} className={SPORTS_UI.modalCloseBtn}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleReturnSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
              {formError && <div className={SPORTS_UI.formError}>{formError}</div>}
              <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                Issued: <strong className="text-slate-900 dark:text-white">{returnTx.quantity}</strong> • Pending Return:{' '}
                <strong className="text-amber-600 dark:text-amber-400">
                  {Math.max(0, returnTx.quantity - returnTx.returnedQuantity - returnTx.damagedQuantity - (returnTx.lostQuantity || 0))}
                </strong>{' '}
                (To: {returnTx.coachName || returnTx.issuedToName || 'Coach'})
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={SPORTS_UI.label}>Good Return Qty</label>
                  <input type="number" min={0} max={returnTx.quantity} value={returnForm.returnedQuantity} onChange={(e) => setReturnForm({ ...returnForm, returnedQuantity: e.target.value })} className={SPORTS_UI.input} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Damaged Qty</label>
                  <input type="number" min={0} max={returnTx.quantity} value={returnForm.damagedQuantity} onChange={(e) => setReturnForm({ ...returnForm, damagedQuantity: e.target.value })} className={SPORTS_UI.input} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Lost Qty</label>
                  <input type="number" min={0} max={returnTx.quantity} value={returnForm.lostQuantity} onChange={(e) => setReturnForm({ ...returnForm, lostQuantity: e.target.value })} className={SPORTS_UI.input} />
                </div>
              </div>
              <div>
                <label className={SPORTS_UI.label}>Condition on Return</label>
                <select value={returnForm.conditionOnReturn} onChange={(e) => setReturnForm({ ...returnForm, conditionOnReturn: e.target.value as any })} className={SPORTS_UI.select}>
                  {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className={SPORTS_UI.label}>Remarks</label>
                <input type="text" value={returnForm.remarks} onChange={(e) => setReturnForm({ ...returnForm, remarks: e.target.value })} className={SPORTS_UI.input} />
              </div>
              <div className={SPORTS_UI.modalFooter}>
                <button type="button" onClick={() => setReturnTx(null)} className={SPORTS_UI.btnSecondary}>Cancel</button>
                <button type="submit" disabled={saving} className={SPORTS_UI.btnPrimary}>
                  {saving ? 'Saving...' : 'Confirm Return'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      <ConfirmModal
        isOpen={!!deletingItem}
        title="Delete Equipment"
        message={`Delete "${deletingItem?.equipmentName}" (${deletingItem?.equipmentCode}) from inventory?`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeletingItem(null)}
      />
    </div>
  );
};
