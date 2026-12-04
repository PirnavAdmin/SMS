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

interface SportsMasterTabProps {
  branch: string;
  canManage: boolean;
  onChanged?: () => void;
}

const EQUIPMENT_PRESETS = [
  'Cricket Bat', 'Leather Ball', 'Stumps', 'Pads & Gloves', 'Football (Size 5)',
  'Basketball (Size 7)', 'Volleyball', 'Badminton Racquets', 'Shuttlecocks',
  'Chess Board', 'Chess Clock', 'TT Paddles', 'TT Table & Net', 'Stopwatch',
  'Whistle', 'Cones', 'Kabaddi Mats', 'Kho-Kho Poles', 'First Aid Kit',
];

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
    sportCategory: 'Team' as 'Individual' | 'Team',
    sportType: 'Outdoor' as 'Indoor' | 'Outdoor',
    description: '',
    minPlayers: '1',
    maxPlayers: '15',
    genderEligibility: 'Both' as 'Boys' | 'Girls' | 'Both',
    ageGroup: 'Under-14 / Under-17',
    requiredEquipment: [] as string[],
    customEquipment: '',
    imageUrl: '',
    status: 'Active' as 'Active' | 'Inactive',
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
      addToast('error', 'Load Failed', err?.message || 'Could not load sports master.');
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
      sportCategory: 'Team',
      sportType: 'Outdoor',
      description: '',
      minPlayers: '1',
      maxPlayers: '15',
      genderEligibility: 'Both',
      ageGroup: 'Under-14 / Under-17',
      requiredEquipment: [],
      customEquipment: '',
      imageUrl: '',
      status: 'Active',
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
      customEquipment: '',
      imageUrl: item.imageUrl || '',
      status: item.status,
    });
    setIsModalOpen(true);
  };

  const handleToggleEquipment = (eqName: string) => {
    setForm((prev) => ({
      ...prev,
      requiredEquipment: prev.requiredEquipment.includes(eqName)
        ? prev.requiredEquipment.filter((x) => x !== eqName)
        : [...prev.requiredEquipment, eqName],
    }));
  };

  const handleAddCustomEquipment = () => {
    const val = form.customEquipment.trim();
    if (!val) return;
    if (!form.requiredEquipment.includes(val)) {
      setForm((p) => ({
        ...p,
        requiredEquipment: [...p.requiredEquipment, val],
        customEquipment: '',
      }));
    } else {
      setForm((p) => ({ ...p, customEquipment: '' }));
    }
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
    const minP = Math.max(1, parseInt(form.minPlayers, 10) || 1);
    const maxP = Math.max(minP, parseInt(form.maxPlayers, 10) || minP);

    setSaving(true);
    setFormError(null);
    try {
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
        requiredEquipment: form.requiredEquipment,
        imageUrl: form.imageUrl || undefined,
        status: form.status,
        branchName: branch,
      };
      if (editingItem) {
        await updateSportDisciplineApi(editingItem.sportId, payload);
        addToast('success', 'Sport Updated', `${name} (${code}) updated.`);
      } else {
        await createSportDisciplineApi(payload);
        addToast('success', 'Sport Created', `${name} (${code}) added to Sports Master.`);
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
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="glass-card p-4 rounded-3xl border border-slate-200/70 dark:border-slate-800 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search sport name or code..."
              className="w-full pl-10 pr-4 py-2 rounded-2xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold outline-none focus:border-sky-500"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-2xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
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
            className="px-3 py-2 rounded-2xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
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
            className="px-3 py-2 rounded-2xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
          >
            <option value="All">All Status</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        {canManage && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSeedSamples}
              className="px-3.5 py-2 rounded-2xl btn-glass-secondary text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Load Standard Sports</span>
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="px-4 py-2 rounded-2xl btn-glass-primary text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Sport</span>
            </button>
          </div>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <LoadingSpinner text="Loading Sports Master..." />
      ) : items.length === 0 ? (
        <div className="glass-card p-12 rounded-3xl border border-slate-200/70 dark:border-slate-800 text-center space-y-3">
          <Trophy className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <h4 className="text-sm font-black text-slate-800 dark:text-white">No Sports Configured</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Add individual or team sports or load standard school sports (Cricket, Football, Basketball, Athletics, Chess, etc.).
          </p>
          {canManage && (
            <div className="flex justify-center gap-2 pt-1">
              <button type="button" onClick={handleSeedSamples} className="px-4 py-2 rounded-2xl btn-glass-secondary text-xs font-bold cursor-pointer">
                Load 11 Sample Sports
              </button>
              <button type="button" onClick={openAdd} className="px-4 py-2 rounded-2xl btn-glass-primary text-xs font-extrabold cursor-pointer">
                + Add Sport
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((item) => (
            <div
              key={item.sportId}
              className="glass-card p-4 rounded-3xl border border-slate-200/70 dark:border-slate-800 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {item.imageUrl ? (
                      <img
                        src={resolveMediaUrl(item.imageUrl)}
                        alt={item.sportName}
                        className="w-11 h-11 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                        <Trophy className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">{item.sportName}</h4>
                      <div className="text-[11px] font-mono text-slate-400">
                        {item.sportCode} • {item.sportCategory} • {item.sportType}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-xl text-[10px] font-black shrink-0 ${
                      item.status === 'Active'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-500/15 text-slate-500'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>

                {item.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{item.description}</p>
                )}

                <div className="grid grid-cols-3 gap-2 text-center p-2.5 rounded-2xl bg-white/50 dark:bg-slate-900/40 border border-slate-200/50 dark:border-slate-800 text-[11px]">
                  <div>
                    <div className="font-black text-slate-900 dark:text-white">{item.minPlayers}-{item.maxPlayers}</div>
                    <div className="text-slate-400 text-[10px]">Players</div>
                  </div>
                  <div>
                    <div className="font-black text-slate-900 dark:text-white">{item.genderEligibility}</div>
                    <div className="text-slate-400 text-[10px]">Gender</div>
                  </div>
                  <div>
                    <div className="font-black text-sky-600">{item.registeredCount}</div>
                    <div className="text-slate-400 text-[10px]">Registered</div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-800 text-xs">
                <span className="text-[11px] font-semibold text-slate-500 truncate">
                  {item.ageGroup || 'All Ages'} • {item.teamCount} Team(s)
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewingItem(item)}
                    className="p-1.5 rounded-xl btn-glass-secondary text-slate-600 dark:text-slate-300 cursor-pointer"
                    title="View Sport"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="p-1.5 rounded-xl btn-glass-secondary text-sky-600 cursor-pointer"
                        title="Edit Sport"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingItem(item)}
                        className="p-1.5 rounded-xl btn-glass-secondary text-rose-500 cursor-pointer"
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
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md" onClick={() => setViewingItem(null)}>
            <div className="glass-surface rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">{viewingItem.sportName}</h3>
                  <p className="text-xs font-mono text-slate-500">{viewingItem.sportCode}</p>
                </div>
                <button type="button" onClick={() => setViewingItem(null)} className="w-8 h-8 rounded-full btn-glass-secondary flex items-center justify-center cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs bg-white/50 dark:bg-slate-900/50 p-4 rounded-2xl">
                <div><span className="text-slate-400">Category:</span> <strong className="ml-1">{viewingItem.sportCategory}</strong></div>
                <div><span className="text-slate-400">Type:</span> <strong className="ml-1">{viewingItem.sportType}</strong></div>
                <div><span className="text-slate-400">Players:</span> <strong className="ml-1">{viewingItem.minPlayers} – {viewingItem.maxPlayers}</strong></div>
                <div><span className="text-slate-400">Gender:</span> <strong className="ml-1">{viewingItem.genderEligibility}</strong></div>
                <div><span className="text-slate-400">Age Group:</span> <strong className="ml-1">{viewingItem.ageGroup || 'All'}</strong></div>
                <div><span className="text-slate-400">Status:</span> <strong className="ml-1">{viewingItem.status}</strong></div>
              </div>
              {viewingItem.description && <p className="text-xs text-slate-600 dark:text-slate-300">{viewingItem.description}</p>}
              {viewingItem.requiredEquipment.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold text-slate-500 mb-1.5">Required Equipment</div>
                  <div className="flex flex-wrap gap-1.5">
                    {viewingItem.requiredEquipment.map((eq) => (
                      <span key={eq} className="px-2.5 py-1 rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-bold">{eq}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Add/Edit Modal */}
      {isModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-md" onClick={() => setIsModalOpen(false)}>
            <div className="glass-surface rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  {editingItem ? 'Edit Sport' : 'Add New Sport'}
                </h3>
                <button type="button" onClick={() => setIsModalOpen(false)} className="w-8 h-8 rounded-full btn-glass-secondary flex items-center justify-center cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {formError && (
                <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-xs font-bold text-rose-600">
                  {formError}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Sport Name *</label>
                    <input
                      type="text"
                      value={form.sportName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((p) => ({
                          ...p,
                          sportName: val,
                          sportCode: editingItem ? p.sportCode : p.sportCode || (val ? `SPT-${val.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase()}` : ''),
                        }));
                      }}
                      placeholder="e.g. Cricket, Football"
                      className="w-full px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Sport Code *</label>
                    <input
                      type="text"
                      value={form.sportCode}
                      onChange={(e) => setForm((p) => ({ ...p, sportCode: e.target.value.toUpperCase() }))}
                      placeholder="e.g. SPT-CRK"
                      className="w-full px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold outline-none"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Category</label>
                    <select value={form.sportCategory} onChange={(e) => setForm((p) => ({ ...p, sportCategory: e.target.value as any }))} className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                      <option value="Team">Team</option>
                      <option value="Individual">Individual</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Type</label>
                    <select value={form.sportType} onChange={(e) => setForm((p) => ({ ...p, sportType: e.target.value as any }))} className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                      <option value="Outdoor">Outdoor</option>
                      <option value="Indoor">Indoor</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Min Players</label>
                    <input type="number" min={1} value={form.minPlayers} onChange={(e) => setForm((p) => ({ ...p, minPlayers: e.target.value }))} className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Max Players</label>
                    <input type="number" min={1} value={form.maxPlayers} onChange={(e) => setForm((p) => ({ ...p, maxPlayers: e.target.value }))} className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Gender Eligibility</label>
                    <select value={form.genderEligibility} onChange={(e) => setForm((p) => ({ ...p, genderEligibility: e.target.value as any }))} className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                      <option value="Both">Both</option>
                      <option value="Boys">Boys</option>
                      <option value="Girls">Girls</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Age Group</label>
                    <input type="text" value={form.ageGroup} onChange={(e) => setForm((p) => ({ ...p, ageGroup: e.target.value }))} placeholder="e.g. Under-14 / Under-17" className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Status</label>
                    <select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as any }))} className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">Required Equipment (Multi-Select)</label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {EQUIPMENT_PRESETS.map((eq) => {
                      const active = form.requiredEquipment.includes(eq);
                      return (
                        <button
                          key={eq}
                          type="button"
                          onClick={() => handleToggleEquipment(eq)}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer ${
                            active ? 'btn-glass-primary' : 'btn-glass-secondary text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {eq}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.customEquipment}
                      onChange={(e) => setForm((p) => ({ ...p, customEquipment: e.target.value }))}
                      placeholder="Add custom equipment..."
                      className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                    />
                    <button type="button" onClick={handleAddCustomEquipment} className="px-3 py-1.5 rounded-xl btn-glass-secondary text-xs font-bold cursor-pointer">
                      Add
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Sport Image</label>
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl btn-glass-secondary text-xs font-bold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingImg ? 'Uploading...' : 'Upload Image'}</span>
                      <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                    </label>
                  </div>
                  {form.imageUrl && (
                    <div className="flex items-center gap-2 text-xs text-emerald-600 font-bold">
                      <ImageIcon className="w-4 h-4" />
                      <span className="truncate">{form.imageUrl}</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Description</label>
                  <textarea rows={2} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} placeholder="Rules, eligibility criteria, notes..." className="w-full px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold resize-none" />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 rounded-2xl btn-glass-secondary text-xs font-bold cursor-pointer">Cancel</button>
                  <button type="submit" disabled={saving} className="px-5 py-2 rounded-2xl btn-glass-primary text-xs font-extrabold cursor-pointer disabled:opacity-60">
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
