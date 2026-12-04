import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  UserCheck, Plus, Search, Edit2, Trash2, Activity, Phone, Mail, Briefcase, X
} from 'lucide-react';
import {
  SportDisciplineDto,
  SportsCoachDto,
  SportsLookupsResponse,
  createSportsCoachApi,
  deleteSportsCoachApi,
  fetchCoachWorkloadApi,
  fetchSportsCoachesApi,
  updateSportsCoachApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { SearchableSelect } from '../../common/SearchableSelect';
import { DateInput } from '../../common/DateInput';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';

interface SportsCoachesTabProps {
  lookups: SportsLookupsResponse;
  disciplines: SportDisciplineDto[];
  branch: string;
  canManage: boolean;
  onChanged?: () => void;
}

const PE_DEPARTMENT = 'Physical Education & Sports Department';

const PE_DESIGNATIONS = [
  'Head of Physical Education',
  'Physical Education Teacher (PET)',
  'Physical Education Instructor',
  'Sports Coach',
  'Assistant Sports Coach',
  'Sports Coordinator',
  'Athletics Coach',
  'Yoga Instructor',
];

export const SportsCoachesTab: React.FC<SportsCoachesTabProps> = ({
  lookups,
  disciplines,
  branch,
  canManage,
  onChanged,
}) => {
  const { addToast } = useToast();
  const [items, setItems] = useState<SportsCoachDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [designationFilter, setDesignationFilter] = useState('All');
  const [sportFilter, setSportFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCoach, setEditingCoach] = useState<SportsCoachDto | null>(null);
  const [deletingCoach, setDeletingCoach] = useState<SportsCoachDto | null>(null);
  const [workloadModal, setWorkloadModal] = useState<{ coach: SportsCoachDto; data: any } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    staffId: '',
    employeeId: '',
    coachName: '',
    department: PE_DEPARTMENT,
    designation: 'Sports Coach',
    sportSpecialization: [] as string[],
    qualification: '',
    experience: '',
    contactNumber: '',
    email: '',
    assignedClasses: [] as string[],
    employmentType: 'Permanent' as 'Permanent' | 'Contract' | 'External',
    joiningDate: new Date().toISOString().split('T')[0],
    status: 'Active' as 'Active' | 'Inactive',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSportsCoachesApi({
        designation: designationFilter,
        sport: sportFilter,
        status: statusFilter,
        search,
        branch,
        page,
        pageSize,
      });
      setItems(Array.isArray(res?.data) ? res.data : []);
      setTotal(Number(res?.total || 0));
    } catch (err: any) {
      addToast(err?.message || 'Failed to load coaches.', 'error');
    } finally {
      setLoading(false);
    }
  }, [designationFilter, sportFilter, statusFilter, search, branch, page, addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const staffOptions = useMemo(
    () =>
      lookups.staff.map((st) => ({
        value: String(st.staffId),
        label: `${st.fullName}${st.employeeId ? ` (${st.employeeId})` : ''}${st.designation ? ` - ${st.designation}` : ''}`,
      })),
    [lookups.staff],
  );

  const handleStaffSelect = (staffIdStr: string) => {
    const st = lookups.staff.find((s) => String(s.staffId) === staffIdStr);
    if (!st) {
      setForm((prev) => ({ ...prev, staffId: staffIdStr }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      staffId: staffIdStr,
      employeeId: st.employeeId || prev.employeeId,
      coachName: st.fullName || prev.coachName,
      designation: PE_DESIGNATIONS.includes(st.designation || '') ? (st.designation as string) : prev.designation,
      qualification: st.qualification || prev.qualification,
      contactNumber: st.phone || prev.contactNumber,
      email: st.email || prev.email,
      employmentType:
        st.employmentType === 'Contract' || st.employmentType === 'External'
          ? st.employmentType
          : 'Permanent',
      joiningDate: st.joiningDate ? String(st.joiningDate).split('T')[0] : prev.joiningDate,
    }));
  };

  const openCreate = () => {
    setEditingCoach(null);
    setFormError(null);
    setForm({
      staffId: '',
      employeeId: '',
      coachName: '',
      department: PE_DEPARTMENT,
      designation: 'Sports Coach',
      sportSpecialization: [],
      qualification: '',
      experience: '',
      contactNumber: '',
      email: '',
      assignedClasses: [],
      employmentType: 'Permanent',
      joiningDate: new Date().toISOString().split('T')[0],
      status: 'Active',
    });
    setIsModalOpen(true);
  };

  const openEdit = (coach: SportsCoachDto) => {
    setEditingCoach(coach);
    setFormError(null);
    setForm({
      staffId: coach.staffId ? String(coach.staffId) : '',
      employeeId: coach.employeeId || '',
      coachName: coach.coachName,
      department: coach.department || PE_DEPARTMENT,
      designation: coach.designation || 'Sports Coach',
      sportSpecialization: coach.sportSpecialization || [],
      qualification: coach.qualification || '',
      experience: coach.experience || '',
      contactNumber: coach.contactNumber || '',
      email: coach.email || '',
      assignedClasses: coach.assignedClasses || [],
      employmentType: coach.employmentType || 'Permanent',
      joiningDate: coach.joiningDate ? String(coach.joiningDate).split('T')[0] : '',
      status: coach.status || 'Active',
    });
    setIsModalOpen(true);
  };

  const toggleMulti = (field: 'sportSpecialization' | 'assignedClasses', val: string) => {
    setForm((prev) => {
      const exists = prev[field].includes(val);
      return {
        ...prev,
        [field]: exists ? prev[field].filter((x) => x !== val) : [...prev[field], val],
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.coachName.trim()) {
      setFormError('Coach / Faculty name is required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        staffId: form.staffId ? Number(form.staffId) : null,
        employeeId: form.employeeId.trim() || null,
        coachName: form.coachName.trim(),
        department: form.department || PE_DEPARTMENT,
        designation: form.designation,
        sportSpecialization: form.sportSpecialization,
        qualification: form.qualification.trim() || null,
        experience: form.experience.trim() || null,
        contactNumber: form.contactNumber.trim() || null,
        email: form.email.trim() || null,
        assignedClasses: form.assignedClasses,
        employmentType: form.employmentType,
        joiningDate: form.joiningDate || null,
        status: form.status,
        branchName: branch && branch !== 'All Branches' ? branch : undefined,
      };

      if (editingCoach) {
        await updateSportsCoachApi(editingCoach.coachId, payload);
        addToast('Coach profile updated.', 'success');
      } else {
        await createSportsCoachApi(payload);
        addToast('Coach / PE Faculty added.', 'success');
      }
      setIsModalOpen(false);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save coach profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingCoach) return;
    setSaving(true);
    try {
      await deleteSportsCoachApi(deletingCoach.coachId);
      addToast('Coach removed from Sports Department.', 'success');
      setDeletingCoach(null);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast(err?.message || 'Failed to delete coach.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const viewWorkload = async (coach: SportsCoachDto) => {
    try {
      const res = await fetchCoachWorkloadApi(coach.coachId);
      setWorkloadModal({ coach, data: res?.data ?? res });
    } catch (err: any) {
      addToast(err?.message || 'Failed to load coach workload.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[210px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search name, coach ID, emp ID..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <select
            value={designationFilter}
            onChange={(e) => { setDesignationFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="All">All PE Designations</option>
            {PE_DESIGNATIONS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select
            value={sportFilter}
            onChange={(e) => { setSportFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="All">All Specializations</option>
            {disciplines.map((sp) => (
              <option key={sp.sportId} value={sp.sportName}>{sp.sportName}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        {canManage && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" /> Assign Coach / PE Faculty
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSpinner text="Loading Coaches & PE Faculty..." />
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center">
          <UserCheck className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800 dark:text-white">No Coaches Assigned</h3>
          <p className="text-xs text-slate-500 mt-1">
            Assign Physical Education staff from Staff Management or onboard external coaches.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {items.map((coach) => (
              <div
                key={coach.coachId}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between shadow-sm"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                          {coach.coachCode}
                        </span>
                        {coach.employeeId && (
                          <span className="text-[11px] font-mono text-slate-500">{coach.employeeId}</span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">{coach.coachName}</h4>
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">{coach.designation}</p>
                      <p className="text-[11px] text-slate-500">{coach.department}</p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                        coach.status === 'Active'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {coach.status}
                    </span>
                  </div>

                  {coach.sportSpecialization.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {coach.sportSpecialization.map((sp) => (
                        <span key={sp} className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {sp}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1 text-slate-500"><Briefcase className="w-3.5 h-3.5" /> Type</span>
                      <span>{coach.employmentType}{coach.experience ? ` • ${coach.experience}` : ''}</span>
                    </div>
                    {coach.contactNumber && (
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 text-slate-500"><Phone className="w-3.5 h-3.5" /> Contact</span>
                        <span>{coach.contactNumber}</span>
                      </div>
                    )}
                    {coach.email && (
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 text-slate-500"><Mail className="w-3.5 h-3.5" /> Email</span>
                        <span className="truncate max-w-[180px]">{coach.email}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-slate-500">Teams / Weekly Sessions</span>
                      <span className="font-bold text-slate-800 dark:text-white">
                        {coach.activeTeamsCount} Teams • {coach.weeklySessionsCount} Sessions
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    onClick={() => viewWorkload(coach)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:text-indigo-300 rounded-xl transition-colors"
                  >
                    <Activity className="w-3.5 h-3.5" /> Workload
                  </button>
                  {canManage && (
                    <>
                      <button
                        onClick={() => openEdit(coach)}
                        className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-xl"
                        title="Edit Coach"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeletingCoach(coach)}
                        className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl"
                        title="Remove Coach"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          <Pagination
            currentPage={page}
            totalItems={total}
            itemsPerPage={pageSize}
            onPageChange={setPage}
            label="coaches"
          />
        </>
      )}

      {/* Workload Modal */}
      {workloadModal && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full max-h-[85vh] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Coach Workload — {workloadModal.coach.coachName}
                </h3>
                <p className="text-xs text-slate-500">{workloadModal.coach.designation} • {workloadModal.coach.department}</p>
              </div>
              <button onClick={() => setWorkloadModal(null)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20">
                  <div className="text-blue-600 font-medium">Assigned Teams</div>
                  <div className="text-xl font-bold text-blue-900 dark:text-blue-200 mt-1">
                    {workloadModal.data?.teams?.length || 0}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20">
                  <div className="text-emerald-600 font-medium">Weekly Sessions</div>
                  <div className="text-xl font-bold text-emerald-900 dark:text-emerald-200 mt-1">
                    {workloadModal.data?.sessions?.length || 0}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20">
                  <div className="text-amber-600 font-medium">Active Events</div>
                  <div className="text-xl font-bold text-amber-900 dark:text-amber-200 mt-1">
                    {workloadModal.data?.events?.length || 0}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-700 dark:text-slate-300 uppercase mb-1.5">Weekly Timetable Sessions</h4>
                {(workloadModal.data?.sessions || []).length === 0 ? (
                  <p className="text-slate-400">No timetable sessions assigned.</p>
                ) : (
                  <div className="space-y-1.5">
                    {workloadModal.data.sessions.map((s: any, idx: number) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between">
                        <span className="font-semibold">{s.dayOfWeek} • {s.startTime} - {s.endTime}</span>
                        <span>{s.sportName} ({s.className || 'Open'}) • {s.groundVenue}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-bold text-slate-700 dark:text-slate-300 uppercase mb-1.5">Assigned Teams</h4>
                {(workloadModal.data?.teams || []).length === 0 ? (
                  <p className="text-slate-400">No teams assigned yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {workloadModal.data.teams.map((t: any) => (
                      <span key={t.teamId} className="px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold">
                        {t.teamName} ({t.sportName})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-3xl w-full max-h-[92vh] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingCoach ? `Edit Coach — ${editingCoach.coachCode}` : 'Assign Coach / PE Faculty'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {formError}
                </div>
              )}

              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-900/20 border border-emerald-200/70 dark:border-emerald-800">
                <label className="block text-xs font-bold text-emerald-900 dark:text-emerald-200 mb-1">
                  Staff Master Lookup (Reuse Existing Staff Record)
                </label>
                <SearchableSelect
                  options={staffOptions}
                  value={form.staffId}
                  onChange={handleStaffSelect}
                  placeholder="Search staff by name or employee ID (optional for external coach)..."
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Coach Name *</label>
                  <input
                    type="text"
                    value={form.coachName}
                    onChange={(e) => setForm({ ...form, coachName: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Employee ID</label>
                  <input
                    type="text"
                    value={form.employeeId}
                    onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                    placeholder="Auto-filled from Staff or external ID"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Department</label>
                  <input
                    type="text"
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Designation *</label>
                  <select
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {PE_DESIGNATIONS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Employment Type</label>
                  <select
                    value={form.employmentType}
                    onChange={(e) => setForm({ ...form, employmentType: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="Permanent">Permanent</option>
                    <option value="Contract">Contract</option>
                    <option value="External">External</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Joining Date</label>
                  <DateInput
                    value={form.joiningDate}
                    onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Qualification</label>
                  <input
                    type="text"
                    value={form.qualification}
                    onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                    placeholder="e.g. M.P.Ed, NIS Certified"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Experience</label>
                  <input
                    type="text"
                    value={form.experience}
                    onChange={(e) => setForm({ ...form, experience: e.target.value })}
                    placeholder="e.g. 6 Years"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Contact Number</label>
                  <input
                    type="text"
                    value={form.contactNumber}
                    onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Sport Specialization (Multi-select)
                </label>
                <div className="flex flex-wrap gap-1.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 max-h-32 overflow-y-auto">
                  {disciplines.map((sp) => {
                    const active = form.sportSpecialization.includes(sp.sportName);
                    return (
                      <button
                        type="button"
                        key={sp.sportId}
                        onClick={() => toggleMulti('sportSpecialization', sp.sportName)}
                        className={`text-xs px-2.5 py-1 rounded-lg border transition-colors ${
                          active
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {sp.sportName}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Assigned Classes (Multi-select)
                </label>
                <div className="flex flex-wrap gap-1.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 max-h-28 overflow-y-auto">
                  {lookups.classes.map((cl) => {
                    const active = form.assignedClasses.includes(cl.className);
                    return (
                      <button
                        type="button"
                        key={cl.classId}
                        onClick={() => toggleMulti('assignedClasses', cl.className)}
                        className={`text-xs px-2.5 py-1 rounded-lg border transition-colors ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {cl.className}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Status:</span>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as any })}
                    className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : editingCoach ? 'Update Coach' : 'Assign Coach'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      <ConfirmModal
        isOpen={!!deletingCoach}
        title="Remove Coach Profile"
        message={`Are you sure you want to remove "${deletingCoach?.coachName}" from the Sports Department?`}
        confirmLabel="Remove"
        variant="danger"
        isLoading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeletingCoach(null)}
      />
    </div>
  );
};
