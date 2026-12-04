import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  UserPlus, Search, CheckCircle2, XCircle, History, Trash2, X, Edit2
} from 'lucide-react';
import {
  SportDisciplineDto,
  SportsCoachDto,
  SportsLookupsResponse,
  SportsRegistrationDto,
  createSportsRegistrationApi,
  deleteSportsRegistrationApi,
  fetchSportsRegistrationsApi,
  fetchStudentSportsHistoryApi,
  updateRegistrationStatusApi,
  updateSportsRegistrationApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { SearchableSelect } from '../../common/SearchableSelect';
import { DateInput } from '../../common/DateInput';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';

interface SportsRegistrationTabProps {
  lookups: SportsLookupsResponse;
  disciplines: SportDisciplineDto[];
  coaches: SportsCoachDto[];
  academicYear: string;
  branch: string;
  canApprove: boolean;
  canRegister: boolean;
  onChanged?: () => void;
}

export const SportsRegistrationTab: React.FC<SportsRegistrationTabProps> = ({
  lookups,
  disciplines,
  coaches,
  academicYear,
  branch,
  canApprove,
  canRegister,
  onChanged,
}) => {
  const { addToast } = useToast();
  const [items, setItems] = useState<SportsRegistrationDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [ayFilter, setAyFilter] = useState(academicYear || '');
  const [sportFilter, setSportFilter] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SportsRegistrationDto | null>(null);
  const [deletingItem, setDeletingItem] = useState<SportsRegistrationDto | null>(null);
  const [historyStudent, setHistoryStudent] = useState<{ name: string; data: any } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    academicYear: academicYear || lookups.academicYears[0] || '2026-27',
    studentId: '',
    sportId: '',
    registrationDate: new Date().toISOString().split('T')[0],
    participationCategory: 'School Squad',
    skillLevel: 'Beginner' as 'Beginner' | 'Intermediate' | 'Advanced',
    previousExperience: '',
    previousAchievements: '',
    medicalFitnessStatus: 'Fit',
    parentConsent: true,
    assignedCoachId: '',
    registrationStatus: 'Pending' as 'Pending' | 'Approved' | 'Rejected',
    remarks: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSportsRegistrationsApi({
        academicYear: ayFilter,
        sportId: sportFilter,
        className: classFilter,
        section: sectionFilter,
        status: statusFilter,
        search,
        branch,
        page,
        pageSize,
      });
      setItems(res?.data || []);
      setTotal(res?.total ?? (res?.data?.length || 0));
    } catch (err: any) {
      addToast('error', 'Failed', err?.message || 'Could not load sports registrations.');
    } finally {
      setLoading(false);
    }
  }, [ayFilter, sportFilter, classFilter, sectionFilter, statusFilter, search, branch, page, addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const studentOptions = useMemo(
    () =>
      (lookups.students || []).map((s) => ({
        value: String(s.studentId),
        label: s.studentName,
        code: s.admissionNumber,
        sublabel: `${s.className}-${s.sectionName} • ${s.gender || 'N/A'}`,
      })),
    [lookups.students]
  );

  const selectedStudentObj = useMemo(
    () => lookups.students.find((s) => String(s.studentId) === form.studentId) || null,
    [lookups.students, form.studentId]
  );

  const openAdd = () => {
    setEditingItem(null);
    setFormError(null);
    setForm({
      academicYear: ayFilter || academicYear || lookups.academicYears[0] || '2026-27',
      studentId: '',
      sportId: disciplines[0] ? String(disciplines[0].sportId) : '',
      registrationDate: new Date().toISOString().split('T')[0],
      participationCategory: 'School Squad',
      skillLevel: 'Beginner',
      previousExperience: '',
      previousAchievements: '',
      medicalFitnessStatus: 'Fit',
      parentConsent: true,
      assignedCoachId: '',
      registrationStatus: canApprove ? 'Approved' : 'Pending',
      remarks: '',
    });
    setIsModalOpen(true);
  };

  const openEdit = (reg: SportsRegistrationDto) => {
    setEditingItem(reg);
    setFormError(null);
    setForm({
      academicYear: reg.academicYear,
      studentId: String(reg.studentId),
      sportId: String(reg.sportId),
      registrationDate: reg.registrationDate ? reg.registrationDate.split('T')[0] : '',
      participationCategory: reg.participationCategory || '',
      skillLevel: reg.skillLevel,
      previousExperience: reg.previousExperience || '',
      previousAchievements: reg.previousAchievements || '',
      medicalFitnessStatus: reg.medicalFitnessStatus || 'Fit',
      parentConsent: reg.parentConsent,
      assignedCoachId: reg.assignedCoachId ? String(reg.assignedCoachId) : '',
      registrationStatus: reg.registrationStatus,
      remarks: reg.remarks || '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.studentId || !form.sportId) {
      setFormError('Please select both Student and Sport.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        academicYear: form.academicYear,
        studentId: Number(form.studentId),
        sportId: Number(form.sportId),
        registrationDate: form.registrationDate || undefined,
        participationCategory: form.participationCategory,
        skillLevel: form.skillLevel,
        previousExperience: form.previousExperience,
        previousAchievements: form.previousAchievements,
        medicalFitnessStatus: form.medicalFitnessStatus,
        parentConsent: form.parentConsent,
        assignedCoachId: form.assignedCoachId ? Number(form.assignedCoachId) : undefined,
        registrationStatus: form.registrationStatus,
        remarks: form.remarks,
        branchName: branch,
      };
      if (editingItem) {
        await updateSportsRegistrationApi(editingItem.registrationId, payload);
        addToast('success', 'Registration Updated', 'Student registration saved.');
      } else {
        await createSportsRegistrationApi(payload);
        addToast('success', 'Student Registered', 'Sports registration submitted successfully.');
      }
      setIsModalOpen(false);
      loadData();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Registration failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (reg: SportsRegistrationDto, status: 'Approved' | 'Rejected') => {
    try {
      await updateRegistrationStatusApi(reg.registrationId, { status });
      addToast('success', `Registration ${status}`, `${reg.studentName} (${reg.sportName}) marked ${status}.`);
      loadData();
      onChanged?.();
    } catch (err: any) {
      addToast('error', 'Action Failed', err?.message || 'Could not update status.');
    }
  };

  const openHistory = async (studentId: number, name: string) => {
    try {
      const res = await fetchStudentSportsHistoryApi(studentId);
      setHistoryStudent({ name, data: res?.data });
    } catch (err: any) {
      addToast('error', 'Error', err?.message || 'Could not load student sports history.');
    }
  };

  const handleDelete = async () => {
    if (!deletingItem) return;
    try {
      await deleteSportsRegistrationApi(deletingItem.registrationId);
      addToast('info', 'Registration Deleted', 'Removed student sports registration.');
      setDeletingItem(null);
      loadData();
      onChanged?.();
    } catch (err: any) {
      addToast('error', 'Delete Failed', err?.message || 'Failed to delete registration.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="glass-card p-4 rounded-3xl border border-slate-200/70 dark:border-slate-800 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search student, admission no, sport..."
              className="w-full pl-10 pr-4 py-2 rounded-2xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold outline-none"
            />
          </div>

          <select value={ayFilter} onChange={(e) => { setAyFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-2xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold">
            <option value="">All Academic Years</option>
            {lookups.academicYears.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>

          <select value={sportFilter} onChange={(e) => { setSportFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-2xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold">
            <option value="">All Sports</option>
            {disciplines.map((d) => <option key={d.sportId} value={d.sportId}>{d.sportName}</option>)}
          </select>

          <select value={classFilter} onChange={(e) => { setClassFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-2xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold">
            <option value="All">All Classes</option>
            {lookups.classes.map((c) => <option key={c.classId} value={c.className}>{c.className}</option>)}
          </select>

          <select value={sectionFilter} onChange={(e) => { setSectionFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-2xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold">
            <option value="All">All Sections</option>
            {Array.from(new Set(lookups.sections.map((s) => s.sectionName))).map((sec) => <option key={sec} value={sec}>{sec}</option>)}
          </select>

          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-2xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold">
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>

        {canRegister && (
          <button type="button" onClick={openAdd} className="px-4 py-2 rounded-2xl btn-glass-primary text-xs font-extrabold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer">
            <UserPlus className="w-4 h-4" />
            <span>Register Student</span>
          </button>
        )}
      </div>

      {/* Table */}
      <div className="glass-card rounded-3xl border border-slate-200/70 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <LoadingSpinner text="Loading registrations..." />
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <UserPlus className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-black text-slate-800 dark:text-white">No Sports Registrations Found</p>
            <p className="text-xs text-slate-500 mt-1">Register enrolled students from Student Master into one or more sports.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 font-black uppercase text-[10px] tracking-wider border-b border-slate-200/70 dark:border-slate-800">
                <tr>
                  <th className="p-3.5">Reg ID</th>
                  <th className="p-3.5">Student Details</th>
                  <th className="p-3.5">Class / Gender</th>
                  <th className="p-3.5">Sport</th>
                  <th className="p-3.5">Skill / Fitness</th>
                  <th className="p-3.5">Coach</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                {items.map((reg) => (
                  <tr key={reg.registrationId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="p-3.5 font-mono text-[11px] font-bold text-slate-500">{reg.registrationCode}</td>
                    <td className="p-3.5">
                      <div className="font-extrabold text-slate-900 dark:text-white">{reg.studentName}</div>
                      <div className="text-[10px] font-mono text-slate-400">{reg.admissionNumber} • {reg.academicYear}</div>
                    </td>
                    <td className="p-3.5">
                      <div className="font-bold">{reg.className} {reg.sectionName}</div>
                      <div className="text-[10px] text-slate-400">{reg.gender || '—'} • DOB: {reg.dateOfBirth ? formatToDDMMYYYY(reg.dateOfBirth) : '—'}</div>
                    </td>
                    <td className="p-3.5 font-bold text-sky-600 dark:text-sky-400">{reg.sportName}</td>
                    <td className="p-3.5">
                      <span className="font-bold">{reg.skillLevel}</span>
                      <div className="text-[10px] text-slate-400">Medical: {reg.medicalFitnessStatus} • Consent: {reg.parentConsent ? 'Yes' : 'No'}</div>
                    </td>
                    <td className="p-3.5 font-semibold text-slate-600 dark:text-slate-300">{reg.assignedCoachName || 'Unassigned'}</td>
                    <td className="p-3.5">
                      <span className={`px-2.5 py-0.5 rounded-xl text-[10px] font-black ${
                        reg.registrationStatus === 'Approved' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' :
                        reg.registrationStatus === 'Rejected' ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300' :
                        'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}>
                        {reg.registrationStatus}
                      </span>
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => openHistory(reg.studentId, reg.studentName)} className="p-1.5 rounded-xl btn-glass-secondary text-indigo-600 cursor-pointer" title="Student Sports History">
                          <History className="w-3.5 h-3.5" />
                        </button>
                        {canApprove && reg.registrationStatus === 'Pending' && (
                          <>
                            <button type="button" onClick={() => handleQuickStatus(reg, 'Approved')} className="p-1.5 rounded-xl btn-glass-secondary text-emerald-600 cursor-pointer" title="Approve">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => handleQuickStatus(reg, 'Rejected')} className="p-1.5 rounded-xl btn-glass-secondary text-rose-500 cursor-pointer" title="Reject">
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {canApprove && (
                          <>
                            <button type="button" onClick={() => openEdit(reg)} className="p-1.5 rounded-xl btn-glass-secondary text-sky-600 cursor-pointer" title="Edit">
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => setDeletingItem(reg)} className="p-1.5 rounded-xl btn-glass-secondary text-rose-500 cursor-pointer" title="Delete">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Pagination currentPage={page} totalItems={total} itemsPerPage={pageSize} onPageChange={setPage} label="registrations" />

      {/* Registration Modal */}
      {isModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-md" onClick={() => setIsModalOpen(false)}>
            <div className="glass-surface rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  {editingItem ? 'Edit Sports Registration' : 'Student Sports Registration'}
                </h3>
                <button type="button" onClick={() => setIsModalOpen(false)} className="w-8 h-8 rounded-full btn-glass-secondary flex items-center justify-center cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {formError && <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-xs font-bold text-rose-600">{formError}</div>}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Academic Year *</label>
                    <select value={form.academicYear} onChange={(e) => setForm((p) => ({ ...p, academicYear: e.target.value }))} className="w-full px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                      {lookups.academicYears.map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Sport *</label>
                    <select value={form.sportId} onChange={(e) => setForm((p) => ({ ...p, sportId: e.target.value }))} className="w-full px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold" required>
                      <option value="">-- Select Sport --</option>
                      {disciplines.filter((d) => d.status === 'Active').map((d) => <option key={d.sportId} value={d.sportId}>{d.sportName}</option>)}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Student Lookup (From Student Master) *</label>
                  <SearchableSelect options={studentOptions} value={form.studentId} onChange={(v) => setForm((p) => ({ ...p, studentId: v }))} placeholder="Search by student name or admission number..." />
                </div>

                {selectedStudentObj && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-2xl bg-sky-500/10 border border-sky-500/20 text-xs">
                    <div><span className="text-[10px] text-slate-500 block">Admission No</span><strong>{selectedStudentObj.admissionNumber}</strong></div>
                    <div><span className="text-[10px] text-slate-500 block">Class & Sec</span><strong>{selectedStudentObj.className} - {selectedStudentObj.sectionName}</strong></div>
                    <div><span className="text-[10px] text-slate-500 block">Gender</span><strong>{selectedStudentObj.gender || '—'}</strong></div>
                    <div><span className="text-[10px] text-slate-500 block">DOB</span><strong>{selectedStudentObj.dateOfBirth ? formatToDDMMYYYY(selectedStudentObj.dateOfBirth) : '—'}</strong></div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Registration Date</label>
                    <DateInput value={form.registrationDate} onChange={(e) => setForm((p) => ({ ...p, registrationDate: e.target.value }))} className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Skill Level</label>
                    <select value={form.skillLevel} onChange={(e) => setForm((p) => ({ ...p, skillLevel: e.target.value as any }))} className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                      <option value="Beginner">Beginner</option>
                      <option value="Intermediate">Intermediate</option>
                      <option value="Advanced">Advanced</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Participation Category</label>
                    <input type="text" value={form.participationCategory} onChange={(e) => setForm((p) => ({ ...p, participationCategory: e.target.value }))} placeholder="School Squad / Recreational" className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Medical Fitness Status</label>
                    <select value={form.medicalFitnessStatus} onChange={(e) => setForm((p) => ({ ...p, medicalFitnessStatus: e.target.value }))} className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                      <option value="Fit">Medically Fit</option>
                      <option value="Conditional">Conditional / Minor Restriction</option>
                      <option value="Pending Check">Pending Medical Check</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Assigned Coach</label>
                    <select value={form.assignedCoachId} onChange={(e) => setForm((p) => ({ ...p, assignedCoachId: e.target.value }))} className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                      <option value="">-- Unassigned --</option>
                      {coaches.filter((c) => c.status === 'Active').map((c) => <option key={c.coachId} value={c.coachId}>{c.coachName}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Status</label>
                    <select value={form.registrationStatus} onChange={(e) => setForm((p) => ({ ...p, registrationStatus: e.target.value as any }))} disabled={!canApprove} className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-60">
                      <option value="Pending">Pending</option>
                      <option value="Approved">Approved</option>
                      <option value="Rejected">Rejected</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Previous Experience</label>
                    <input type="text" value={form.previousExperience} onChange={(e) => setForm((p) => ({ ...p, previousExperience: e.target.value }))} placeholder="e.g. 2 years school cricket" className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Previous Achievements</label>
                    <input type="text" value={form.previousAchievements} onChange={(e) => setForm((p) => ({ ...p, previousAchievements: e.target.value }))} placeholder="e.g. Inter-house runner up" className="w-full px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold" />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={form.parentConsent} onChange={(e) => setForm((p) => ({ ...p, parentConsent: e.target.checked }))} className="rounded" />
                  <span>Parent / Guardian Consent Obtained</span>
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 rounded-2xl btn-glass-secondary text-xs font-bold cursor-pointer">Cancel</button>
                  <button type="submit" disabled={saving} className="px-5 py-2 rounded-2xl btn-glass-primary text-xs font-extrabold cursor-pointer">
                    {saving ? 'Saving...' : editingItem ? 'Update Registration' : 'Submit Registration'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* History Modal */}
      {historyStudent &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md" onClick={() => setHistoryStudent(null)}>
            <div className="glass-surface rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-black text-slate-900 dark:text-white">Sports History — {historyStudent.name}</h3>
                <button type="button" onClick={() => setHistoryStudent(null)} className="w-8 h-8 rounded-full btn-glass-secondary flex items-center justify-center cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase text-slate-500">Registrations</h4>
                {(historyStudent.data?.registrations || []).length === 0 ? <p className="text-xs text-slate-400">No registrations.</p> : (
                  <div className="space-y-1.5">
                    {historyStudent.data.registrations.map((r: any) => (
                      <div key={r.registrationId} className="p-2.5 rounded-xl bg-white/60 dark:bg-slate-900/50 text-xs flex justify-between">
                        <span><strong>{r.sportName}</strong> ({r.academicYear}) • {r.skillLevel}</span>
                        <span className="font-bold">{r.registrationStatus}</span>
                      </div>
                    ))}
                  </div>
                )}
                <h4 className="text-xs font-black uppercase text-slate-500 pt-2">Achievements</h4>
                {(historyStudent.data?.achievements || []).length === 0 ? <p className="text-xs text-slate-400">No achievements yet.</p> : (
                  <div className="space-y-1.5">
                    {historyStudent.data.achievements.map((a: any) => (
                      <div key={a.achievementId} className="p-2.5 rounded-xl bg-amber-500/10 text-xs flex justify-between">
                        <span><strong>{a.achievementTitle}</strong> • {a.sportName} ({a.competitionLevel})</span>
                        <span className="font-black text-amber-600">{a.position} ({a.medalType})</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      <ConfirmModal
        isOpen={!!deletingItem}
        title="Delete Registration"
        message={`Remove sports registration for "${deletingItem?.studentName}" (${deletingItem?.sportName})?`}
        confirmLabel="Delete"
        variant="danger"
        onCancel={() => setDeletingItem(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
};
