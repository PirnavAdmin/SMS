import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Shield, Plus, Search, Edit2, Trash2, Eye, Users, Award, Crown, UserPlus, X
} from 'lucide-react';
import {
  SportDisciplineDto,
  SportsCoachDto,
  SportsLookupsResponse,
  SportsTeamDto,
  createSportsTeamApi,
  deleteSportsTeamApi,
  fetchSportsTeamsApi,
  getLocalTodayIso,
  updateSportsTeamApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { SearchableSelect } from '../../common/SearchableSelect';
import { DateInput } from '../../common/DateInput';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { Badge } from '../../common/Badge';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';
import { SPORTS_UI } from './sportsStyles';

interface SportsTeamsTabProps {
  lookups: SportsLookupsResponse;
  disciplines: SportDisciplineDto[];
  coaches: SportsCoachDto[];
  academicYear: string;
  branch: string;
  canManage: boolean;
  onChanged?: () => void;
}

interface MemberDraft {
  studentId: number;
  admissionNumber: string;
  studentName: string;
  className: string;
  sectionName: string;
  gender?: string;
  position: string;
  jerseyNumber: string;
  memberRole: string;
  fitnessStatus: string;
}

export const SportsTeamsTab: React.FC<SportsTeamsTabProps> = ({
  lookups,
  disciplines,
  coaches,
  academicYear,
  branch,
  canManage,
  onChanged,
}) => {
  const { addToast } = useToast();
  const [items, setItems] = useState<SportsTeamDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [ayFilter, setAyFilter] = useState(academicYear || '');
  const [sportFilter, setSportFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewingTeam, setViewingTeam] = useState<SportsTeamDto | null>(null);
  const [editingTeam, setEditingTeam] = useState<SportsTeamDto | null>(null);
  const [deletingTeam, setDeletingTeam] = useState<SportsTeamDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    teamName: '',
    academicYear: '',
    sportId: '',
    teamCategory: '' as '' | 'Boys' | 'Girls' | 'Mixed',
    classGroup: '',
    section: '',
    ageCategory: '',
    captainStudentId: '',
    viceCaptainStudentId: '',
    assignedCoachId: '',
    maxTeamSize: '',
    formationDate: '',
    teamStatus: '' as '' | 'Active' | 'Inactive' | 'Archived',
  });
  const [membersDraft, setMembersDraft] = useState<MemberDraft[]>([]);
  const [memberPickerId, setMemberPickerId] = useState('');

  useEffect(() => {
    setAyFilter(academicYear || '');
  }, [academicYear]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSportsTeamsApi({
        academicYear: ayFilter,
        sportId: sportFilter ? Number(sportFilter) : undefined,
        status: statusFilter,
        search,
        branch,
        page,
        pageSize,
      });
      setItems(Array.isArray(res?.data) ? res.data : []);
      setTotal(Number(res?.total || 0));
    } catch (err: any) {
      addToast(err?.message || 'Failed to load teams.', 'error');
    } finally {
      setLoading(false);
    }
  }, [ayFilter, sportFilter, statusFilter, search, branch, page, addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedSport = useMemo(
    () => disciplines.find((d) => String(d.sportId) === form.sportId),
    [disciplines, form.sportId],
  );

  const studentOptions = useMemo(() => {
    const existingIds = new Set(membersDraft.map((m) => m.studentId));
    return lookups.students
      .filter((s) => !existingIds.has(s.studentId))
      .map((s) => ({
        value: String(s.studentId),
        label: `${s.studentName} (${s.admissionNumber}) - ${s.className} ${s.sectionName}`,
      }));
  }, [lookups.students, membersDraft]);

  const sportOptions = useMemo(
    () => disciplines.map((d) => ({ value: String(d.sportId), label: `${d.sportName} (Max ${d.maxPlayers})` })),
    [disciplines],
  );

  const coachOptions = useMemo(
    () => coaches.map((c) => ({ value: String(c.coachId), label: `${c.coachName} (${c.designation})` })),
    [coaches],
  );

  const classOptions = useMemo(
    () => [
      { value: 'All Classes', label: 'All Classes' },
      ...lookups.classes.map((c) => ({ value: c.className, label: c.className })),
    ],
    [lookups.classes],
  );

  const sectionOptions = useMemo(() => {
    const cls = lookups.classes.find((c) => c.className === form.classGroup);
    const secs = cls
      ? lookups.sections.filter((s) => s.classId === cls.classId)
      : lookups.sections;
    const uniqueNames = Array.from(new Set(secs.map((s) => s.sectionName)));
    return uniqueNames.map((name) => ({ value: name, label: name }));
  }, [lookups.classes, lookups.sections, form.classGroup]);

  const openCreate = () => {
    setEditingTeam(null);
    setFormError(null);
    setForm({
      teamName: '',
      academicYear: '',
      sportId: '',
      teamCategory: '',
      classGroup: '',
      section: '',
      ageCategory: '',
      captainStudentId: '',
      viceCaptainStudentId: '',
      assignedCoachId: '',
      maxTeamSize: '',
      formationDate: '',
      teamStatus: '',
    });
    setMembersDraft([]);
    setMemberPickerId('');
    setIsModalOpen(true);
  };

  const openEdit = (team: SportsTeamDto) => {
    setEditingTeam(team);
    setFormError(null);
    setForm({
      teamName: team.teamName,
      academicYear: team.academicYear,
      sportId: String(team.sportId),
      teamCategory: team.teamCategory,
      classGroup: team.classGroup || '',
      section: team.section || '',
      ageCategory: team.ageCategory || '',
      captainStudentId: team.captainStudentId ? String(team.captainStudentId) : '',
      viceCaptainStudentId: team.viceCaptainStudentId ? String(team.viceCaptainStudentId) : '',
      assignedCoachId: team.assignedCoachId ? String(team.assignedCoachId) : '',
      maxTeamSize: String(team.maxTeamSize),
      formationDate: team.formationDate ? String(team.formationDate).split('T')[0] : getLocalTodayIso(),
      teamStatus: team.teamStatus,
    });
    setMembersDraft(
      (team.members || []).map((m) => ({
        studentId: m.studentId,
        admissionNumber: m.admissionNumber,
        studentName: m.studentName,
        className: m.className,
        sectionName: m.sectionName,
        gender: m.gender,
        position: m.position || '',
        jerseyNumber: m.jerseyNumber || '',
        memberRole: m.memberRole || 'Player',
        fitnessStatus: m.fitnessStatus || 'Fit',
      })),
    );
    setMemberPickerId('');
    setIsModalOpen(true);
  };

  const handleAddMember = () => {
    if (!memberPickerId) return;
    const stu = lookups.students.find((s) => String(s.studentId) === memberPickerId);
    if (!stu) return;

    const maxAllowed = Number(form.maxTeamSize) || selectedSport?.maxPlayers || 15;
    if (membersDraft.length >= maxAllowed) {
      setFormError(`Maximum team size (${maxAllowed}) reached for this sport.`);
      return;
    }
    if (membersDraft.some((m) => m.studentId === stu.studentId)) return;

    setFormError(null);
    setMembersDraft((prev) => [
      ...prev,
      {
        studentId: stu.studentId,
        admissionNumber: stu.admissionNumber,
        studentName: stu.studentName,
        className: stu.className,
        sectionName: stu.sectionName,
        gender: stu.gender,
        position: '',
        jerseyNumber: String(prev.length + 1),
        memberRole: 'Player',
        fitnessStatus: 'Fit',
      },
    ]);
    setMemberPickerId('');
  };

  const handleRemoveMember = (studentId: number) => {
    setMembersDraft((prev) => prev.filter((m) => m.studentId !== studentId));
    if (form.captainStudentId === String(studentId)) {
      setForm((p) => ({ ...p, captainStudentId: '' }));
    }
    if (form.viceCaptainStudentId === String(studentId)) {
      setForm((p) => ({ ...p, viceCaptainStudentId: '' }));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.teamName.trim()) {
      setFormError('Team name is required.');
      return;
    }
    if (!form.academicYear) {
      setFormError('Please select Academic Year.');
      return;
    }
    if (!form.sportId) {
      setFormError('Please select a sport.');
      return;
    }
    if (!form.teamCategory || !form.teamStatus) {
      setFormError('Please select Team Category and Team Status.');
      return;
    }
    const maxSize = parseInt(form.maxTeamSize, 10);
    if (!Number.isFinite(maxSize) || maxSize < 1) {
      setFormError('Please enter a valid Max Team Size (>= 1).');
      return;
    }
    if (selectedSport && maxSize > selectedSport.maxPlayers) {
      setFormError(`Team size cannot exceed ${selectedSport.maxPlayers} players defined in Sports Management for ${selectedSport.sportName}.`);
      return;
    }
    if (membersDraft.length > maxSize) {
      setFormError(`Current squad has ${membersDraft.length} players, exceeding maximum size ${maxSize}.`);
      return;
    }
    if (
      form.captainStudentId &&
      form.viceCaptainStudentId &&
      form.captainStudentId === form.viceCaptainStudentId
    ) {
      setFormError('Captain and Vice-Captain cannot be the same student.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        teamName: form.teamName.trim(),
        academicYear: form.academicYear,
        sportId: Number(form.sportId),
        teamCategory: form.teamCategory,
        classGroup: form.classGroup.trim() || null,
        section: form.section.trim() || null,
        ageCategory: form.ageCategory.trim() || null,
        captainStudentId: form.captainStudentId ? Number(form.captainStudentId) : null,
        viceCaptainStudentId: form.viceCaptainStudentId ? Number(form.viceCaptainStudentId) : null,
        assignedCoachId: form.assignedCoachId ? Number(form.assignedCoachId) : null,
        maxTeamSize: maxSize,
        formationDate: form.formationDate || undefined,
        teamStatus: form.teamStatus,
        branchName: branch && branch !== 'All Branches' ? branch : undefined,
        members: membersDraft.map((m) => ({
          studentId: m.studentId,
          position: m.position || null,
          jerseyNumber: m.jerseyNumber || null,
          memberRole:
            String(m.studentId) === form.captainStudentId
              ? 'Captain'
              : String(m.studentId) === form.viceCaptainStudentId
                ? 'Vice Captain'
                : m.memberRole || 'Player',
          fitnessStatus: m.fitnessStatus || 'Fit',
        })),
      };

      if (editingTeam) {
        await updateSportsTeamApi(editingTeam.teamId, payload);
        addToast('Team updated successfully.', 'success');
      } else {
        await createSportsTeamApi(payload);
        addToast('Team created successfully.', 'success');
      }
      setIsModalOpen(false);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save team.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingTeam) return;
    setSaving(true);
    try {
      await deleteSportsTeamApi(deletingTeam.teamId);
      addToast('Team deleted successfully.', 'success');
      setDeletingTeam(null);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast(err?.message || 'Failed to delete team.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const statusVariant = (s: string): 'success' | 'warning' | 'neutral' => {
    if (s === 'Active') return 'success';
    if (s === 'Archived') return 'warning';
    return 'neutral';
  };

  return (
    <div className="space-y-4">
      <div className={`${SPORTS_UI.panel} flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[210px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search team name, code..."
              className={SPORTS_UI.searchInput}
            />
          </div>
          <select
            value={ayFilter}
            onChange={(e) => { setAyFilter(e.target.value); setPage(1); }}
            className={SPORTS_UI.filterSelect}
          >
            <option value="">All Academic Years</option>
            {lookups.academicYears.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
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
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className={SPORTS_UI.filterSelect}
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
            <option value="Archived">Archived</option>
          </select>
        </div>

        {canManage && (
          <button
            onClick={openCreate}
            className={SPORTS_UI.btnPrimary}
          >
            <Plus className="w-4 h-4" /> Create Team
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSpinner text="Loading Teams..." />
      ) : items.length === 0 ? (
        <div className={SPORTS_UI.emptyState}>
          <div className={SPORTS_UI.emptyIconBox}>
            <Shield className="w-6 h-6" />
          </div>
          <h3 className={SPORTS_UI.emptyTitle}>No Teams Found</h3>
          <p className={SPORTS_UI.emptyText}>Create school teams and build squads for tournaments and sports programs.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {items.map((team) => (
              <div
                key={team.teamId}
                className={`${SPORTS_UI.card} p-4 sm:p-5 flex flex-col justify-between transition-all hover:shadow-md`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={SPORTS_UI.codePill}>
                          {team.teamCode}
                        </span>
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {team.academicYear}
                        </span>
                      </div>
                      <h4 className={`${SPORTS_UI.cardHeading} mt-2`}>{team.teamName}</h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                        {team.sportName} • {team.teamCategory} {team.ageCategory ? `• ${team.ageCategory}` : ''}
                      </p>
                    </div>
                    <Badge variant={statusVariant(team.teamStatus)} showDot>
                      {team.teamStatus}
                    </Badge>
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium"><Crown className="w-3.5 h-3.5 text-amber-500" /> Captain</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">{team.captainName || 'Not assigned'}</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Vice-Captain</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">{team.viceCaptainName || 'Not assigned'}</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Coach</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">{team.assignedCoachName || 'Unassigned'}</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium"><Users className="w-3.5 h-3.5 text-sky-500" /> Squad Size</span>
                      <span className="font-extrabold text-slate-900 dark:text-white">{team.membersCount} / {team.maxTeamSize}</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium"><Award className="w-3.5 h-3.5 text-emerald-500" /> Achievements</span>
                      <span className="font-extrabold text-emerald-600 dark:text-emerald-400">{team.achievementsCount}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    onClick={() => setViewingTeam(team)}
                    className={`${SPORTS_UI.btnSecondary} flex-1 py-1.5`}
                  >
                    <Eye className="w-3.5 h-3.5" /> View Squad
                  </button>
                  {canManage && (
                    <>
                      <button
                        onClick={() => openEdit(team)}
                        className={SPORTS_UI.iconBtnEdit}
                        title="Edit Team"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeletingTeam(team)}
                        className={SPORTS_UI.iconBtnDelete}
                        title="Delete Team"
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
            label="teams"
          />
        </>
      )}

      {/* View Squad Modal */}
      {viewingTeam && createPortal(
        <div className={SPORTS_UI.modalBackdrop}>
          <div className={`${SPORTS_UI.modalBox} max-w-3xl`}>
            <div className={SPORTS_UI.modalHeader}>
              <div>
                <h3 className={SPORTS_UI.modalTitle}>{viewingTeam.teamName} ({viewingTeam.teamCode})</h3>
                <p className={SPORTS_UI.modalSubtitle}>
                  {viewingTeam.sportName} • {viewingTeam.academicYear} • Formed {formatToDDMMYYYY(viewingTeam.formationDate)}
                </p>
              </div>
              <button onClick={() => setViewingTeam(null)} className={SPORTS_UI.modalCloseBtn}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className={SPORTS_UI.modalBody}>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className={SPORTS_UI.subPanel}>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Captain</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">{viewingTeam.captainName || 'N/A'}</div>
                </div>
                <div className={SPORTS_UI.subPanel}>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Vice-Captain</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">{viewingTeam.viceCaptainName || 'N/A'}</div>
                </div>
                <div className={SPORTS_UI.subPanel}>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Coach</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">{viewingTeam.assignedCoachName || 'Unassigned'}</div>
                </div>
                <div className={SPORTS_UI.subPanel}>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Class / Section</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">{viewingTeam.classGroup || 'Open'} {viewingTeam.section || ''}</div>
                </div>
              </div>

              <div>
                <h4 className={`${SPORTS_UI.groupLabel} mb-2`}>
                  Team Member Profiles ({viewingTeam.members.length} / {viewingTeam.maxTeamSize})
                </h4>
                {viewingTeam.members.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center font-medium">No players added to this team yet.</p>
                ) : (
                  <div className={SPORTS_UI.tableWrapper}>
                    <div className="overflow-x-auto">
                      <table className={SPORTS_UI.table}>
                        <thead>
                          <tr className={SPORTS_UI.theadTr}>
                            <th className={SPORTS_UI.th}>Adm No</th>
                            <th className={SPORTS_UI.th}>Student Name</th>
                            <th className={SPORTS_UI.th}>Class</th>
                            <th className={SPORTS_UI.th}>Role</th>
                            <th className={SPORTS_UI.th}>Jersey #</th>
                            <th className={SPORTS_UI.th}>Position</th>
                            <th className={SPORTS_UI.th}>Fitness</th>
                          </tr>
                        </thead>
                        <tbody className={SPORTS_UI.tbody}>
                          {viewingTeam.members.map((m) => (
                            <tr key={m.teamMemberId} className={SPORTS_UI.tr}>
                              <td className={`${SPORTS_UI.td} font-mono font-semibold`}>{m.admissionNumber}</td>
                              <td className={`${SPORTS_UI.td} font-bold text-slate-900 dark:text-white`}>{m.studentName}</td>
                              <td className={SPORTS_UI.td}>{m.className} {m.sectionName}</td>
                              <td className={SPORTS_UI.td}>
                                <Badge
                                  size="sm"
                                  variant={m.memberRole === 'Captain' ? 'warning' : m.memberRole === 'Vice Captain' ? 'info' : 'neutral'}
                                >
                                  {m.memberRole}
                                </Badge>
                              </td>
                              <td className={SPORTS_UI.td}>{m.jerseyNumber || '—'}</td>
                              <td className={SPORTS_UI.td}>{m.position || '—'}</td>
                              <td className={SPORTS_UI.td}>{m.fitnessStatus}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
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
        <div className={SPORTS_UI.modalBackdrop}>
          <div className={`${SPORTS_UI.modalBox} max-w-4xl`}>
            <div className={SPORTS_UI.modalHeader}>
              <h3 className={SPORTS_UI.modalTitle}>
                {editingTeam ? `Edit Team — ${editingTeam.teamCode}` : 'Create Sports Team'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className={SPORTS_UI.modalCloseBtn}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs">
              {formError && (
                <div className={SPORTS_UI.formError}>
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className={SPORTS_UI.label}>Team Name <span className="text-rose-500">*</span></label>
                  <input
                    type="text"
                    value={form.teamName}
                    onChange={(e) => setForm({ ...form, teamName: e.target.value })}
                    placeholder="e.g., U-14 Cricket Spartans"
                    className={SPORTS_UI.input}
                    required
                  />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Academic Year <span className="text-rose-500">*</span></label>
                  <select
                    value={form.academicYear}
                    onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                    className={SPORTS_UI.select}
                    required
                  >
                    <option value="">Select Academic Year</option>
                    {lookups.academicYears.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Sport <span className="text-rose-500">*</span></label>
                  <SearchableSelect
                    options={sportOptions}
                    value={form.sportId}
                    onChange={(val) => setForm((prev) => ({ ...prev, sportId: val }))}
                    placeholder="Select sport"
                  />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Team Category</label>
                  <select
                    value={form.teamCategory}
                    onChange={(e) => setForm({ ...form, teamCategory: e.target.value as any })}
                    className={SPORTS_UI.select}
                    required
                  >
                    <option value="">Select Category</option>
                    <option value="Boys">Boys</option>
                    <option value="Girls">Girls</option>
                    <option value="Mixed">Mixed</option>
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Class Group</label>
                  <SearchableSelect
                    options={classOptions}
                    value={form.classGroup}
                    onChange={(val) => setForm({ ...form, classGroup: val })}
                    placeholder="Select class or open"
                    allowCustom
                  />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Section</label>
                  <SearchableSelect
                    options={sectionOptions}
                    value={form.section}
                    onChange={(val) => setForm({ ...form, section: val })}
                    placeholder="Optional section"
                    allowCustom
                  />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Age Category</label>
                  <input
                    type="text"
                    value={form.ageCategory}
                    onChange={(e) => setForm({ ...form, ageCategory: e.target.value })}
                    placeholder="e.g., Under-14"
                    className={SPORTS_UI.input}
                  />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Assigned Coach</label>
                  <SearchableSelect
                    options={coachOptions}
                    value={form.assignedCoachId}
                    onChange={(val) => setForm({ ...form, assignedCoachId: val })}
                    placeholder="Select coach"
                  />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>
                    Max Team Size {selectedSport ? `(Sport max: ${selectedSport.maxPlayers})` : ''}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={selectedSport?.maxPlayers || 60}
                    value={form.maxTeamSize}
                    onChange={(e) => setForm({ ...form, maxTeamSize: e.target.value })}
                    className={SPORTS_UI.input}
                  />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Formation Date</label>
                  <DateInput
                    value={form.formationDate}
                    onChange={(e) => setForm({ ...form, formationDate: e.target.value })}
                    className={`${SPORTS_UI.input} font-mono`}
                  />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Team Status</label>
                  <select
                    value={form.teamStatus}
                    onChange={(e) => setForm({ ...form, teamStatus: e.target.value as any })}
                    className={SPORTS_UI.select}
                    required
                  >
                    <option value="">Select Status</option>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                    <option value="Archived">Archived</option>
                  </select>
                </div>
              </div>

              {/* Squad Builder */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className={SPORTS_UI.groupLabel}>
                      Team Members ({membersDraft.length} / {form.maxTeamSize || 15})
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">Add students from Student Master and designate Captain & Vice-Captain.</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex-1 min-w-[240px]">
                    <SearchableSelect
                      options={studentOptions}
                      value={memberPickerId}
                      onChange={setMemberPickerId}
                      placeholder="Search student by name or admission no..."
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddMember}
                    disabled={!memberPickerId}
                    className={SPORTS_UI.btnPrimary}
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Add Player
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className={SPORTS_UI.label}>Team Captain</label>
                    <select
                      value={form.captainStudentId}
                      onChange={(e) => {
                        const nextCap = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          captainStudentId: nextCap,
                          viceCaptainStudentId: prev.viceCaptainStudentId === nextCap ? '' : prev.viceCaptainStudentId,
                        }));
                      }}
                      className={SPORTS_UI.select}
                    >
                      <option value="">-- Select Captain from Squad --</option>
                      {membersDraft.map((m) => (
                        <option key={m.studentId} value={m.studentId}>{m.studentName} ({m.admissionNumber})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={SPORTS_UI.label}>Vice-Captain</label>
                    <select
                      value={form.viceCaptainStudentId}
                      onChange={(e) => {
                        const nextVc = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          viceCaptainStudentId: nextVc,
                          captainStudentId: prev.captainStudentId === nextVc ? '' : prev.captainStudentId,
                        }));
                      }}
                      className={SPORTS_UI.select}
                    >
                      <option value="">-- Select Vice-Captain from Squad --</option>
                      {membersDraft
                        .filter((m) => String(m.studentId) !== form.captainStudentId)
                        .map((m) => (
                          <option key={m.studentId} value={m.studentId}>{m.studentName} ({m.admissionNumber})</option>
                        ))}
                    </select>
                  </div>
                </div>

                {membersDraft.length > 0 && (
                  <div className={SPORTS_UI.tableWrapper}>
                    <div className="overflow-x-auto">
                      <table className={SPORTS_UI.table}>
                        <thead>
                          <tr className={SPORTS_UI.theadTr}>
                            <th className={SPORTS_UI.th}>Student</th>
                            <th className={SPORTS_UI.th}>Class</th>
                            <th className={SPORTS_UI.th}>Jersey #</th>
                            <th className={SPORTS_UI.th}>Position</th>
                            <th className={SPORTS_UI.th}>Fitness</th>
                            <th className={`${SPORTS_UI.th} text-right`}>Remove</th>
                          </tr>
                        </thead>
                        <tbody className={SPORTS_UI.tbody}>
                          {membersDraft.map((m, idx) => (
                            <tr key={m.studentId} className={SPORTS_UI.tr}>
                              <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">
                                {m.studentName}
                                <span className="text-[11px] font-medium text-slate-400 ml-1">({m.admissionNumber})</span>
                              </td>
                              <td className="py-2 px-3">{m.className} {m.sectionName}</td>
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={m.jerseyNumber}
                                  onChange={(e) => {
                                    const next = [...membersDraft];
                                    next[idx] = { ...next[idx], jerseyNumber: e.target.value };
                                    setMembersDraft(next);
                                  }}
                                  className="w-16 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-sky-500"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={m.position}
                                  placeholder="e.g. Striker"
                                  onChange={(e) => {
                                    const next = [...membersDraft];
                                    next[idx] = { ...next[idx], position: e.target.value };
                                    setMembersDraft(next);
                                  }}
                                  className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-sky-500"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <select
                                  value={m.fitnessStatus}
                                  onChange={(e) => {
                                    const next = [...membersDraft];
                                    next[idx] = { ...next[idx], fitnessStatus: e.target.value };
                                    setMembersDraft(next);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-sky-500 cursor-pointer"
                                >
                                  <option value="Fit">Fit</option>
                                  <option value="Recovering">Recovering</option>
                                  <option value="Medical Clearance Needed">Medical Clearance Needed</option>
                                </select>
                              </td>
                              <td className="py-2 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMember(m.studentId)}
                                  className={SPORTS_UI.iconBtnDelete}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              <div className={SPORTS_UI.modalFooter}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className={SPORTS_UI.btnSecondary}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={SPORTS_UI.btnPrimary}
                >
                  {saving ? 'Saving...' : editingTeam ? 'Save Team' : 'Create Team'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      <ConfirmModal
        isOpen={!!deletingTeam}
        title="Delete Sports Team"
        message={`Are you sure you want to delete "${deletingTeam?.teamName}"? This will remove team roster associations.`}
        confirmLabel="Delete Team"
        variant="danger"
        isLoading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeletingTeam(null)}
      />
    </div>
  );
};
