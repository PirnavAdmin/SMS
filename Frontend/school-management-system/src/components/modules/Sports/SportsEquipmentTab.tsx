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
  issueSportsEquipmentApi,
  returnSportsEquipmentApi,
  updateSportsEquipmentApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { DateInput } from '../../common/DateInput';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';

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
    purchaseDate: new Date().toISOString().split('T')[0],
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
    issuedDate: new Date().toISOString().split('T')[0],
    expectedReturnDate: '',
    remarks: '',
  });

  const [returnForm, setReturnForm] = useState({
    returnedQuantity: '1',
    damagedQuantity: '0',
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
      purchaseDate: new Date().toISOString().split('T')[0],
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
      const payload = {
        equipmentName: form.equipmentName.trim(),
        equipmentCode: form.equipmentCode.trim().toUpperCase(),
        sportId: form.sportId ? Number(form.sportId) : null,
        sportCategory: form.sportCategory.trim() || null,
        equipmentType: form.equipmentType.trim() || null,
        totalQuantity: Number(form.totalQuantity) || 0,
        damagedQuantity: Number(form.damagedQuantity) || 0,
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
      issuedDate: new Date().toISOString().split('T')[0],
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
    const remaining = Math.max(0, tx.quantity - tx.returnedQuantity - tx.damagedQuantity);
    setReturnTx(tx);
    setFormError(null);
    setReturnForm({
      returnedQuantity: String(remaining || tx.quantity),
      damagedQuantity: '0',
      conditionOnReturn: 'Good',
      remarks: '',
    });
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTx) return;
    setSaving(true);
    try {
      await returnSportsEquipmentApi({
        transactionId: returnTx.transactionId,
        returnedQuantity: Number(returnForm.returnedQuantity) || 0,
        damagedQuantity: Number(returnForm.damagedQuantity) || 0,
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
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-xs">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{lowStockCount} equipment item(s) have low available stock (3 or fewer units available).</span>
          </div>
          <button
            onClick={() => setLowStockOnly((v) => !v)}
            className="px-3 py-1 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700"
          >
            {lowStockOnly ? 'Show All' : 'Filter Low Stock'}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              onClick={() => setSubTab('inventory')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg ${
                subTab === 'inventory' ? 'bg-white dark:bg-slate-900 shadow-sm text-emerald-700' : 'text-slate-500'
              }`}
            >
              <Package className="w-3.5 h-3.5" /> Inventory ({total})
            </button>
            <button
              onClick={() => setSubTab('transactions')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg ${
                subTab === 'transactions' ? 'bg-white dark:bg-slate-900 shadow-sm text-emerald-700' : 'text-slate-500'
              }`}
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
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <select
                value={sportFilter}
                onChange={(e) => { setSportFilter(e.target.value); setPage(1); }}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="">All Sports</option>
                {disciplines.map((d) => (
                  <option key={d.sportId} value={d.sportId}>{d.sportName}</option>
                ))}
              </select>
              <select
                value={conditionFilter}
                onChange={(e) => { setConditionFilter(e.target.value); setPage(1); }}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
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
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm"
          >
            <Plus className="w-4 h-4" /> Add Equipment
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSpinner text="Loading Equipment & Issue History..." />
      ) : subTab === 'inventory' ? (
        items.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center">
            <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-800 dark:text-white">No Equipment Records</h3>
            <p className="text-xs text-slate-500 mt-1">Add sports kits, gear, and track issue/return cycles with coaches.</p>
          </div>
        ) : (
          <>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Equipment & Sport</th>
                    <th className="px-4 py-3">Stock (Avail / Total)</th>
                    <th className="px-4 py-3">Damaged</th>
                    <th className="px-4 py-3">Condition</th>
                    <th className="px-4 py-3">Location / Coach</th>
                    {canManage && <th className="px-4 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {items.map((eq) => {
                    const isLow = eq.availableQuantity <= 3;
                    return (
                      <tr key={eq.equipmentId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono font-semibold">{eq.equipmentCode}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 dark:text-white">{eq.equipmentName}</div>
                          <div className="text-slate-500">{eq.sportName || eq.sportCategory || 'General'} • {eq.equipmentType || 'Gear'}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`font-bold ${isLow ? 'text-amber-600' : 'text-emerald-600'}`}>
                            {eq.availableQuantity}
                          </span>
                          <span className="text-slate-400"> / {eq.totalQuantity}</span>
                          {isLow && (
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">Low</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold text-red-600">{eq.damagedQuantity}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            eq.equipmentCondition === 'Good' ? 'bg-emerald-50 text-emerald-700' :
                            eq.equipmentCondition === 'Damaged' ? 'bg-red-50 text-red-700' :
                            'bg-amber-50 text-amber-700'
                          }`}>{eq.equipmentCondition}</span>
                        </td>
                        <td className="px-4 py-3">
                          <div>{eq.storageLocation || 'Store'}</div>
                          {eq.assignedCoachName && <div className="text-[11px] text-slate-400">Coach: {eq.assignedCoachName}</div>}
                        </td>
                        {canManage && (
                          <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                            <button
                              onClick={() => openIssueModal(eq)}
                              disabled={eq.availableQuantity <= 0}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg disabled:opacity-40"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" /> Issue
                            </button>
                            <button onClick={() => openEdit(eq)} className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg">
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => setDeletingItem(eq)} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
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
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-xs text-slate-400">
          No equipment issue/return transactions logged yet.
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Tx Code</th>
                <th className="px-4 py-3">Equipment</th>
                <th className="px-4 py-3">Issued To</th>
                <th className="px-4 py-3">Qty (Issued / Ret / Dmg)</th>
                <th className="px-4 py-3">Dates</th>
                <th className="px-4 py-3">Status</th>
                {canManage && <th className="px-4 py-3 text-right">Return</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {transactions.map((tx) => (
                <tr key={tx.transactionId}>
                  <td className="px-4 py-3 font-mono font-semibold">{tx.transactionCode}</td>
                  <td className="px-4 py-3">
                    <div className="font-bold">{tx.equipmentName}</div>
                    <div className="text-[11px] text-slate-400">{tx.equipmentCode}</div>
                  </td>
                  <td className="px-4 py-3">{tx.coachName || tx.issuedToName || '—'}</td>
                  <td className="px-4 py-3">
                    <span className="font-bold">{tx.quantity}</span> / {tx.returnedQuantity} /{' '}
                    <span className="text-red-600">{tx.damagedQuantity}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div>Out: {formatToDDMMYYYY(tx.issuedDate)}</div>
                    {tx.returnedDate && <div className="text-[11px] text-emerald-600">In: {formatToDDMMYYYY(tx.returnedDate)}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      tx.status === 'Returned' ? 'bg-emerald-50 text-emerald-700' :
                      tx.status === 'Issued' ? 'bg-blue-50 text-blue-700' :
                      'bg-amber-50 text-amber-700'
                    }`}>{tx.status}</span>
                  </td>
                  {canManage && (
                    <td className="px-4 py-3 text-right">
                      {tx.status !== 'Returned' && (
                        <button
                          onClick={() => openReturnModal(tx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg"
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
      )}

      {/* Add/Edit Equipment Modal */}
      {isModalOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full max-h-[90vh] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold">{editingItem ? `Edit ${editingItem.equipmentCode}` : 'Add Sports Equipment'}</h3>
              <button onClick={() => setIsModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4">
              {formError && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{formError}</div>}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Equipment Name *</label>
                  <input type="text" value={form.equipmentName} onChange={(e) => setForm({ ...form, equipmentName: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" required />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Equipment Code *</label>
                  <input type="text" value={form.equipmentCode} onChange={(e) => setForm({ ...form, equipmentCode: e.target.value.toUpperCase() })} placeholder="e.g. EQ-CRK-01" className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" required />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Sport</label>
                  <select value={form.sportId} onChange={(e) => setForm({ ...form, sportId: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="">General / All Sports</option>
                    {disciplines.map((d) => <option key={d.sportId} value={d.sportId}>{d.sportName}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Equipment Type</label>
                  <input type="text" value={form.equipmentType} onChange={(e) => setForm({ ...form, equipmentType: e.target.value })} placeholder="Playing Gear / Safety / Training" className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Total Quantity</label>
                  <input type="number" min={0} value={form.totalQuantity} onChange={(e) => setForm({ ...form, totalQuantity: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Damaged Quantity</label>
                  <input type="number" min={0} value={form.damagedQuantity} onChange={(e) => setForm({ ...form, damagedQuantity: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Purchase Date</label>
                  <DateInput value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Purchase Cost</label>
                  <input type="number" min={0} step="0.01" value={form.purchaseCost} onChange={(e) => setForm({ ...form, purchaseCost: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Supplier Name</label>
                  <input type="text" value={form.supplierName} onChange={(e) => setForm({ ...form, supplierName: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Storage Location</label>
                  <input type="text" value={form.storageLocation} onChange={(e) => setForm({ ...form, storageLocation: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Condition</label>
                  <select value={form.equipmentCondition} onChange={(e) => setForm({ ...form, equipmentCondition: e.target.value as any })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Custodian Coach</label>
                  <select value={form.assignedCoachId} onChange={(e) => setForm({ ...form, assignedCoachId: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="">-- Unassigned --</option>
                    {coaches.map((c) => <option key={c.coachId} value={c.coachId}>{c.coachName}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-50">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold">Issue Equipment — {issueItem.equipmentName}</h3>
              <button onClick={() => setIssueItem(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleIssueSubmit} className="p-6 space-y-4">
              {formError && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{formError}</div>}
              <div className="text-xs text-slate-500">Available Stock: <strong className="text-emerald-600">{issueItem.availableQuantity}</strong> / {issueItem.totalQuantity}</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Quantity *</label>
                  <input type="number" min={1} max={issueItem.availableQuantity} value={issueForm.quantity} onChange={(e) => setIssueForm({ ...issueForm, quantity: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" required />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Issue to Coach</label>
                  <select value={issueForm.coachId} onChange={(e) => setIssueForm({ ...issueForm, coachId: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="">-- Select Coach --</option>
                    {coaches.map((c) => <option key={c.coachId} value={c.coachId}>{c.coachName}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Issue Date</label>
                  <DateInput value={issueForm.issuedDate} onChange={(e) => setIssueForm({ ...issueForm, issuedDate: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Expected Return Date</label>
                  <DateInput value={issueForm.expectedReturnDate} onChange={(e) => setIssueForm({ ...issueForm, expectedReturnDate: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Or Issued To Name (Captain / Staff)</label>
                <input type="text" value={issueForm.issuedToName} onChange={(e) => setIssueForm({ ...issueForm, issuedToName: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Remarks</label>
                <input type="text" value={issueForm.remarks} onChange={(e) => setIssueForm({ ...issueForm, remarks: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setIssueItem(null)} className="px-4 py-2 text-xs font-semibold bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl disabled:opacity-50">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold">Return — {returnTx.equipmentName}</h3>
              <button onClick={() => setReturnTx(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleReturnSubmit} className="p-6 space-y-4">
              {formError && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{formError}</div>}
              <div className="text-xs text-slate-500">Issued Quantity: <strong>{returnTx.quantity}</strong> (To: {returnTx.coachName || returnTx.issuedToName || 'Coach'})</div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Good Return Qty</label>
                  <input type="number" min={0} max={returnTx.quantity} value={returnForm.returnedQuantity} onChange={(e) => setReturnForm({ ...returnForm, returnedQuantity: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Damaged Qty</label>
                  <input type="number" min={0} max={returnTx.quantity} value={returnForm.damagedQuantity} onChange={(e) => setReturnForm({ ...returnForm, damagedQuantity: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Condition on Return</label>
                <select value={returnForm.conditionOnReturn} onChange={(e) => setReturnForm({ ...returnForm, conditionOnReturn: e.target.value as any })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                  {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Remarks</label>
                <input type="text" value={returnForm.remarks} onChange={(e) => setReturnForm({ ...returnForm, remarks: e.target.value })} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setReturnTx(null)} className="px-4 py-2 text-xs font-semibold bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-50">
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
