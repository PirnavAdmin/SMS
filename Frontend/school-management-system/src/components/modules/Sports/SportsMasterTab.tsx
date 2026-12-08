import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Trophy, Plus, Search, Edit2, Trash2, Eye, X, Sparkles, Upload, Image as ImageIcon
} from 'lucide-react';
import {
  SportDisciplineDto,
  fetchSportsDisciplinesApi,
  createSportDisciplineApi,
  updateSportDisciplineApi,
  deleteSportDisciplineApi,
  seedDefaultSportsApi,
  uploadSportsFileApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { resolveMediaUrl } from '../../../utils/mediaUtils';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { Badge } from '../../common/Badge';
import { SPORTS_UI } from './sportsStyles';

interface SportsMasterTabProps {
  branch: string;
  canManage: boolean;
  onChanged?: () => void;
}

export const SportsMasterTab: React.FC<SportsMasterTabProps> = ({
  branch,
  canManage,
  onChanged,
}) => {
  const { addToast } = useToast();
  const [items, setItems] = useState<SportDisciplineDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);
  const pageSize = 9;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewingItem, setViewingItem] = useState<SportDisciplineDto | null>(null);
  const [editingItem, setEditingItem] = useState<SportDisciplineDto | null>(null);
  const [deletingItem, setDeletingItem] = useState<SportDisciplineDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    sportName: '',
    sportCode: '',
    sportCategory: '' as '' | 'Individual' | 'Team',
    sportType: '' as '' | 'Indoor' | 'Outdoor',
    description: '',
    minPlayers: '',
    maxPlayers: '',
    genderEligibility: '' as '' | 'Boys' | 'Girls' | 'Both',
    ageGroup: '',
    requiredEquipment: [] as string[],
    customEquipment: '',
    imageUrl: '',
    status: '' as '' | 'Active' | 'Inactive',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSportsDisciplinesApi({
        search,
        category: categoryFilter,
        type: typeFilter,
        status: statusFilter,
        branch,
        page,
        pageSize,
      });
      setItems(res?.data || []);
      setTotal(res?.total ?? (res?.data?.length || 0));
    } catch (err: any) {
      addToast('error', 'Load Failed', err?.message || 'Could not load sports management.');
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, typeFilter, statusFilter, branch, page, addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSeedSamples = async () => {
    try {
      const res = await seedDefaultSportsApi(branch);
      addToast('success', 'Standard Sports Loaded', res?.message || 'Sample sports initialized.');
      loadData();
      onChanged?.();
    } catch (err: any) {
      addToast('error', 'Failed', err?.message || 'Could not initialize sample sports.');
    }
  };

  const openAdd = () => {
    setEditingItem(null);
    setFormError(null);
    setForm({
      sportName: '',
      sportCode: '',
      sportCategory: '',
      sportType: '',
      description: '',
      minPlayers: '',
      maxPlayers: '',
      genderEligibility: '',
      ageGroup: '',
      requiredEquipment: [],
      customEquipment: '',
      imageUrl: '',
      status: '',
    });
    setIsModalOpen(true);
  };

  const openEdit = (item: SportDisciplineDto) => {
    setEditingItem(item);
    setFormError(null);
    setForm({
      sportName: item.sportName,
      sportCode: item.sportCode,
      sportCategory: item.sportCategory,
      sportType: item.sportType,
      description: item.description || '',
      minPlayers: String(item.minPlayers),
      maxPlayers: String(item.maxPlayers),
      genderEligibility: item.genderEligibility,
      ageGroup: item.ageGroup || '',
      requiredEquipment: item.requiredEquipment || [],
      customEquipment: (item.requiredEquipment || []).join(', '),
      imageUrl: item.imageUrl || '',
      status: item.status,
    });
    setIsModalOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const url = await uploadSportsFileApi(file, 'disciplines');
      setForm((p) => ({ ...p, imageUrl: url }));
      addToast('success', 'Image Uploaded', 'Sport image uploaded.');
    } catch (err: any) {
      addToast('error', 'Upload Failed', err?.message || 'Could not upload sport image.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.sportName.trim();
    const code = form.sportCode.trim().toUpperCase();
    if (!name || !code) {
      setFormError('Sport Name and Sport Code are required.');
      return;
    }
    if (!form.sportCategory || !form.sportType || !form.genderEligibility || !form.status) {
      setFormError('Please select Category, Type, Gender Eligibility, and Status.');
      return;
    }
    const minP = parseInt(form.minPlayers, 10);
    const maxP = parseInt(form.maxPlayers, 10);
    if (!Number.isFinite(minP) || minP < 1 || !Number.isFinite(maxP) || maxP < minP) {
      setFormError('Please enter valid Min Players (>= 1) and Max Players (>= Min Players).');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const parsedEquipment = form.customEquipment
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      const payload = {
        sportName: name,
        sportCode: code,
        sportCategory: form.sportCategory,
        sportType: form.sportType,
        description: form.description.trim(),
        minPlayers: minP,
        maxPlayers: maxP,
        genderEligibility: form.genderEligibility,
        ageGroup: form.ageGroup.trim(),
        requiredEquipment: parsedEquipment,
        imageUrl: form.imageUrl || undefined,
        status: form.status,
        branchName: branch,
      };
      if (editingItem) {
        await updateSportDisciplineApi(editingItem.sportId, payload);
        addToast('success', 'Sport Updated', `${name} (${code}) updated.`);
      } else {
        await createSportDisciplineApi(payload);
        addToast('success', 'Sport Created', `${name} (${code}) added to Sports Management.`);
      }
      setIsModalOpen(false);
      loadData();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save sport.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingItem) return;
    try {
      await deleteSportDisciplineApi(deletingItem.sportId);
      addToast('info', 'Sport Deactivated', `${deletingItem.sportName} removed.`);
      setDeletingItem(null);
      loadData();
      onChanged?.();
    } catch (err: any) {
      addToast('error', 'Delete Failed', err?.message || 'Could not delete sport.');
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in">
      {/* Toolbar */}
      <div className={`${SPORTS_UI.panel} flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3`}>
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px] lg:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search sport name or code..."
              className={SPORTS_UI.searchInput}
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className={SPORTS_UI.filterSelect}
          >
            <option value="All">All Categories</option>
            <option value="Team">Team Sport</option>
            <option value="Individual">Individual Sport</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            className={SPORTS_UI.filterSelect}
          >
            <option value="All">All Types</option>
            <option value="Outdoor">Outdoor</option>
            <option value="Indoor">Indoor</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className={SPORTS_UI.filterSelect}
          >
            <option value="All">All Status</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSeedSamples}
              className={SPORTS_UI.btnSecondary}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Load Standard Sports</span>
            </button>
            <button
              type="button"
              onClick={openAdd}
              className={SPORTS_UI.btnPrimary}
            >
              <Plus className="w-4 h-4" />
              <span>Add Sport</span>
            </button>
          </div>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <LoadingSpinner text="Loading..." />
      ) : items.length === 0 ? (
        <div className={SPORTS_UI.emptyState}>
          <div className={SPORTS_UI.emptyIconBox}>
            <Trophy className="w-6 h-6" />
          </div>
          <h4 className={SPORTS_UI.emptyTitle}>No Sports Configured</h4>
          <p className={SPORTS_UI.emptyText}>
            Add individual or team sports or load standard school sports (Cricket, Football, Basketball, Athletics, Chess, etc.).
          </p>
          {canManage && (
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <button type="button" onClick={handleSeedSamples} className={SPORTS_UI.btnSecondary}>
                Load 11 Sample Sports
              </button>
              <button type="button" onClick={openAdd} className={SPORTS_UI.btnPrimary}>
                <Plus className="w-4 h-4" /> Add Sport
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((item) => (
            <div
              key={item.sportId}
              className={`${SPORTS_UI.card} p-4 sm:p-5 flex flex-col justify-between gap-3`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {item.imageUrl ? (
                      <img
                        src={resolveMediaUrl(item.imageUrl)}
                        alt={item.sportName}
                        className="w-11 h-11 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-2xl bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                        <Trophy className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h4 className={`${SPORTS_UI.cardHeading} truncate`}>{item.sportName}</h4>
                      <div className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.sportCode} • {item.sportCategory} • {item.sportType}
                      </div>
                    </div>
                  </div>
                  <Badge variant={item.status === 'Active' ? 'success' : 'neutral'} size="sm">
                    {item.status}
                  </Badge>
                </div>

                {item.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium line-clamp-2">{item.description}</p>
                )}

                <div className={`${SPORTS_UI.subPanel} grid grid-cols-3 gap-2 text-center p-2.5 text-xs`}>
                  <div>
                    <div className="font-black font-mono text-slate-900 dark:text-white">{item.minPlayers}-{item.maxPlayers}</div>
                    <div className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider">Players</div>
                  </div>
                  <div>
                    <div className="font-black text-slate-900 dark:text-white">{item.genderEligibility}</div>
                    <div className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider">Gender</div>
                  </div>
                  <div>
                    <div className="font-black font-mono text-sky-600 dark:text-sky-400">{item.registeredCount}</div>
                    <div className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider">Registered</div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                  {item.ageGroup || 'All Ages'} • {item.teamCount} Team(s)
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewingItem(item)}
                    className={SPORTS_UI.iconBtnView}
                    title="View Sport"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className={SPORTS_UI.iconBtnEdit}
                        title="Edit Sport"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingItem(item)}
                        className={SPORTS_UI.iconBtnDelete}
                        title="Delete Sport"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Pagination
        currentPage={page}
        totalItems={total}
        itemsPerPage={pageSize}
        onPageChange={setPage}
        label="sports"
      />

      {/* View Modal */}
      {viewingItem &&
        createPortal(
          <div className={SPORTS_UI.modalBackdrop} onClick={() => setViewingItem(null)}>
            <div className={`${SPORTS_UI.modalBox} max-w-lg`} onClick={(e) => e.stopPropagation()}>
              <div className={SPORTS_UI.modalHeader}>
                <div>
                  <h3 className={SPORTS_UI.modalTitle}>{viewingItem.sportName}</h3>
                  <p className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400 mt-0.5">{viewingItem.sportCode}</p>
                </div>
                <button type="button" onClick={() => setViewingItem(null)} className={SPORTS_UI.modalCloseBtn} aria-label="Close">
                  <X className="w-4 h-4 stroke-[2.2]" />
                </button>
              </div>
              <div className={SPORTS_UI.modalBody}>
                <div className={`${SPORTS_UI.subPanel} grid grid-cols-2 gap-3 text-xs`}>
                  <div><span className="text-slate-500 dark:text-slate-400">Category:</span> <strong className="ml-1 text-slate-900 dark:text-white">{viewingItem.sportCategory}</strong></div>
                  <div><span className="text-slate-500 dark:text-slate-400">Type:</span> <strong className="ml-1 text-slate-900 dark:text-white">{viewingItem.sportType}</strong></div>
                  <div><span className="text-slate-500 dark:text-slate-400">Players:</span> <strong className="ml-1 font-mono text-slate-900 dark:text-white">{viewingItem.minPlayers} – {viewingItem.maxPlayers}</strong></div>
                  <div><span className="text-slate-500 dark:text-slate-400">Gender:</span> <strong className="ml-1 text-slate-900 dark:text-white">{viewingItem.genderEligibility}</strong></div>
                  <div><span className="text-slate-500 dark:text-slate-400">Age Group:</span> <strong className="ml-1 text-slate-900 dark:text-white">{viewingItem.ageGroup || 'All'}</strong></div>
                  <div><span className="text-slate-500 dark:text-slate-400">Status:</span> <strong className="ml-1 text-slate-900 dark:text-white">{viewingItem.status}</strong></div>
                </div>
                {viewingItem.description && <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{viewingItem.description}</p>}
                {viewingItem.requiredEquipment.length > 0 && (
                  <div>
                    <div className={SPORTS_UI.label}>Required Equipment</div>
                    <div className="flex flex-wrap gap-1.5">
                      {viewingItem.requiredEquipment.map((eq) => (
                        <span key={eq} className="px-2.5 py-1 rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20 text-xs font-bold">{eq}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Add/Edit Modal */}
      {isModalOpen &&
        createPortal(
          <div className={SPORTS_UI.modalBackdrop} onClick={() => setIsModalOpen(false)}>
            <div className={`${SPORTS_UI.modalBox} max-w-2xl`} onClick={(e) => e.stopPropagation()}>
              <div className={SPORTS_UI.modalHeader}>
                <h3 className={SPORTS_UI.modalTitle}>
                  {editingItem ? 'Edit Sport' : 'Add New Sport'}
                </h3>
                <button type="button" onClick={() => setIsModalOpen(false)} className={SPORTS_UI.modalCloseBtn} aria-label="Close">
                  <X className="w-4 h-4 stroke-[2.2]" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className={SPORTS_UI.modalBody}>
                {formError && (
                  <div className={SPORTS_UI.formError}>
                    {formError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className={SPORTS_UI.label}>Sport Name <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                    <input
                      type="text"
                      value={form.sportName}
                      onChange={(e) => setForm((p) => ({ ...p, sportName: e.target.value }))}
                      placeholder="e.g. Cricket, Football"
                      className={SPORTS_UI.input}
                      required
                    />
                  </div>
                  <div>
                    <label className={SPORTS_UI.label}>Sport Code <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                    <input
                      type="text"
                      value={form.sportCode}
                      onChange={(e) => setForm((p) => ({ ...p, sportCode: e.target.value.toUpperCase() }))}
                      placeholder="e.g. SPT-CRK"
                      className={`${SPORTS_UI.input} font-mono font-bold`}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                  <div>
                    <label className={SPORTS_UI.label}>Category</label>
                    <select value={form.sportCategory} onChange={(e) => setForm((p) => ({ ...p, sportCategory: e.target.value as any }))} className={SPORTS_UI.select} required>
                      <option value="">Select Category</option>
                      <option value="Team">Team</option>
                      <option value="Individual">Individual</option>
                    </select>
                  </div>
                  <div>
                    <label className={SPORTS_UI.label}>Type</label>
                    <select value={form.sportType} onChange={(e) => setForm((p) => ({ ...p, sportType: e.target.value as any }))} className={SPORTS_UI.select} required>
                      <option value="">Select Type</option>
                      <option value="Outdoor">Outdoor</option>
                      <option value="Indoor">Indoor</option>
                    </select>
                  </div>
                  <div>
                    <label className={SPORTS_UI.label}>Min Players</label>
                    <input type="number" min={1} value={form.minPlayers} onChange={(e) => setForm((p) => ({ ...p, minPlayers: e.target.value }))} placeholder="Min players" className={`${SPORTS_UI.input} font-mono`} required />
                  </div>
                  <div>
                    <label className={SPORTS_UI.label}>Max Players</label>
                    <input type="number" min={1} value={form.maxPlayers} onChange={(e) => setForm((p) => ({ ...p, maxPlayers: e.target.value }))} placeholder="Max players" className={`${SPORTS_UI.input} font-mono`} required />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className={SPORTS_UI.label}>Gender Eligibility</label>
                    <select value={form.genderEligibility} onChange={(e) => setForm((p) => ({ ...p, genderEligibility: e.target.value as any }))} className={SPORTS_UI.select} required>
                      <option value="">Select Gender</option>
                      <option value="Both">Both</option>
                      <option value="Boys">Boys</option>
                      <option value="Girls">Girls</option>
                    </select>
                  </div>
                  <div>
                    <label className={SPORTS_UI.label}>Age Group</label>
                    <input type="text" value={form.ageGroup} onChange={(e) => setForm((p) => ({ ...p, ageGroup: e.target.value }))} placeholder="e.g. Under-14 / Under-17" className={SPORTS_UI.input} />
                  </div>
                  <div>
                    <label className={SPORTS_UI.label}>Status</label>
                    <select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as any }))} className={SPORTS_UI.select} required>
                      <option value="">Select Status</option>
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className={SPORTS_UI.label}>
                    Required Equipment Reference (Comma-separated; managed in Equipment Inventory)
                  </label>
                  <input
                    type="text"
                    value={form.customEquipment}
                    onChange={(e) => setForm((p) => ({ ...p, customEquipment: e.target.value }))}
                    placeholder="e.g. Bats, Stumps, Match Balls, Helmets"
                    className={SPORTS_UI.input}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-center">
                  <div>
                    <label className={SPORTS_UI.label}>Sport Image</label>
                    <label className={`${SPORTS_UI.btnSecondary} cursor-pointer`}>
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingImg ? 'Uploading...' : 'Upload Image'}</span>
                      <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                    </label>
                  </div>
                  {form.imageUrl && (
                    <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                      <ImageIcon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{form.imageUrl}</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Description</label>
                  <textarea rows={2} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} placeholder="Rules, eligibility criteria, notes..." className={`${SPORTS_UI.input} resize-none`} />
                </div>

                <div className={SPORTS_UI.modalFooter}>
                  <button type="button" onClick={() => setIsModalOpen(false)} className={SPORTS_UI.btnSecondary}>Cancel</button>
                  <button type="submit" disabled={saving} className={SPORTS_UI.btnPrimary}>
                    {saving ? 'Saving...' : editingItem ? 'Update Sport' : 'Create Sport'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      <ConfirmModal
        isOpen={!!deletingItem}
        title="Delete / Deactivate Sport"
        message={`Are you sure you want to remove "${deletingItem?.sportName}"?`}
        confirmLabel="Confirm"
        variant="danger"
        onCancel={() => setDeletingItem(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
};
