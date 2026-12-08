import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  UserCheck, Plus, Search, Edit2, Trash2, Activity, X, RefreshCw, AlertCircle, Info
} from 'lucide-react';
import {
  SportDisciplineDto,
  SportsCoachDto,
  SportsLookupsResponse,
  createSportsCoachApi,
  deleteSportsCoachApi,
  fetchCoachWorkloadApi,
  fetchEligibleSportsCoachStaffApi,
  fetchSportsCoachesApi,
  updateSportsCoachApi,
} from '../../../api/sports';
import { fetchStaffApi } from '../../../api/staff';
import { fetchClassesApi, fetchDepartmentsApi } from '../../../api/academic';
import { useToast } from '../../../context/ToastContext';
import { SearchableSelect } from '../../common/SearchableSelect';
import { MultiSelectSearchDropdown, MultiSelectOption } from '../../common/MultiSelectSearchDropdown';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { Badge } from '../../common/Badge';
import { SPORTS_UI } from './sportsStyles';

interface SportsCoachesTabProps {
  lookups: SportsLookupsResponse;
  disciplines: SportDisciplineDto[];
  academicYear?: string;
  branch: string;
  canManage: boolean;
  onChanged?: () => void;
}

const SPORTS_DEPT_WORD_REGEX = /\b(physical\s+education|phys\.?\s*ed\.?|sports?)\b/i;
const EXACT_SPORTS_DEPT_CODES = new Set(['pe', 'pes', 'ped', 'phy-ed', 'phyed', 'sports', 'spt']);

interface ResolvedSportsDepartment {
  departmentId: number;
  departmentName: string;
  departmentCode?: string;
}

interface IntegratedStaffRecord {
  staffId: number;
  employeeId: string;
  fullName: string;
  department: string;
  designation: string;
  isActive: boolean;
  branchName: string;
}

interface IntegratedClassRecord {
  classId: number;
  className: string;
  academicYear?: string;
  campusLocation?: string;
}

interface CoachWorkloadData {
  coachName: string;
  teams: Array<{ teamId: number; teamName: string; sportName: string; teamStatus: string }>;
  sessions: Array<{ timetableId: number; sportName: string; dayOfWeek: string; startTime: string; endTime: string; groundVenue: string; className?: string; sectionName?: string }>;
  events: Array<{ eventId: number; eventName: string; eventDate: string; eventStatus: string }>;
}

const isExactSportsOrPeDepartment = (departmentName?: string, departmentCode?: string): boolean => {
  const code = (departmentCode || '').trim().toLowerCase();
  if (code && EXACT_SPORTS_DEPT_CODES.has(code)) {
    return true;
  }

  if (!departmentName || !departmentName.trim()) return false;
  const name = departmentName.trim();
  // Explicitly reject unrelated departments whose names contain substrings like "sport" (e.g., "Transport").
  if (name.toLowerCase().includes('transport')) {
    return false;
  }
  return SPORTS_DEPT_WORD_REGEX.test(name);
};

const matchesActiveBranch = (recordBranch?: string, activeBranch?: string): boolean => {
  if (!activeBranch || activeBranch === 'All' || activeBranch === 'All Branches') return true;
  if (!recordBranch || !recordBranch.trim()) return true;
  const rb = recordBranch.trim().toLowerCase();
  const ab = activeBranch.trim().toLowerCase();
  if (rb === 'all' || rb === 'all branches') return true;
  const abBase = ab.replace(' branch', '').replace(' campus', '').trim();
  return rb === ab || rb === abBase || rb.includes(abBase) || ab.includes(rb);
};

const MAX_VISIBLE_CLASS_CHIPS = 4;

const getClassSortRank = (className: string): number => {
  const n = className.trim().toLowerCase();
  if (n.includes('play') || n.includes('pre-nursery') || n.includes('prenursery')) return 0;
  if (n.includes('nursery')) return 1;
  if (n === 'lkg' || n.includes('lower kg')) return 2;
  if (n === 'ukg' || n.includes('upper kg')) return 3;
  const numMatch = n.match(/(\d+)/);
  if (numMatch) return 10 + Number(numMatch[1]);
  return 1000;
};

const sortClassLabels = (classNames: string[]): string[] =>
  [...classNames].sort((a, b) => {
    const rankDiff = getClassSortRank(a) - getClassSortRank(b);
    if (rankDiff !== 0) return rankDiff;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  });

export const SportsCoachesTab: React.FC<SportsCoachesTabProps> = ({
  lookups,
  disciplines,
  academicYear,
  branch,
  canManage,
  onChanged,
}) => {
  const { addToast } = useToast();
  const [items, setItems] = useState<SportsCoachDto[]>([]);
  const [allAssignedStaffIds, setAllAssignedStaffIds] = useState<number[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [resolvedSportsDepts, setResolvedSportsDepts] = useState<ResolvedSportsDepartment[]>([]);
  const [staffDirectory, setStaffDirectory] = useState<IntegratedStaffRecord[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);

  const [classDirectory, setClassDirectory] = useState<IntegratedClassRecord[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [classesError, setClassesError] = useState<string | null>(null);

  const [designationFilter, setDesignationFilter] = useState('All');
  const [sportFilter, setSportFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCoach, setEditingCoach] = useState<SportsCoachDto | null>(null);
  const [deletingCoach, setDeletingCoach] = useState<SportsCoachDto | null>(null);
  const [workloadModal, setWorkloadModal] = useState<{ coach: SportsCoachDto; data: CoachWorkloadData } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [expandedClassRows, setExpandedClassRows] = useState<Record<number, boolean>>({});

  const [form, setForm] = useState({
    staffId: '',
    assignedSportIds: [] as number[],
    assignedClassIds: [] as number[],
    certifications: '',
    experience: '',
    status: '' as '' | 'Active' | 'Inactive',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [res, allCoachesRes] = await Promise.all([
        fetchSportsCoachesApi({
          designation: designationFilter,
          sport: sportFilter,
          status: statusFilter,
          search,
          branch,
          page,
          pageSize,
        }),
        fetchSportsCoachesApi({ page: 1, pageSize: 200 }),
      ]);
      const list = Array.isArray(res?.data) ? res.data : [];
      setItems(list);
      setTotal(Number(res?.total ?? list.length));

      const allCoaches: SportsCoachDto[] = Array.isArray(allCoachesRes?.data) ? allCoachesRes.data : list;
      setAllAssignedStaffIds(
        allCoaches
          .map((c) => Number(c.staffId))
          .filter((id) => Number.isFinite(id) && id > 0),
      );
    } catch (err: any) {
      addToast(err?.message || 'Failed to load coach profiles.', 'error');
    } finally {
      setLoading(false);
    }
  }, [designationFilter, sportFilter, statusFilter, search, branch, page, addToast]);

  const loadIntegrationLookups = useCallback(async () => {
    if (!canManage) return;

    setLoadingStaff(true);
    setStaffError(null);
    setLoadingClasses(true);
    setClassesError(null);

    try {
      // 1. Resolve actual configured Physical Education & Sports Department(s) from Academic Departments API
      const deptRes = await fetchDepartmentsApi();
      const deptList = Array.isArray(deptRes?.data) ? deptRes.data : Array.isArray(deptRes) ? deptRes : [];

      const matchedSportsDepts: ResolvedSportsDepartment[] = deptList
        .filter((d: any) => {
          const st = String(d?.status || 'Active').trim().toLowerCase();
          if (st !== 'active') return false;
          const name = String(d?.departmentName || d?.name || '').trim();
          const code = String(d?.departmentCode || d?.code || '').trim();
          return isExactSportsOrPeDepartment(name, code);
        })
        .map((d: any) => ({
          departmentId: Number(d?.departmentId ?? d?.id ?? 0),
          departmentName: String(d?.departmentName || d?.name || '').trim(),
          departmentCode: d?.departmentCode || d?.code ? String(d.departmentCode || d.code).trim() : undefined,
        }));

      setResolvedSportsDepts(matchedSportsDepts);

      if (matchedSportsDepts.length === 0) {
        setStaffDirectory([]);
        setStaffError(
          'Physical Education & Sports Department is not configured in Academic Departments. Please configure it first before assigning coaches.',
        );
        return;
      }

      const allowedDeptNames = new Set(
        matchedSportsDepts.map((d) => d.departmentName.toLowerCase()),
      );

      // 2. Fetch Sports Department staff from backend (preferring dedicated backend endpoint, with exact Staff API ?department= filter)
      let rawStaffList: any[] = [];
      try {
        const eligibleRes = await fetchEligibleSportsCoachStaffApi({ branch });
        if (eligibleRes?.success === false) {
          throw new Error(eligibleRes.message || 'Failed to load eligible Sports Department staff.');
        }
        rawStaffList = Array.isArray(eligibleRes?.data) ? eligibleRes.data : [];
      } catch (eligibleErr: any) {
        // Fallback to existing Staff Management API filtered per resolved department ID/name on backend
        if (eligibleErr?.status === 404 || eligibleErr?.status === 405) {
          const deptResponses = await Promise.all(
            matchedSportsDepts.map((dept) =>
              fetchStaffApi({ department: dept.departmentName, branch }),
            ),
          );
          rawStaffList = deptResponses.flatMap((r) =>
            Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : [],
          );
        } else {
          throw eligibleErr;
        }
      }

      // Deduplicate by staffId and enforce active + exact Sports Department safeguard
      const deduped = new Map<number, IntegratedStaffRecord>();
      rawStaffList.forEach((s: any) => {
        const staffId = Number(s?.staffId);
        if (!Number.isFinite(staffId) || staffId <= 0) return;
        const isActive = s?.isActive === true;
        const deptName = String(s?.department || '').trim();
        if (!isActive) return;
        if (!allowedDeptNames.has(deptName.toLowerCase())) return;
        if (!matchesActiveBranch(s?.branchName || s?.branch, branch)) return;

        const fullName =
          String(s?.fullName || '').trim() ||
          [s?.firstName, s?.middleName, s?.lastName].filter(Boolean).join(' ').trim() ||
          String(s?.employeeId || `Staff #${staffId}`);

        deduped.set(staffId, {
          staffId,
          employeeId: String(s?.employeeId || ''),
          fullName,
          department: deptName,
          designation: String(s?.designation || ''),
          isActive: true,
          branchName: String(s?.branchName || s?.branch || ''),
        });
      });

      const sortedStaff = Array.from(deduped.values()).sort((a, b) =>
        a.fullName.localeCompare(b.fullName),
      );
      setStaffDirectory(sortedStaff);
    } catch (err: any) {
      setStaffError(err?.message || 'Failed to load Sports Department staff from Staff Management.');
      setStaffDirectory([]);
    } finally {
      setLoadingStaff(false);
    }

    try {
      const classesRes = await fetchClassesApi();
      const rawClasses = Array.isArray(classesRes?.data)
        ? classesRes.data
        : Array.isArray(classesRes)
        ? classesRes
        : [];
      const normalized: IntegratedClassRecord[] = rawClasses
        .filter((c: any) => {
          const st = String(c?.status || 'Active').trim().toLowerCase();
          return (st === '' || st === 'active') && Boolean(c?.className || c?.name);
        })
        .map((c: any) => ({
          classId: Number(c.classId ?? c.id),
          className: String(c.className ?? c.name).trim(),
          academicYear: c.academicYear ? String(c.academicYear) : '',
          campusLocation: c.campusLocation ? String(c.campusLocation) : '',
        }))
        .filter((c: IntegratedClassRecord) => Number.isFinite(c.classId) && c.classId > 0);
      setClassDirectory(normalized);
    } catch (err: any) {
      if (lookups.classes.length > 0) {
        setClassDirectory(
          lookups.classes.map((c) => ({
            classId: c.classId,
            className: c.className,
            academicYear: c.academicYear,
            campusLocation: c.campusLocation,
          })),
        );
      } else {
        setClassesError(err?.message || 'Failed to load classes from Class Management.');
      }
    } finally {
      setLoadingClasses(false);
    }
  }, [canManage, branch, lookups.classes]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    loadIntegrationLookups();
  }, [loadIntegrationLookups]);

  const effectiveClasses = useMemo<IntegratedClassRecord[]>(() => {
    const source =
      classDirectory.length > 0
        ? classDirectory
        : lookups.classes.map((c) => ({
            classId: c.classId,
            className: c.className,
            academicYear: c.academicYear,
            campusLocation: c.campusLocation,
          }));

    return source.filter((c) => {
      if (!matchesActiveBranch(c.campusLocation, branch)) return false;
      if (academicYear && academicYear !== 'All' && c.academicYear && c.academicYear !== 'All') {
        const normClsAy = c.academicYear.toLowerCase().replace(/\s+/g, '');
        const normSelAy = academicYear.toLowerCase().replace(/\s+/g, '');
        if (!normClsAy.includes(normSelAy) && !normSelAy.includes(normClsAy)) {
          return false;
        }
      }
      return true;
    });
  }, [classDirectory, lookups.classes, branch, academicYear]);

  const availableStaffForLinking = useMemo(() => {
    const currentEditingStaffId = editingCoach?.staffId ? Number(editingCoach.staffId) : null;
    const assignedSet = new Set(allAssignedStaffIds);
    return staffDirectory.filter(
      (st) => st.staffId === currentEditingStaffId || !assignedSet.has(st.staffId),
    );
  }, [staffDirectory, allAssignedStaffIds, editingCoach]);

  const staffOptions = useMemo(() => {
    const opts = availableStaffForLinking.map((st) => ({
      value: String(st.staffId),
      label: st.fullName,
      code: st.employeeId || undefined,
      sublabel: [st.department, st.designation].filter(Boolean).join(' • '),
    }));

    if (
      editingCoach?.staffId &&
      !opts.some((o) => o.value === String(editingCoach.staffId))
    ) {
      opts.unshift({
        value: String(editingCoach.staffId),
        label: editingCoach.coachName,
        code: editingCoach.employeeId || undefined,
        sublabel: `${editingCoach.department} • ${editingCoach.designation}`,
      });
    }
    return opts;
  }, [availableStaffForLinking, editingCoach]);

  const sportMultiOptions = useMemo<MultiSelectOption[]>(() => {
    const selectedSet = new Set(form.assignedSportIds);
    return disciplines
      .filter((d) => d.status === 'Active' || selectedSet.has(d.sportId))
      .map((d) => ({
        value: String(d.sportId),
        label: d.sportName,
        code: d.sportCode,
        sublabel: `${d.sportCategory} • ${d.sportType}`,
      }));
  }, [disciplines, form.assignedSportIds]);

  const classMultiOptions = useMemo<MultiSelectOption[]>(() => {
    const seen = new Set<number>();
    const list: MultiSelectOption[] = [];
    effectiveClasses.forEach((cl) => {
      if (seen.has(cl.classId)) return;
      seen.add(cl.classId);
      list.push({
        value: String(cl.classId),
        label: cl.className,
        sublabel: cl.academicYear || undefined,
      });
    });
    return list;
  }, [effectiveClasses]);

  const designationFilterOptions = useMemo(() => {
    const set = new Set<string>();
    items.forEach((c) => {
      if (c.designation) set.add(c.designation);
    });
    staffDirectory.forEach((s) => {
      if (s.designation) set.add(s.designation);
    });
    return Array.from(set).sort();
  }, [items, staffDirectory]);

  const openCreate = () => {
    setEditingCoach(null);
    setFormError(null);
    setForm({
      staffId: '',
      assignedSportIds: [],
      assignedClassIds: [],
      certifications: '',
      experience: '',
      status: '',
    });
    setIsModalOpen(true);
    loadIntegrationLookups();
  };

  const openEdit = (coach: SportsCoachDto) => {
    setEditingCoach(coach);
    setFormError(null);

    let initialSportIds = Array.isArray(coach.assignedSportIds) ? [...coach.assignedSportIds] : [];
    if (initialSportIds.length === 0 && coach.sportSpecialization.length > 0) {
      const specNames = new Set(coach.sportSpecialization.map((n) => n.toLowerCase()));
      initialSportIds = disciplines
        .filter((d) => specNames.has(d.sportName.toLowerCase()))
        .map((d) => d.sportId);
    }

    let initialClassIds = Array.isArray(coach.assignedClassIds) ? [...coach.assignedClassIds] : [];
    if (initialClassIds.length === 0 && coach.assignedClasses.length > 0) {
      const clsNames = new Set(coach.assignedClasses.map((n) => n.toLowerCase()));
      initialClassIds = effectiveClasses
        .filter((c) => clsNames.has(c.className.toLowerCase()))
        .map((c) => c.classId);
    }

    setForm({
      staffId: coach.staffId ? String(coach.staffId) : '',
      assignedSportIds: initialSportIds,
      assignedClassIds: initialClassIds,
      certifications: coach.certifications || '',
      experience: coach.experience || '',
      status: coach.isStaffActive === false ? 'Inactive' : coach.status || 'Active',
    });
    setIsModalOpen(true);
    loadIntegrationLookups();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);

    if (!form.staffId) {
      setFormError('Please select an active Physical Education & Sports Department staff member.');
      return;
    }

    const staffIdNum = Number(form.staffId);
    if (!Number.isFinite(staffIdNum) || staffIdNum <= 0) {
      setFormError('Invalid staff reference selected.');
      return;
    }

    const duplicateStaff = allAssignedStaffIds.some(
      (id) => id === staffIdNum && id !== editingCoach?.staffId,
    );
    if (duplicateStaff) {
      setFormError('This staff member is already assigned in Coach Management.');
      return;
    }

    const linkedStaff = staffDirectory.find((s) => s.staffId === staffIdNum);
    if (!editingCoach && !linkedStaff) {
      setFormError('Selected staff member does not belong to an active Physical Education & Sports Department.');
      return;
    }

    if (form.assignedSportIds.length === 0) {
      setFormError('Please select at least one sport under Assigned Sports & Specialization.');
      return;
    }
    if (editingCoach?.isStaffActive !== false && !form.status) {
      setFormError('Please select Assignment Status.');
      return;
    }

    const selectedSports = disciplines.filter((d) => form.assignedSportIds.includes(d.sportId));
    const selectedClasses = effectiveClasses.filter((c) => form.assignedClassIds.includes(c.classId));

    setSaving(true);
    try {
      const resolvedStaffName = linkedStaff?.fullName || editingCoach?.coachName || '';
      const resolvedEmpId = linkedStaff?.employeeId ?? editingCoach?.employeeId ?? null;
      const resolvedDept =
        linkedStaff?.department ||
        editingCoach?.department ||
        resolvedSportsDepts[0]?.departmentName ||
        'Physical Education & Sports Department';
      const resolvedDesignation = linkedStaff?.designation || editingCoach?.designation || 'Sports Coach';

      const payload = {
        staffId: staffIdNum,
        employeeId: resolvedEmpId,
        coachName: resolvedStaffName,
        department: resolvedDept,
        designation: resolvedDesignation,
        assignedSportIds: form.assignedSportIds,
        sportSpecialization: selectedSports.map((s) => s.sportName),
        assignedClassIds: form.assignedClassIds,
        assignedClasses: selectedClasses.map((c) => c.className),
        certifications: form.certifications.trim() || null,
        experience: form.experience.trim() || null,
        status: (editingCoach?.isStaffActive === false ? 'Inactive' : form.status) || 'Active',
        branchName: branch && branch !== 'All Branches' ? branch : undefined,
      };

      const res = editingCoach
        ? await updateSportsCoachApi(editingCoach.coachId, payload)
        : await createSportsCoachApi(payload);

      if (res && res.success === false) {
        throw new Error(res.message || 'Failed to save coach assignment.');
      }

      addToast(
        editingCoach ? 'Coach assignment updated.' : 'Coach assigned to Sports Management.',
        'success',
      );
      setIsModalOpen(false);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      const msg = err?.message || 'Failed to save coach assignment.';
      setFormError(msg);
      addToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingCoach) return;
    setSaving(true);
    try {
      await deleteSportsCoachApi(deletingCoach.coachId);
      addToast('Coach assignment removed.', 'success');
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

  const isEditingInactiveStaff = Boolean(
    editingCoach && editingCoach.isStaffActive === false,
  );

  return (
    <div className="space-y-4 animate-in fade-in">
      <div className={`${SPORTS_UI.panel} flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[210px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search name, coach ID, staff ID..."
              className={SPORTS_UI.searchInput}
            />
          </div>
          <select
            value={designationFilter}
            onChange={(e) => { setDesignationFilter(e.target.value); setPage(1); }}
            className={SPORTS_UI.filterSelect}
          >
            <option value="All">All Designations</option>
            {designationFilterOptions.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select
            value={sportFilter}
            onChange={(e) => { setSportFilter(e.target.value); setPage(1); }}
            className={SPORTS_UI.filterSelect}
          >
            <option value="All">All Sports</option>
            {disciplines.map((sp) => (
              <option key={sp.sportId} value={sp.sportName}>{sp.sportName}</option>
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
          </select>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className={SPORTS_UI.btnPrimary}
          >
            <Plus className="w-4 h-4" /> Assign Coach
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSpinner text="Loading..." />
      ) : items.length === 0 ? (
        <div className={SPORTS_UI.emptyState}>
          <div className={SPORTS_UI.emptyIconBox}>
            <UserCheck className="w-6 h-6" />
          </div>
          <h3 className={SPORTS_UI.emptyTitle}>No Coaches Assigned</h3>
          <p className={SPORTS_UI.emptyText}>
            Link active Physical Education &amp; Sports Department faculty from Staff Management to assign sports and classes.
          </p>
        </div>
      ) : (
        <>
          <div className={SPORTS_UI.tableWrapper}>
            <div className="overflow-x-auto">
              <table className={SPORTS_UI.table}>
                <thead>
                  <tr className={SPORTS_UI.theadTr}>
                    <th className={`${SPORTS_UI.th} w-[165px]`}>Employee ID</th>
                    <th className={`${SPORTS_UI.th} min-w-[165px]`}>Coach Name</th>
                    <th className={`${SPORTS_UI.th} min-w-[140px]`}>Assigned Sports</th>
                    <th className={`${SPORTS_UI.th} min-w-[260px]`}>Assigned Classes</th>
                    <th className={`${SPORTS_UI.th} w-[145px]`}>Assignment Status</th>
                    <th className={`${SPORTS_UI.th} text-right w-[180px]`}>Actions</th>
                  </tr>
                </thead>
                <tbody className={SPORTS_UI.tbody}>
                  {items.map((coach) => {
                    const sortedClasses = sortClassLabels(coach.assignedClasses || []);
                    const isClassesExpanded = !!expandedClassRows[coach.coachId];
                    const visibleClasses = isClassesExpanded
                      ? sortedClasses
                      : sortedClasses.slice(0, MAX_VISIBLE_CLASS_CHIPS);
                    const hiddenClassCount = Math.max(0, sortedClasses.length - MAX_VISIBLE_CLASS_CHIPS);

                    return (
                      <tr key={coach.coachId} className={SPORTS_UI.tr}>
                        <td className={`${SPORTS_UI.td} whitespace-nowrap align-middle`}>
                          <div className="font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                            {coach.employeeId || '—'}
                          </div>
                          <div className="mt-1">
                            <span className={SPORTS_UI.codePill}>{coach.coachCode}</span>
                          </div>
                        </td>
                        <td className={`${SPORTS_UI.td} align-middle`}>
                          <div className="font-bold text-slate-900 dark:text-white whitespace-nowrap">
                            {coach.coachName}
                          </div>
                          <div className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 mt-0.5 whitespace-nowrap">
                            {coach.designation}
                          </div>
                          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {coach.department}
                          </div>
                        </td>
                        <td className={`${SPORTS_UI.td} align-middle`}>
                          {coach.sportSpecialization.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {coach.sportSpecialization.map((sp) => (
                                <span
                                  key={sp}
                                  className="whitespace-nowrap text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800"
                                >
                                  {sp}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className={`${SPORTS_UI.td} align-middle`}>
                          {sortedClasses.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1.5 max-w-[340px]">
                              {visibleClasses.map((cls) => (
                                <span
                                  key={cls}
                                  className="whitespace-nowrap text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700"
                                >
                                  {cls}
                                </span>
                              ))}
                              {hiddenClassCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedClassRows((prev) => ({
                                      ...prev,
                                      [coach.coachId]: !prev[coach.coachId],
                                    }))
                                  }
                                  className="whitespace-nowrap text-[11px] font-bold px-2 py-0.5 rounded-lg bg-sky-50/80 hover:bg-sky-100 dark:bg-sky-950/50 dark:hover:bg-sky-900/60 text-sky-600 dark:text-sky-400 border border-sky-200/70 dark:border-sky-800 transition-colors cursor-pointer"
                                  title={isClassesExpanded ? 'Collapse class list' : sortedClasses.join(', ')}
                                >
                                  {isClassesExpanded ? 'Show less' : `+${hiddenClassCount} more`}
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">Open / All</span>
                          )}
                        </td>
                        <td className={`${SPORTS_UI.td} whitespace-nowrap align-middle`}>
                          <div className="flex flex-col items-start gap-1">
                            <Badge
                              variant={coach.status === 'Active' ? 'success' : 'neutral'}
                              size="sm"
                              showDot
                            >
                              {coach.status}
                            </Badge>
                            {coach.isStaffActive === false && (
                              <Badge variant="danger" size="sm">
                                Staff Inactive
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className={`${SPORTS_UI.td} text-right whitespace-nowrap align-middle`}>
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => viewWorkload(coach)}
                              className={`${SPORTS_UI.btnSecondary} py-1.5 px-2.5`}
                              title="Workload & Teams"
                            >
                              <Activity className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                              <span>Workload</span>
                            </button>
                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEdit(coach)}
                                  className={SPORTS_UI.iconBtnEdit}
                                  title="Edit Coach Assignment"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingCoach(coach)}
                                  className={SPORTS_UI.iconBtnDelete}
                                  title="Remove Coach Assignment"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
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
            label="coaches"
          />
        </>
      )}

      {/* Workload Modal */}
      {workloadModal && createPortal(
        <div className={SPORTS_UI.modalBackdrop} onClick={() => setWorkloadModal(null)}>
          <div className={`${SPORTS_UI.modalBox} max-w-2xl max-h-[85vh]`} onClick={(e) => e.stopPropagation()}>
            <div className={SPORTS_UI.modalHeader}>
              <div>
                <h3 className={SPORTS_UI.modalTitle}>
                  Coach Workload — {workloadModal.coach.coachName}
                </h3>
                <p className={SPORTS_UI.modalSubtitle}>{workloadModal.coach.designation} • {workloadModal.coach.department}</p>
              </div>
              <button type="button" onClick={() => setWorkloadModal(null)} className={SPORTS_UI.modalCloseBtn} aria-label="Close">
                <X className="w-4 h-4 stroke-[2.2]" />
              </button>
            </div>
            <div className={SPORTS_UI.modalBody}>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-800">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-400">Assigned Teams</div>
                  <div className="text-2xl font-black font-mono text-slate-900 dark:text-white mt-1">
                    {workloadModal.data?.teams?.length || 0}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Weekly Sessions</div>
                  <div className="text-2xl font-black font-mono text-slate-900 dark:text-white mt-1">
                    {workloadModal.data?.sessions?.length || 0}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">Assigned Events</div>
                  <div className="text-2xl font-black font-mono text-slate-900 dark:text-white mt-1">
                    {workloadModal.data?.events?.length || 0}
                  </div>
                </div>
              </div>

              <div>
                <h4 className={`${SPORTS_UI.groupLabel} mb-2`}>Weekly Practice Schedule</h4>
                {(workloadModal.data?.sessions || []).length === 0 ? (
                  <p className="text-xs text-slate-400 font-medium">No timetable sessions assigned.</p>
                ) : (
                  <div className="space-y-2">
                    {workloadModal.data.sessions.map((s) => (
                      <div key={s.timetableId} className={`${SPORTS_UI.subPanel} p-3 flex flex-wrap items-center justify-between gap-2 text-xs`}>
                        <span className="font-bold text-slate-900 dark:text-white">{s.dayOfWeek} • <span className="font-mono text-sky-600 dark:text-sky-400">{s.startTime} - {s.endTime}</span></span>
                        <span className="font-semibold text-slate-600 dark:text-slate-300">{s.sportName} ({s.className || 'Open'}) • {s.groundVenue}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className={`${SPORTS_UI.groupLabel} mb-2`}>Assigned Teams</h4>
                {(workloadModal.data?.teams || []).length === 0 ? (
                  <p className="text-xs text-slate-400 font-medium">No teams assigned yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {workloadModal.data.teams.map((t) => (
                      <span key={t.teamId} className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200">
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

      {/* Assign / Edit Coach Modal */}
      {isModalOpen && createPortal(
        <div className={SPORTS_UI.modalBackdrop} onClick={() => setIsModalOpen(false)}>
          <div className={`${SPORTS_UI.modalBox} max-w-2xl`} onClick={(e) => e.stopPropagation()}>
            <div className={SPORTS_UI.modalHeader}>
              <div>
                <h3 className={SPORTS_UI.modalTitle}>
                  {editingCoach ? `Edit Coach Assignment — ${editingCoach.coachCode}` : 'Assign Coach'}
                </h3>
                <p className={SPORTS_UI.modalSubtitle}>
                  Link active Physical Education &amp; Sports Department faculty and assign sports &amp; classes.
                </p>
              </div>
              <button type="button" onClick={() => setIsModalOpen(false)} className={SPORTS_UI.modalCloseBtn} aria-label="Close">
                <X className="w-4 h-4 stroke-[2.2]" />
              </button>
            </div>

            <form onSubmit={handleSave} className={SPORTS_UI.modalBody}>
              {formError && (
                <div className={SPORTS_UI.formError}>
                  {formError}
                </div>
              )}

              {/* Section 1: Link Existing Staff Record */}
              <div className="p-4 rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className={SPORTS_UI.groupLabel}>Section 1: Link Existing Staff Record</h4>
                    <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 mt-0.5">
                      {resolvedSportsDepts.length > 0
                        ? `Filtered to: ${resolvedSportsDepts.map((d) => d.departmentName).join(', ')}`
                        : 'Restricted strictly to Physical Education & Sports Department'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={loadIntegrationLookups}
                    disabled={loadingStaff}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white/80 dark:bg-slate-900 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-white cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingStaff ? 'animate-spin' : ''}`} />
                    Refresh Staff
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold text-sky-900 dark:text-sky-200 mb-1.5">
                    Link Existing Staff Record (Staff Management Integration) <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <SearchableSelect
                    options={staffOptions}
                    value={form.staffId}
                    onChange={(val) => {
                      setFormError(null);
                      setForm((prev) => ({ ...prev, staffId: val }));
                    }}
                    showSearch={true}
                    disabled={loadingStaff || (!!editingCoach && !!editingCoach.staffId)}
                    placeholder={loadingStaff ? 'Loading Sports Department staff...' : 'Search by staff name or Staff / Employee ID...'}
                    searchPlaceholder="Search by staff name or Employee ID..."
                  />
                </div>

                {loadingStaff && (
                  <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Fetching active Sports Department faculty from Staff Management...
                  </p>
                )}

                {staffError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {staffError}
                    </span>
                    <button type="button" onClick={loadIntegrationLookups} className="underline font-bold shrink-0 cursor-pointer">
                      Retry
                    </button>
                  </div>
                )}

                {!loadingStaff && !staffError && staffDirectory.length === 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      No active Physical Education &amp; Sports Department faculty members are available in Staff Management.
                    </span>
                  </div>
                )}

                {!loadingStaff && !staffError && staffDirectory.length > 0 && availableStaffForLinking.length === 0 && !editingCoach && (
                  <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      All active Physical Education &amp; Sports Department faculty members are already assigned in Coach Management.
                    </span>
                  </div>
                )}

                {isEditingInactiveStaff && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>This staff member is currently inactive in Staff Management. Reactivate them in Staff Management to re-enable active coaching.</span>
                  </div>
                )}
              </div>

              {/* Section 2: Sports Assignment */}
              <div className={`${SPORTS_UI.subPanel} space-y-3.5`}>
                <h4 className={SPORTS_UI.groupLabel}>Section 2: Sports Assignment</h4>

                <div>
                  <label className={SPORTS_UI.label}>
                    Assigned Sports &amp; Specialization <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <MultiSelectSearchDropdown
                    options={sportMultiOptions}
                    values={form.assignedSportIds.map(String)}
                    onChange={(vals) =>
                      setForm((prev) => ({
                        ...prev,
                        assignedSportIds: vals.map(Number).filter((n) => Number.isFinite(n) && n > 0),
                      }))
                    }
                    placeholder="Select one or more sports from Sports Management..."
                    searchPlaceholder="Search sport by name or code..."
                    emptyMessage="No active sports configured in Sports Management."
                  />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Assigned Classes</label>
                  <MultiSelectSearchDropdown
                    options={classMultiOptions}
                    values={form.assignedClassIds.map(String)}
                    onChange={(vals) =>
                      setForm((prev) => ({
                        ...prev,
                        assignedClassIds: vals.map(Number).filter((n) => Number.isFinite(n) && n > 0),
                      }))
                    }
                    loading={loadingClasses}
                    error={classesError || undefined}
                    placeholder="Select assigned classes from Class Management..."
                    searchPlaceholder="Search classes..."
                    emptyMessage="No active classes available for the selected branch/academic year."
                  />
                </div>
              </div>

              {/* Section 3: Additional Coach Details */}
              <div className="space-y-3 pt-1">
                <h4 className={SPORTS_UI.groupLabel}>Section 3: Additional Coach Details</h4>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div>
                    <label className={SPORTS_UI.label}>Coaching Certifications</label>
                    <input
                      type="text"
                      value={form.certifications}
                      onChange={(e) => setForm({ ...form, certifications: e.target.value })}
                      placeholder="e.g. NIS Diploma, FIFA D-License"
                      className={SPORTS_UI.input}
                    />
                  </div>
                  <div>
                    <label className={SPORTS_UI.label}>Coaching Experience</label>
                    <input
                      type="text"
                      value={form.experience}
                      onChange={(e) => setForm({ ...form, experience: e.target.value })}
                      placeholder="e.g. 6 Years"
                      className={SPORTS_UI.input}
                    />
                  </div>
                  <div>
                    <label className={SPORTS_UI.label}>Assignment Status</label>
                    <select
                      value={isEditingInactiveStaff ? 'Inactive' : form.status}
                      disabled={isEditingInactiveStaff}
                      onChange={(e) => setForm({ ...form, status: e.target.value as '' | 'Active' | 'Inactive' })}
                      className={SPORTS_UI.select}
                      required
                    >
                      <option value="">Select Status</option>
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>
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
                  disabled={saving || loadingStaff || !form.staffId || isEditingInactiveStaff}
                  className={SPORTS_UI.btnPrimary}
                >
                  {saving ? 'Saving...' : editingCoach ? 'Update Coach' : 'Assign Coach'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      <ConfirmModal
        isOpen={!!deletingCoach}
        title="Remove Coach Assignment"
        message={`Are you sure you want to remove "${deletingCoach?.coachName}" from Sports Coach Management?`}
        confirmLabel="Remove"
        variant="danger"
        isLoading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeletingCoach(null)}
      />
    </div>
  );
};
