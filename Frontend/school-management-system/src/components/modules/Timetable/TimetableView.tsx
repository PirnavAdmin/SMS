// @ts-nocheck
import React, { useEffect, useMemo, useState, useRef } from 'react';
import {
  Clock, Plus, Edit, Trash2, X, ChevronDown, Calendar, Printer,
  Copy, User, BookOpen, AlertTriangle, Layers, SlidersHorizontal, Check, RefreshCw,
  Send, Lock, FileSpreadsheet, ShieldAlert, CheckCircle2, Info, Search,
  Zap, UserCheck, Users, BookMarked, ChevronRight, School, Sparkles, Building2
} from 'lucide-react';
import { useData } from '../../../context/DataContext';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { TimetableSlot, PeriodSetting, TeacherAssignment } from '../../../types';
import { ConfirmModal } from '../../common/ConfirmModal';
import { SchoolPrintHeader } from '../../common/SchoolPrintHeader';
import { AutoTimetableGeneratorModal } from './AutoTimetableGeneratorModal';
import { TeacherSubstitutionWorkspace } from './TeacherSubstitutionWorkspace';
import { 
  fetchPeriodsApi, savePeriodApi, deletePeriodApi,
  fetchTimetableGridApi, saveTimetableSlotApi, deleteTimetableSlotApi,
  publishTimetableApi, copyTimetableApi, fetchTeacherSubstitutionsApi
} from '../../../api/academic';
import { compareClassesAscending } from '../../../utils/classSorter';

type TimetableTab = 'period-settings' | 'class-timetable' | 'teacher-timetable' | 'teacher-substitution';

const parseSortable = (ts: any) => {
  if (!ts || typeof ts !== 'string') return 9999;
  const match12 = ts.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (match12) {
    let [_, h, m, p] = match12;
    let hr = parseInt(h, 10);
    if (p.toUpperCase() === 'PM' && hr !== 12) hr += 12;
    if (p.toUpperCase() === 'AM' && hr === 12) hr = 0;
    return hr * 60 + parseInt(m, 10);
  }
  const match24 = ts.match(/(\d+):(\d+)/);
  if (match24) {
    let [_, h, m] = match24;
    return parseInt(h, 10) * 60 + parseInt(m, 10);
  }
  return 9999;
};

export const TimetableView: React.FC<{ onNavigate?: (module: string) => void }> = ({ onNavigate }) => {
  const {
    timetable = [], addTimetableSlot, updateTimetableSlot, deleteTimetableSlot, clearClassTimetable, publishClassTimetable, loadTimetableForClassSection,
    periodSettings = [], addPeriodSetting, updatePeriodSetting, deletePeriodSetting, bulkAssignPeriods, resetClassPeriods,
    teacherAssignments = [], addTeacherAssignment, updateTeacherAssignment, deleteTeacherAssignment,
    staff = [], academicClasses = [], rawClasses = [], subjects = [], holidays = [], students = [],
    fetchAcademicClasses, fetchSubjects, fetchPeriods, fetchTimetables,
    academicYears = []
  } = useData();
  const { user, role, selectedBranch, setSelectedBranch, selectedAcademicYear } = useAuth();
  const { addToast } = useToast();

  useEffect(() => {
    fetchAcademicClasses();
    fetchSubjects();
    fetchPeriods();
    if (fetchTimetables) {
      fetchTimetables(true);
    }
  }, [selectedAcademicYear]);

  const [activeTab, setActiveTab] = useState<TimetableTab>('period-settings');
  const [academicYear, setAcademicYear] = useState(selectedAcademicYear || (academicYears && academicYears[0]?.academicYear) || '');

  useEffect(() => {
    if (selectedAcademicYear) {
      setAcademicYear(selectedAcademicYear);
    } else if (academicYears && academicYears.length > 0) {
      const current = academicYears.find(y => y.isCurrentAcademicYear || y.status === 'Active') || academicYears[0];
      if (current?.academicYear) {
        setAcademicYear(current.academicYear);
      }
    }
  }, [selectedAcademicYear, academicYears]);
  const [includeSaturday, setIncludeSaturday] = useState(true);

  // Filter staff to Teaching Staff only
  const teachingStaff = useMemo(() => 
    (staff || []).filter(s => s.employeeCategory === 'Teacher' || s.role === 'Teacher'),
    [staff]
  );

  const normalizedRole = (role || '').toString().trim().toLowerCase().replace(/-/g, ' ');
  const isTeacher = normalizedRole === 'teacher' || normalizedRole === 'class teacher';
  
  // Find logged-in teacher profile dynamically from Admin Staff Database & Assignments
  const dbTeacher = useMemo(() => {
    const userEmail = (user?.email || '').toLowerCase().trim();
    const userName = (user?.name || '').toLowerCase().trim();

    // Filter staff to teaching staff ONLY (exclude drivers, peons, conductors)
    const academicStaff = (staff || []).filter(s => {
      const desig = (s.designation || '').toLowerCase();
      const dept = (s.department || '').toLowerCase();
      return !desig.includes('driver') && !desig.includes('conductor') && !desig.includes('peon') && !dept.includes('transport');
    });

    let found: any = null;
    if (userEmail) {
      found = academicStaff.find(s => s.email && s.email.toLowerCase().trim() === userEmail);
    }
    if (!found && userName && !userName.includes('admin') && !userName.includes('driver')) {
      found = academicStaff.find(s => {
        const sFullName = `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase().trim();
        const sName = (s.name || '').toLowerCase().trim();
        return (sFullName && sFullName === userName) || (sName && sName === userName) || (sFullName.includes('suteja') && userName.includes('suteja'));
      });
    }
    if (!found && user?.id) {
      found = academicStaff.find(s => s.id === user.id);
    }

    if (found) {
      const adminAssignedSubs = (teacherAssignments || [])
        .filter((ta: any) => {
          const taName = (ta.teacherName || '').toLowerCase();
          const fName = (found.firstName || '').toLowerCase();
          return fName && taName.includes(fName);
        })
        .map((ta: any) => ta.subject)
        .filter(Boolean);

      const defaultSub = found.department || (found as any).primarySubject || 'General';
      const resolvedSubjects = found.assignedSubjects && found.assignedSubjects.length > 0
        ? found.assignedSubjects
        : (adminAssignedSubs.length > 0 ? Array.from(new Set(adminAssignedSubs)) : [defaultSub]);

      return {
        ...found,
        department: defaultSub,
        assignedSubjects: resolvedSubjects
      };
    }

    const rawName = user?.name || '';
    const nameParts = rawName.trim().split(/\s+/).filter(Boolean);
    const fallbackDept = (user as any)?.department || '';
    return {
      id: user?.id || (user as any)?.empId || '',
      empId: (user as any)?.empId || '',
      firstName: nameParts[0] || '',
      lastName: nameParts.slice(1).join(' ') || '',
      assignedClasses: [],
      assignedSubjects: fallbackDept ? [fallbackDept] : [],
      department: fallbackDept,
      designation: (user as any)?.designation || ''
    };
  }, [user, staff, teacherAssignments]);

  // Dynamic teacher profile resolution
  const teacher = dbTeacher;

  const teacherFullName = `${teacher.firstName} ${teacher.lastName}`;

  // PERSONAL TEACHER TIMETABLE STATES
  const [viewMode, setViewMode] = useState<'today' | 'week'>('today');
  const [selectedLessonPlan, setSelectedLessonPlan] = useState<any>(null);
  const [showLessonPlanModal, setShowLessonPlanModal] = useState(false);
  const [selectedClassInfo, setSelectedClassInfo] = useState<any>(null);
  const [showClassInfoModal, setShowClassInfoModal] = useState(false);
  const [showAllPlansModal, setShowAllPlansModal] = useState(false);

  const todayStr = new Date().toISOString().split('T')[0];
  const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const todayDay = daysOfWeek[new Date().getDay()] as any;

  // Strict dynamic matching helper: ensures a timetable slot truly belongs to the logged-in teacher
  const normalizeSlotTime = (s?: string) => (s || '').replace(/\s+/g, '').toLowerCase();

  const normalizeNameStrict = (s?: string) =>
    (s || '')
      .replace(/\s*\([^)]*(?:tch|emp|stf|id|\d)[^)]*\)/gi, '')
      .replace(/\s*\([^)]*\)$/, '')
      .replace(/^(dr|mr|mrs|ms|prof|shri|smt)\.?\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  const doesSlotBelongToTeacher = (t: TimetableSlot): boolean => {
    if (!t) return false;
    const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');

    // Academic year filter when both values are set
    const activeYear = (selectedAcademicYear || academicYear || '').trim();
    if (activeYear && activeYear !== 'All' && activeYear !== 'All Years' && t.academicYear) {
      const cleanActive = activeYear.replace(/[\u2013\u2014]/g, '-').replace(/[^0-9]/g, '').slice(0, 4);
      const cleanSlot = String(t.academicYear).replace(/[\u2013\u2014]/g, '-').replace(/[^0-9]/g, '').slice(0, 4);
      if (cleanActive && cleanSlot && cleanActive !== cleanSlot) return false;
    }

    // Branch filter when both values are set
    const activeBranch = (selectedBranch || '').trim();
    if (activeBranch && activeBranch !== 'All' && activeBranch !== 'All Branches' && activeBranch !== 'All Campuses' && t.branch) {
      const b1 = activeBranch.toLowerCase();
      const b2 = String(t.branch).toLowerCase().trim();
      if (b1 && b2 && b1 !== b2 && !b1.includes(b2) && !b2.includes(b1)) return false;
    }

    const mappedTa = (teacherAssignments || []).find((ta: any) =>
      norm(ta.className) === norm(t.className) &&
      norm(ta.section) === norm(t.section) &&
      norm(ta.subject) === norm(t.subject)
    );

    const teacherIds = new Set<string>();
    if (teacher.id != null && String(teacher.id).trim()) teacherIds.add(String(teacher.id).trim().toLowerCase());
    if ((teacher as any).empId != null && String((teacher as any).empId).trim()) teacherIds.add(String((teacher as any).empId).trim().toLowerCase());

    const effectiveTeacherId = mappedTa?.teacherId ?? t.teacherId;
    if (effectiveTeacherId != null && String(effectiveTeacherId).trim()) {
      if (teacherIds.has(String(effectiveTeacherId).trim().toLowerCase())) return true;
    }

    const rawEffectiveName = String(mappedTa?.teacherName || t.teacherName || '').trim();
    if (!rawEffectiveName) return false;

    // Check parenthesized ID/EMP code inside teacherName
    const parenMatches = rawEffectiveName.match(/\(([^)]+)\)/g);
    if (parenMatches) {
      for (const m of parenMatches) {
        const inner = m.slice(1, -1).trim().toLowerCase();
        if (inner && teacherIds.has(inner)) return true;
      }
    }

    const effectiveNormName = normalizeNameStrict(rawEffectiveName);
    const teacherNormNames = [
      normalizeNameStrict((teacher as any).name),
      normalizeNameStrict(`${teacher.firstName || ''} ${teacher.lastName || ''}`)
    ].filter(Boolean);

    return Boolean(effectiveNormName && teacherNormNames.includes(effectiveNormName));
  };

  // All real timetable slots assigned to the logged-in teacher (dynamic from admin API)
  const teacherAllDynamicSlots = useMemo(() => {
    return (timetable || []).filter(doesSlotBelongToTeacher);
  }, [timetable, teacher, teacherAssignments, selectedAcademicYear, academicYear, selectedBranch]);

  // Retrieve today's schedule for this teacher dynamically from Admin Timetable & Assignments
  const teacherTodaysSchedule = useMemo(() => {
    const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');

    const directSlots = teacherAllDynamicSlots.filter(t =>
      !t.day || t.day === 'All' || t.day.toLowerCase() === todayDay.toLowerCase()
    );

    return directSlots
      .map(s => {
        const mappedTa = (teacherAssignments || []).find((ta: any) =>
          norm(ta.className) === norm(s.className) &&
          norm(ta.section) === norm(s.section) &&
          norm(ta.subject) === norm(s.subject)
        );
        return {
          ...s,
          teacherName: mappedTa?.teacherName || s.teacherName || ''
        };
      })
      .sort((a, b) => {
        const startA = parseSortable((a.timeSlot || '').split('-')[0] || a.startTime || '');
        const startB = parseSortable((b.timeSlot || '').split('-')[0] || b.startTime || '');
        return startA - startB;
      });
  }, [teacherAllDynamicSlots, todayDay, teacherAssignments]);

  // Helper: parse timeSlot to relative status (Current / Upcoming / Completed)
  const getPeriodStatus = (timeSlot: string) => {
    if (!timeSlot) return 'Upcoming';
    const times = timeSlot.split('-');
    if (times.length !== 2) return 'Upcoming';
    
    const parseTime = (tStr: string) => {
      const cleaned = tStr.trim();
      const parts = cleaned.split(' ');
      if (parts.length < 1) return 0;
      
      const timeParts = parts[0].split(':');
      let hour = parseInt(timeParts[0]);
      const minute = timeParts.length > 1 ? parseInt(timeParts[1]) : 0;
      
      if (parts.length > 1) {
        const ampm = parts[1].toLowerCase();
        if (ampm.includes('pm') && hour < 12) hour += 12;
        if (ampm.includes('am') && hour === 12) hour = 0;
      }
      return hour * 60 + minute;
    };

    const startMin = parseTime(times[0]);
    const endMin = parseTime(times[1]);
    
    const now = new Date();
    const currentMin = now.getHours() * 60 + now.getMinutes();
    
    if (currentMin < startMin) return 'Upcoming';
    if (currentMin >= startMin && currentMin <= endMin) return 'Current';
    return 'Completed';
  };

  // Dynamic Substitution Duties State & Backend API Integration
  const [apiSubstitutions, setApiSubstitutions] = useState<any[]>([]);

  useEffect(() => {
    let isMounted = true;
    const loadSubstitutions = async () => {
      try {
        const tName = `${teacher.firstName || ''} ${teacher.lastName || ''}`.trim();
        const res: any = await fetchTeacherSubstitutionsApi(
          todayStr,
          teacher.id || undefined,
          tName || undefined,
          selectedAcademicYear,
          selectedBranch
        );
        if (isMounted) {
          if (res && res.success && Array.isArray(res.data)) {
            setApiSubstitutions(res.data);
          } else {
            setApiSubstitutions([]);
          }
        }
      } catch {
        if (isMounted) setApiSubstitutions([]);
      }
    };
    loadSubstitutions();
    return () => { isMounted = false; };
  }, [todayStr, teacher.id, teacher.firstName, teacher.lastName, selectedAcademicYear, selectedBranch]);

  const substitutionSchedule = useMemo(() => {
    return apiSubstitutions;
  }, [apiSubstitutions]);

  // Derived Free Periods Today dynamically synced with master activePeriods, scheduled lectures, and substitution duties
  const freePeriods = useMemo(() => {
    const busyScheduleSlots = (teacherTodaysSchedule || []).map(s => (s.timeSlot || '').trim().toLowerCase());
    const busySubSlots = (substitutionSchedule || []).map(s => (s.time || '').trim().toLowerCase());
    const allBusySlots = [...busyScheduleSlots, ...busySubSlots];
    
    // Master active periods (fallback to periodSettings if inside initial render)
    const masterOnly = (periodSettings || []).filter(p => p.status === 'Active' && (!p.className || p.className === 'Master' || p.className === 'All'));
    const sourcePeriods = masterOnly.length > 0 ? masterOnly : (periodSettings || []).filter(p => p.status === 'Active');

    const uniqueMap = new Map<string, PeriodSetting>();
    sourcePeriods.forEach(p => {
      const key = `${p.startTime} - ${p.endTime}`;
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, p);
      }
    });

    const activeList = Array.from(uniqueMap.values()).sort((a, b) => (a.sequence || 0) - (b.sequence || 0));

    // Filter to teaching periods ONLY (exclude Break & Lunch)
    const teachingPeriods = (activeList || []).filter(p => {
      const pType = (p.periodType || '').toLowerCase();
      const pName = (p.periodName || '').toLowerCase();
      return !p.isBreak && !pType.includes('break') && !pType.includes('lunch') && !pName.includes('break') && !pName.includes('lunch');
    });

    // A period is free if teacher has no lecture AND no substitution duty in that timeSlot today
    const free = (teachingPeriods || []).filter(p => {
      const slotStr = `${p.startTime} - ${p.endTime}`.trim().toLowerCase();
      return !allBusySlots.some(b => b === slotStr || b.includes(slotStr) || slotStr.includes(b));
    });

    return free.map((p) => ({
      periodName: p.periodName,
      timeSlot: `${p.startTime} - ${p.endTime}`,
      suggestion: 'Available'
    }));
  }, [teacherTodaysSchedule, substitutionSchedule, periodSettings]);

  const handleOpenLessonPlan = (subject: string) => {
    const cleanSub = (subject || '').trim();
    const masterSub = (subjects || []).find(
      s => s.name?.toLowerCase().trim() === cleanSub.toLowerCase()
    );
    setSelectedLessonPlan({
      subject: cleanSub || '—',
      code: masterSub?.code || '',
      department: masterSub?.department || ''
    });
    setShowLessonPlanModal(true);
  };

  const handleOpenClassInfo = (classSec: string, subject: string, room: string) => {
    const cleanCls = classSec.split('-')[0].replace(/^Class\s*/i, '').trim();
    const cleanSec = (classSec.split('-')[1] || '').replace(/^Section\s*/i, '').trim();

    const count = (students || []).filter((s: any) => {
      const sCls = (s.className || '').replace(/^Class\s*/i, '').trim();
      const sSec = (s.section || '').replace(/^Section\s*/i, '').trim();
      return sCls.toLowerCase() === cleanCls.toLowerCase() && sSec.toLowerCase() === cleanSec.toLowerCase();
    }).length;

    const assignedCT = (teacherAssignments || []).find((ta: any) => {
      const taCls = (ta.className || '').replace(/^Class\s*/i, '').trim();
      const taSec = (ta.section || '').replace(/^Section\s*/i, '').trim();
      const isCT = (ta.role || '').toLowerCase().includes('class') || ta.isClassTeacher === true;
      return isCT && taCls.toLowerCase() === cleanCls.toLowerCase() && taSec.toLowerCase() === cleanSec.toLowerCase();
    });

    const clsObj = (academicClasses || []).find(c =>
      (c.name || '').replace(/^Class\s*/i, '').trim().toLowerCase() === cleanCls.toLowerCase()
    );
    const secCTMap = (clsObj as any)?.sectionTeachers || {};
    const secCTName = secCTMap[cleanSec] || secCTMap[`Section ${cleanSec}`] || secCTMap[cleanSec.toUpperCase()] || '';
    const displayRoomVal = getDisplayRoom(room, cleanCls, cleanSec);

    setSelectedClassInfo({
      className: classSec.startsWith('Class ') ? classSec : `Class ${classSec}`,
      subject: subject || '—',
      room: displayRoomVal || 'Not Assigned',
      studentStrength: count,
      classTeacher: assignedCT?.teacherName || secCTName || 'Not Assigned'
    });
    setShowClassInfoModal(true);
  };

  const handleQuickActionClick = (moduleName: string) => {
    if (onNavigate) {
      onNavigate(moduleName);
    }
  };

  const classOptions = useMemo(() => {
    const list = Array.isArray(academicClasses) ? academicClasses : [];
    const names = list.map(c => c?.name).filter(Boolean);
    return names.sort(compareClassesAscending);
  }, [academicClasses]);
  const getSectionsForClass = (className?: string) => {
    if (!className) return [];
    const list = Array.isArray(academicClasses) ? academicClasses : [];
    return list.find(c => c?.name === className)?.sections || [];
  };

  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSection, setSelectedSection] = useState('');

  const [selectedTeacherName, setSelectedTeacherName] = useState<string>('');

  const [isPeriodModalOpen, setIsPeriodModalOpen] = useState(false);
  const [periodFormData, setPeriodFormData] = useState<Partial<PeriodSetting>>({
    periodName: '',
    startTime: '',
    endTime: '',
    sequence: 1,
    periodType: 'Teaching',
    status: 'Active'
  });
  const [deletingPeriodSetting, setDeletingPeriodSetting] = useState<PeriodSetting | null>(null);
  const [customPeriodType, setCustomPeriodType] = useState('');
  const [isEditingMaster, setIsEditingMaster] = useState(false);
  const [isAutoGeneratorOpen, setIsAutoGeneratorOpen] = useState(false);
  const [isBulkAssignModalOpen, setIsBulkAssignModalOpen] = useState(false);
  const [bulkSelectedClasses, setBulkSelectedClasses] = useState<string[]>([]);
  const [bulkSearchQuery, setBulkSearchQuery] = useState('');
  const [showApplySuggestion, setShowApplySuggestion] = useState(false);
  const [isSubjectDropdownOpen, setIsSubjectDropdownOpen] = useState(false);
  const [subjectSearchQuery, setSubjectSearchQuery] = useState('');
  const [isTeacherDropdownOpen, setIsTeacherDropdownOpen] = useState(false);
  const [teacherSearchQuery, setTeacherSearchQuery] = useState('');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null);
  const [deletingSlot, setDeletingSlot] = useState<TimetableSlot | null>(null);

  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  const baseDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const days = includeSaturday ? [...baseDays, 'Saturday'] : baseDays;

  const sectionOptions = useMemo(
    () => {
      if (!selectedClass) return [];
      return (academicClasses || []).find(c => c.name === selectedClass)?.sections || [];
    },
    [academicClasses, selectedClass]
  );

  const classTimetable = useMemo(() => {
    const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');
    return (timetable || []).filter(
      t => norm(t.className) === norm(selectedClass) && norm(t.section) === norm(selectedSection)
    );
  }, [timetable, selectedClass, selectedSection]);

  useEffect(() => {
    if (selectedClass && selectedSection && sectionOptions.length > 0 && !sectionOptions.includes(selectedSection)) {
      setSelectedSection(sectionOptions[0]);
    }
  }, [sectionOptions, selectedSection, selectedClass]);

  const lastFetchedTimetableRef = useRef<string>('');

  useEffect(() => {
    if (selectedClass && selectedSection) {
      const clsObj = (academicClasses || []).find(c => c.name === selectedClass);
      if (clsObj) {
        const fetchKey = `${clsObj.id}_${selectedSection}_${academicYear}`;
        if (lastFetchedTimetableRef.current === fetchKey) return;
        lastFetchedTimetableRef.current = fetchKey;
        loadTimetableForClassSection(clsObj.id, selectedSection, academicYear);
      }
    }
  }, [selectedClass, selectedSection, academicYear, academicClasses]);

  const lastLoadedClassSec = useRef<string>('');

  useEffect(() => {
    if (selectedClass && selectedSection) {
      const key = `${selectedClass}-${selectedSection}`;
      const hasSaturdaySlots = (classTimetable || []).some(t => t.day === 'Saturday');
      
      // Auto-enable Saturday if slots exist
      if (hasSaturdaySlots) {
        setIncludeSaturday(true);
      } else if (lastLoadedClassSec.current !== key) {
        // Only auto-disable Saturday when switching class/section
        setIncludeSaturday(false);
        lastLoadedClassSec.current = key;
      }
    }
  }, [selectedClass, selectedSection, classTimetable]);

  useEffect(() => {
    if (isBulkAssignModalOpen) {
      const remaining: string[] = [];
      (academicClasses || []).forEach(c => {
        (c.sections || ['A']).forEach(sec => {
          const hasCustom = (periodSettings || []).some(p => p.className === c.name && p.section === sec && p.status === 'Active');
          if (!hasCustom) {
            remaining.push(`${c.name}-${sec}`);
          }
        });
      });
      setBulkSelectedClasses(remaining);
    }
  }, [isBulkAssignModalOpen, periodSettings, academicClasses]);

  // Master periods with strict chronological sequence and non-overlapping timeline integrity
  const masterPeriods = useMemo(() => {
    const masterRaw = (periodSettings || []).filter(p => 
      p.status === 'Active' && 
      (!p.className || p.className === 'Master' || p.className === 'All' || p.className === '')
    );

    // Sort strictly by start time, then sequence
    const sorted = [...masterRaw].sort((a, b) => {
      const startA = parseSortable(a.startTime);
      const startB = parseSortable(b.startTime);
      if (startA !== startB) return startA - startB;
      const seqA = Number(a.sequence) || 99;
      const seqB = Number(b.sequence) || 99;
      return seqA - seqB;
    });

    const uniqueMaster: PeriodSetting[] = [];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    let lastEndMin = -1;

    sorted.forEach((p, idx) => {
      const idKey = p.id ? String(p.id).trim() : '';
      const nameKey = (p.periodName || '').trim().toLowerCase();
      const pStart = parseSortable(p.startTime);
      const pEnd = parseSortable(p.endTime);

      if (pStart >= 9999 || pEnd >= 9999 || pStart >= pEnd) return;

      const isDuplicate = (idKey && seenIds.has(idKey)) || (nameKey && seenNames.has(nameKey));
      // Overlap check: period cannot start before the previous period has finished (allow 1 min tolerance)
      const hasOverlap = pStart < lastEndMin - 1;

      if (!isDuplicate && !hasOverlap) {
        if (idKey) seenIds.add(idKey);
        if (nameKey) seenNames.add(nameKey);
        lastEndMin = Math.max(lastEndMin, pEnd);
        uniqueMaster.push({
          ...p,
          sequence: idx + 1
        });
      }
    });

    return uniqueMaster;
  }, [periodSettings]);

  const activeBranchPeriods = useMemo(() => {
    const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');
    const specific = (periodSettings || []).filter(p => 
      norm(p.className) === norm(selectedClass) && 
      norm(p.section) === norm(selectedSection) && 
      p.status === 'Active'
    );
    if (specific.length > 0) {
      const sorted = [...specific].sort((a, b) => {
        const startA = parseSortable(a.startTime);
        const startB = parseSortable(b.startTime);
        if (startA !== startB) return startA - startB;
        return (a.sequence || 0) - (b.sequence || 0);
      });
      const uniqueSpecific: PeriodSetting[] = [];
      let lastEndMin = -1;
      sorted.forEach((p, idx) => {
        const pStart = parseSortable(p.startTime);
        const pEnd = parseSortable(p.endTime);
        if (pStart >= 9999 || pEnd >= 9999 || pStart >= pEnd) return;
        if (pStart >= lastEndMin - 1) {
          lastEndMin = Math.max(lastEndMin, pEnd);
          uniqueSpecific.push({
            ...p,
            sequence: idx + 1
          });
        }
      });
      return uniqueSpecific;
    }
    return masterPeriods;
  }, [periodSettings, selectedClass, selectedSection, masterPeriods]);

  const parseTo24 = (timeStr: any) => {
    if (!timeStr || typeof timeStr !== 'string') return '09:00';
    const match = timeStr.match(/(\d+):(\d+)\s*(AM|PM)/i);
    if (!match) return '09:00';
    let [_, h, m, p] = match;
    let hr = parseInt(h, 10);
    if (p.toUpperCase() === 'PM' && hr !== 12) hr += 12;
    if (p.toUpperCase() === 'AM' && hr === 12) hr = 0;
    return `${hr.toString().padStart(2, '0')}:${m}`;
  };

  const formatTo12 = (time24: string) => {
    if (!time24) return '';
    const [h, m] = time24.split(':');
    let hr = parseInt(h, 10);
    const ampm = hr >= 12 ? 'PM' : 'AM';
    hr = hr % 12;
    hr = hr ? hr : 12;
    return `${hr.toString().padStart(2, '0')}:${m} ${ampm}`;
  };



  const timetableStatus = useMemo(() => {
    if ((classTimetable || []).length === 0) return 'Draft';
    return (classTimetable || []).every(t => t.status === 'Published') ? 'Published' : 'Draft';
  }, [classTimetable]);

  const timeSlots = useMemo(() => {
    if (activeBranchPeriods && activeBranchPeriods.length > 0) {
      return activeBranchPeriods.map(p => `${p.startTime} - ${p.endTime}`);
    }
    const list: string[] = [];
    (classTimetable || []).forEach(t => {
      const ts = t.timeSlot || (t.startTime && t.endTime ? `${t.startTime} - ${t.endTime}` : '');
      if (ts && !list.includes(ts)) {
        list.push(ts);
      }
    });

    return list.sort((a, b) => parseSortable(a) - parseSortable(b));
  }, [classTimetable, activeBranchPeriods]);

  const [formData, setFormData] = useState<Partial<TimetableSlot>>({
    day: 'Monday',
    timeSlot: '',
    className: '',
    section: '',
    subject: '',
    teacherName: '',
    roomNo: ''
  });

  const availableClassSubjects = useMemo(() => {
    const targetClass = formData.className || selectedClass || '';
    if (!targetClass) return subjects || [];
    const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');
    const clsObj = (academicClasses || []).find(c => norm(c.name) === norm(targetClass));
    const assignedNames = clsObj?.subjects || [];
    const targetSec = formData.section || selectedSection || '';
    const teacherAssignedNames = (teacherAssignments || [])
      .filter(ta => norm(ta.className) === norm(targetClass) && (!targetSec || norm(ta.section) === norm(targetSec)))
      .map(ta => ta.subject);
    const combinedNames = Array.from(new Set([...assignedNames, ...teacherAssignedNames]));
    if (combinedNames.length > 0) {
      return combinedNames.map((name, idx) => {
        const globalSub = (subjects || []).find(s => (s.name || '').toLowerCase().trim() === (name || '').toLowerCase().trim());
        return {
          id: globalSub?.id || `class-sub-${idx}-${name}`,
          name: name,
          weeklyPeriodCount: globalSub?.weeklyPeriodCount || 5,
          code: globalSub?.code || globalSub?.subjectId || ''
        };
      });
    }
    return subjects || [];
  }, [academicClasses, formData.className, formData.section, selectedClass, selectedSection, teacherAssignments, subjects]);

  const autoAssignedTeacher = useMemo(() => {
    const targetClass = formData.className || selectedClass || '';
    const targetSec = formData.section || selectedSection || '';
    const targetSub = formData.subject || '';
    if (!targetSub || !targetClass) return '';

    const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');

    // 1. Direct Teacher Assignment mapping for (class, section, subject)
    const assigned = (teacherAssignments || []).find(
      ta => norm(ta.className) === norm(targetClass) &&
            (!targetSec || norm(ta.section) === norm(targetSec)) &&
            norm(ta.subject) === norm(targetSub)
    );
    if (assigned?.teacherName) return assigned.teacherName;

    // 2. Class / Section Teacher mapping from Class Management
    const clsObj = (academicClasses || []).find(c => norm(c.name) === norm(targetClass));
    const secTeachers = (clsObj as any)?.sectionTeachers || {};
    const secKey = targetSec || 'A';
    const cleanSecKey = secKey.replace(/^Section\s*/i, '').trim();
    const classTeacherName = secTeachers[secKey] || secTeachers[cleanSecKey] || secTeachers[`Section ${cleanSecKey}`];
    if (classTeacherName) return classTeacherName;

    // 3. Fallback: Staff with subject in assignedSubjects
    const fallbackStaff = (teachingStaff || []).find(s => (s.assignedSubjects || []).some(sub => norm(sub) === norm(targetSub)));
    if (fallbackStaff) return `${fallbackStaff.firstName} ${fallbackStaff.lastName}`;
    return 'Unassigned';
  }, [formData.subject, formData.className, formData.section, selectedClass, selectedSection, teacherAssignments, teachingStaff, academicClasses]);

  useEffect(() => {
    if (autoAssignedTeacher && formData.subject) {
      setFormData(prev => ({ ...prev, teacherName: autoAssignedTeacher }));
    }
  }, [autoAssignedTeacher, formData.subject]);

  const getDisplayRoom = (slotRoom?: string, className?: string, section?: string): string => {
    const targetClass = className || selectedClass;
    const targetSection = section || selectedSection;

    // 1. Check Class Management sectionDetails first for pre-configured room number
    const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');
    const cls = academicClasses.find(c => norm(c.name) === norm(targetClass));
    const secDetails = cls?.sectionDetails?.[targetSection] ||
                       cls?.sectionDetails?.[targetSection?.toUpperCase()] ||
                       cls?.sectionDetails?.[targetSection?.toLowerCase()];
    const secRoom = secDetails?.roomNo?.trim() || (secDetails as any)?.roomNumber?.trim();

    if (
      secRoom &&
      secRoom.toLowerCase() !== 'classroom' &&
      secRoom.toLowerCase() !== 'unassigned' &&
      secRoom.toLowerCase() !== 'undefined' &&
      secRoom.toLowerCase() !== 'null'
    ) {
      if (/^\d+[A-Za-z]?$/.test(secRoom)) {
        return `Room ${secRoom}`;
      }
      return secRoom;
    }

    // 2. Check slotRoom from the timetable slot if present and non-generic
    const trimmedSlot = (slotRoom || '').trim();
    if (
      trimmedSlot &&
      trimmedSlot.toLowerCase() !== 'classroom' &&
      trimmedSlot.toLowerCase() !== 'unassigned' &&
      trimmedSlot.toLowerCase() !== 'undefined' &&
      trimmedSlot.toLowerCase() !== 'null' &&
      !/^Room\s+[A-Z]$/i.test(trimmedSlot)
    ) {
      if (/^\d+[A-Za-z]?$/.test(trimmedSlot)) {
        return `Room ${trimmedSlot}`;
      }
      return trimmedSlot;
    }

    return 'Not Assigned';
  };

  const runValidationEngine = (testSlot: Partial<TimetableSlot>, currentId?: string): string[] => {
    const errors: string[] = [];
    if (!testSlot.day || !testSlot.timeSlot || !testSlot.className || !testSlot.section || !testSlot.subject) return errors;

    const periodObj = activeBranchPeriods.find(p => `${p.startTime} - ${p.endTime}` === testSlot.timeSlot);
    if (periodObj && (periodObj.periodType === 'Break' || periodObj.periodType === 'Lunch')) {
      errors.push(`Invalid Period: Subject cannot be assigned during ${periodObj.periodName} (${periodObj.periodType}).`);
    }

    const duplicateSlot = timetable.find(t =>
      t.id !== currentId && t.className === testSlot.className && t.section === testSlot.section && t.day === testSlot.day && t.timeSlot === testSlot.timeSlot
    );
    if (duplicateSlot) errors.push(`Duplicate Allocation: ${testSlot.className}-${testSlot.section} already has ${duplicateSlot.subject} assigned at ${testSlot.timeSlot} on ${testSlot.day}.`);

    if (testSlot.teacherName && testSlot.teacherName !== 'Unassigned' && testSlot.teacherName !== '--') {
      const teacherConflict = timetable.find(t =>
        t.id !== currentId &&
        t.teacherName &&
        t.teacherName !== 'Unassigned' &&
        t.teacherName !== '--' &&
        t.teacherName.trim().toLowerCase() === testSlot.teacherName.trim().toLowerCase() &&
        t.day === testSlot.day &&
        t.timeSlot === testSlot.timeSlot
      );
      if (teacherConflict) errors.push(`Teacher Conflict: ${testSlot.teacherName} is already assigned to teach ${teacherConflict.className}-${teacherConflict.section} at ${testSlot.timeSlot} on ${testSlot.day}.`);
    }

    const subjObj = (subjects || []).find(s => s.name === testSlot.subject);
    const weeklyLimit = subjObj?.weeklyPeriodCount || 5;
    const existingSubjectCount = (timetable || []).filter(t => t.id !== currentId && t.className === testSlot.className && t.section === testSlot.section && t.subject === testSlot.subject).length;
    if (existingSubjectCount >= weeklyLimit) errors.push(`Subject Weekly Limit Exceeded: ${testSlot.subject} has a maximum limit of ${weeklyLimit} periods/week for ${testSlot.className}-${testSlot.section}.`);

    if (testSlot.teacherName && testSlot.teacherName !== 'Unassigned' && testSlot.teacherName !== '--') {
      const teacherObj = (teachingStaff || []).find(s => `${s.firstName} ${s.lastName}`.trim().toLowerCase() === testSlot.teacherName?.trim().toLowerCase());
      const dailyLimit = teacherObj?.dailyWorkloadLimit || 5;
      const teacherDayCount = (timetable || []).filter(t =>
        t.id !== currentId &&
        t.teacherName &&
        t.teacherName.trim().toLowerCase() === testSlot.teacherName.trim().toLowerCase() &&
        t.day === testSlot.day
      ).length;
      if (teacherDayCount >= dailyLimit) errors.push(`Teacher Daily Workload Limit: ${testSlot.teacherName} exceeds the limit of ${dailyLimit} periods on ${testSlot.day}.`);

      const weeklyWLimit = teacherObj?.weeklyWorkloadLimit || 24;
      const teacherWeekCount = (timetable || []).filter(t =>
        t.id !== currentId &&
        t.teacherName &&
        t.teacherName.trim().toLowerCase() === testSlot.teacherName.trim().toLowerCase()
      ).length;
      if (teacherWeekCount >= weeklyWLimit) errors.push(`Teacher Weekly Workload Limit: ${testSlot.teacherName} exceeds the limit of ${weeklyWLimit} periods/week.`);
    }

    return errors;
  };

  const handleOpenAdd = (day?: string, slot?: string) => {
    setEditingSlot(null);
    setValidationErrors([]);
    const initialClassName = selectedClass || academicClasses[0]?.name || '';
    const clsObj = academicClasses.find(c => c.name.toLowerCase().trim() === initialClassName.toLowerCase().trim());
    const assignedNames = clsObj?.subjects || [];
    const firstSubject = assignedNames[0] || subjects[0]?.name || '';
    const firstPeriod = activeBranchPeriods[0];
    const defaultStart = firstPeriod ? firstPeriod.startTime : '08:00 AM';
    const defaultEnd = firstPeriod ? firstPeriod.endTime : '08:45 AM';
    const defaultSlot = firstPeriod ? `${firstPeriod.startTime} - ${firstPeriod.endTime}` : '';
    if (slot) {
      const parts = slot.split('-');
      setStartTime(parseTo24(parts[0]?.trim() || defaultStart));
      setEndTime(parseTo24(parts[1]?.trim() || defaultEnd));
    } else {
      setStartTime(parseTo24(defaultStart));
      setEndTime(parseTo24(defaultEnd));
    }
    const initialSlot = {
      day: (day as any) || 'Monday',
      timeSlot: slot || defaultSlot,
      className: initialClassName,
      section: selectedSection,
      subject: firstSubject,
      teacherName: '',
      roomNo: clsObj?.sectionDetails?.[selectedSection]?.roomNo || '',
      status: 'Draft' as 'Draft' | 'Published' | 'Archived'
    };
    setFormData(initialSlot);
    setIsSubjectDropdownOpen(false);
    setSubjectSearchQuery('');
    setIsFormOpen(true);
  };

  const handleOpenEdit = (t: TimetableSlot) => {
    setEditingSlot(t);
    setValidationErrors([]);
    setFormData(t);
    const parts = t.timeSlot.split('-');
    const firstPeriod = activeBranchPeriods[0];
    const defaultStart = firstPeriod ? firstPeriod.startTime : '08:00 AM';
    const defaultEnd = firstPeriod ? firstPeriod.endTime : '08:45 AM';
    setStartTime(parseTo24(parts[0]?.trim() || defaultStart));
    setEndTime(parseTo24(parts[1]?.trim() || defaultEnd));
    setIsSubjectDropdownOpen(false);
    setSubjectSearchQuery('');
    setIsFormOpen(true);
  };

  const handleSubmit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!formData.subject || !formData.className || !formData.section) return;

    const timeSlotStr = `${formatTo12(startTime)} - ${formatTo12(endTime)}`;
    const clsObj = academicClasses.find(c => c.name.toLowerCase().trim() === formData.className?.toLowerCase().trim());
    const finalData = {
      ...formData,
      teacherName: autoAssignedTeacher,
      timeSlot: timeSlotStr,
      academicYear,
      branch: selectedBranch || clsObj?.campus || clsObj?.branch || '',
      roomNo: formData.roomNo || clsObj?.sectionDetails?.[formData.section]?.roomNo || '',
      status: (formData.status || 'Draft') as 'Draft' | 'Published'
    };

    const errors = runValidationEngine(finalData, editingSlot?.id);
    if (errors.length > 0) {
      setValidationErrors(errors);
      addToast('warning', 'Timetable Validation Failure', 'Please resolve schedule conflicts before saving.');
      return;
    }

    if (editingSlot) {
      updateTimetableSlot(editingSlot.id, finalData);
      addToast('success', 'Period Slot Updated', `Updated ${finalData.subject} period slot`);
    } else {
      addTimetableSlot(finalData as Omit<TimetableSlot, 'id'>);
      addToast('success', 'Period Slot Added', `Assigned ${finalData.subject} to ${finalData.day}`);
    }
    setIsFormOpen(false);
  };

  const handlePublishTimetable = () => {
    publishClassTimetable(selectedClass, selectedSection, academicYear, selectedBranch);
    addToast('success', 'Timetable Published', `Published timetable for ${selectedClass}-${selectedSection}.`);
  };

  const handleAddPeriodSettingSubmit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!periodFormData.periodName || !periodFormData.startTime || !periodFormData.endTime) return;
    
    // Duplicate validation
    const targetClass = isEditingMaster ? undefined : selectedClass;
    const targetSection = isEditingMaster ? undefined : selectedSection;

    const isDuplicate = periodSettings.some(p => {
      if (p.id === periodFormData.id) return false;
      if (p.status !== 'Active') return false;

      const sameScope =
        (!p.className && !p.section && !targetClass && !targetSection) ||
        (p.className === targetClass && p.section === targetSection);

      if (!sameScope) return false;

      const sameName = p.periodName.trim().toLowerCase() === periodFormData.periodName!.trim().toLowerCase();
      const sameSequence = Number(p.sequence) === Number(periodFormData.sequence);
      const sameTime = p.startTime === periodFormData.startTime && p.endTime === periodFormData.endTime;

      return sameName || sameSequence || sameTime;
    });

    if (isDuplicate) {
      addToast('error', 'Duplicate Period', 'A period with the same name, sequence, or time range already exists in this schedule.');
      return;
    }

    const finalPeriodType = periodFormData.periodType === 'Other' ? customPeriodType : periodFormData.periodType;
    const currentClassObj = academicClasses.find(c => c.name.toLowerCase().trim() === selectedClass.toLowerCase().trim());
    const currentBranch = selectedBranch || currentClassObj?.campus || currentClassObj?.branch || '';
    
    if (periodFormData.id) {
      if (isEditingMaster || periodFormData.className) {
        updatePeriodSetting(periodFormData.id, {
          ...periodFormData,
          periodType: finalPeriodType || 'Teaching'
        });
        addToast('success', 'Period Configured', `Updated ${periodFormData.periodName}`);
      } else {
        // Cloning master periods for this class since we edited an inherited period
        masterPeriods.forEach(mp => {
          if (mp.id === periodFormData.id) {
            addPeriodSetting({
              academicYear,
              branch: currentBranch,
              className: selectedClass,
              section: selectedSection,
              periodName: periodFormData.periodName!,
              startTime: periodFormData.startTime!,
              endTime: periodFormData.endTime!,
              sequence: Number(periodFormData.sequence || mp.sequence),
              periodType: finalPeriodType || 'Teaching',
              status: 'Active'
            });
          } else {
            addPeriodSetting({
              academicYear: mp.academicYear,
              branch: mp.branch || currentBranch,
              className: selectedClass,
              section: selectedSection,
              periodName: mp.periodName,
              startTime: mp.startTime,
              endTime: mp.endTime,
              sequence: mp.sequence,
              periodType: mp.periodType,
              status: 'Active'
            });
          }
        });
        addToast('success', 'Custom Schedule Created', `Customized ${periodFormData.periodName} for ${selectedClass}-${selectedSection}`);
      }
    } else {
      if (isEditingMaster) {
        addPeriodSetting({
          academicYear,
          branch: currentBranch,
          periodName: periodFormData.periodName,
          startTime: periodFormData.startTime,
          endTime: periodFormData.endTime,
          sequence: Number(periodFormData.sequence || (masterPeriods.length + 1)),
          periodType: finalPeriodType || 'Teaching',
          status: 'Active'
        });
        addToast('success', 'Period Configured', `Added ${periodFormData.periodName} to Master Template`);
        setShowApplySuggestion(true);
      } else {
        addPeriodSetting({
          academicYear,
          branch: currentBranch,
          className: selectedClass,
          section: selectedSection,
          periodName: periodFormData.periodName,
          startTime: periodFormData.startTime,
          endTime: periodFormData.endTime,
          sequence: Number(periodFormData.sequence || 9),
          periodType: finalPeriodType || 'Teaching',
          status: 'Active'
        });
        addToast('success', 'Period Configured', `Added custom period ${periodFormData.periodName} to ${selectedClass}-${selectedSection}`);
      }
    }
    setIsPeriodModalOpen(false);
  };

  const handleDeletePeriod = (p: PeriodSetting) => {
    if (isEditingMaster || p.className) {
      deletePeriodSetting(p.id);
      addToast('success', 'Period Deleted', `Deleted ${p.periodName}`);
    } else {
      masterPeriods.forEach(mp => {
        if (mp.id !== p.id) {
          addPeriodSetting({
            academicYear: mp.academicYear,
            branch: mp.branch,
            className: selectedClass,
            section: selectedSection,
            periodName: mp.periodName,
            startTime: mp.startTime,
            endTime: mp.endTime,
            sequence: mp.sequence,
            periodType: mp.periodType,
            status: 'Active'
          });
        }
      });
      addToast('success', 'Custom Schedule Created', `Removed ${p.periodName} from ${selectedClass}-${selectedSection}`);
    }
  };

  const handleSaveBulkAssign = () => {
    if (bulkSelectedClasses.length === 0) {
      addToast('warning', 'Selection Required', 'Please select at least one class and section.');
      return;
    }

    bulkAssignPeriods(bulkSelectedClasses);

    addToast('success', 'Periods Assigned', `Periods successfully assigned to ${bulkSelectedClasses.length} class-section combinations.`);
    setIsBulkAssignModalOpen(false);
    setBulkSelectedClasses([]);
    setBulkSearchQuery('');
  };

  const handlePrint = () => {
    window.scrollTo(0, 0);
    if (activeTab === 'period-settings') {
      setActiveTab('class-timetable');
      setTimeout(() => window.print(), 200);
    } else {
      setTimeout(() => window.print(), 50);
    }
  };

  if (isTeacher) {
    const weeklyDays = includeSaturday ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    
    // Filter to active periods, prioritizing master periods or sequence-ordered periods
    const allActive = (periodSettings || []).filter(p => p.status === 'Active');
    const masterOnly = (allActive || []).filter(p => !p.className || p.className === 'Master' || p.className === 'All');
    const sourceList = masterOnly.length > 0 ? masterOnly : allActive;

    // Sort by sequence, then by start time
    const sortedPeriods = [...sourceList].sort((a, b) => {
      const seqA = a.sequence || 99;
      const seqB = b.sequence || 99;
      if (seqA !== seqB) return seqA - seqB;
      return parseSortable(a.startTime) - parseSortable(b.startTime);
    });

    // Build strict non-overlapping period timeline from admin period settings
    const activePeriods: PeriodSetting[] = [];
    sortedPeriods.forEach(p => {
      if (!p.startTime || !p.endTime) return;
      const pStart = parseSortable(p.startTime);
      const pEnd = parseSortable(p.endTime);
      if (pStart >= 9999 || pEnd >= 9999 || pStart >= pEnd) return;

      const hasOverlap = activePeriods.some(ex => {
        const exStart = parseSortable(ex.startTime);
        const exEnd = parseSortable(ex.endTime);
        return (pStart < exEnd && pEnd > exStart);
      });

      if (!hasOverlap) {
        activePeriods.push(p);
      }
    });

    activePeriods.sort((a, b) => parseSortable(a.startTime) - parseSortable(b.startTime));

    // Merge master active period slots WITH any additional real time slots from the teacher's admin-assigned timetable
    const slotKeySet = new Set<string>();
    const weeklyTimeSlots: string[] = [];

    activePeriods.forEach(p => {
      const label = `${p.startTime} - ${p.endTime}`;
      const key = normalizeSlotTime(label);
      if (key && !slotKeySet.has(key)) {
        slotKeySet.add(key);
        weeklyTimeSlots.push(label);
      }
    });

    teacherAllDynamicSlots.forEach(t => {
      const rawSlot = (t.timeSlot || (t.startTime && t.endTime ? `${t.startTime} - ${t.endTime}` : '')).trim();
      const key = normalizeSlotTime(rawSlot);
      if (key && !slotKeySet.has(key)) {
        slotKeySet.add(key);
        weeklyTimeSlots.push(rawSlot);
      }
    });

    weeklyTimeSlots.sort((a, b) => {
      const startA = parseSortable(a.split('-')[0] || '');
      const startB = parseSortable(b.split('-')[0] || '');
      return startA - startB;
    });

    const findTeacherSlotsForDay = (slot: string, day: string) => {
      const targetKey = normalizeSlotTime(slot);
      return teacherAllDynamicSlots.filter(t => {
        if (t.day && t.day !== 'All' && t.day.toLowerCase() !== day.toLowerCase()) return false;
        const slotStr = (t.timeSlot || (t.startTime && t.endTime ? `${t.startTime} - ${t.endTime}` : '')).trim();
        return normalizeSlotTime(slotStr) === targetKey;
      });
    };

    const totalWeeklyTeachingPeriods = weeklyTimeSlots.reduce((sum, slot) => {
      const ps = activePeriods.find(p => normalizeSlotTime(`${p.startTime} - ${p.endTime}`) === normalizeSlotTime(slot));
      if (ps?.periodType === 'Break' || ps?.periodType === 'Lunch') return sum;
      return sum + weeklyDays.reduce((daySum, day) => daySum + findTeacherSlotsForDay(slot, day).length, 0);
    }, 0);

    const printedDateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    return (
      <div id="teacher-timetable-printable" className="space-y-6 animate-in fade-in duration-300 text-xs pb-12 print:space-y-4 print:pb-0 print:bg-white print:text-slate-900">
        <style>{`
          @media print {
            #teacher-timetable-printable,
            #teacher-timetable-printable * {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            #teacher-timetable-printable {
              width: 100% !important;
              max-width: 100% !important;
              padding: 8px 10px !important;
              margin: 0 !important;
              background: #ffffff !important;
              color: #0f172a !important;
            }
            #teacher-timetable-printable table {
              width: 100% !important;
              border-collapse: collapse !important;
              table-layout: fixed !important;
            }
            #teacher-timetable-printable th {
              background-color: #f1f5f9 !important;
              color: #0f172a !important;
              border: 1px solid #334155 !important;
              padding: 7px 6px !important;
              font-size: 9.5px !important;
              font-weight: 800 !important;
              text-align: center !important;
              text-transform: uppercase !important;
              letter-spacing: 0.04em !important;
            }
            #teacher-timetable-printable th:first-child {
              width: 19% !important;
              text-align: left !important;
              padding-left: 8px !important;
            }
            #teacher-timetable-printable td {
              border: 1px solid #64748b !important;
              padding: 7px 5px !important;
              vertical-align: middle !important;
              color: #0f172a !important;
              word-wrap: break-word !important;
              white-space: normal !important;
            }
            #teacher-timetable-printable tr.print-break-row td {
              background-color: #f8fafc !important;
              color: #475569 !important;
              font-size: 9.5px !important;
              padding: 5px 6px !important;
            }
            #teacher-timetable-printable .print-slot-box {
              background: transparent !important;
              border: none !important;
              box-shadow: none !important;
              padding: 0 !important;
              margin: 0 !important;
              width: 100% !important;
              text-align: center !important;
            }
          }
        `}</style>

        {/* Official Print-Only Institutional Header (matches Progress Card) */}
        <div className="hidden print:block">
          <SchoolPrintHeader
            compact
            showAlways
            academicYear={academicYear}
          />
          <div className="text-center -mt-1 mb-3">
            <span
              style={{ backgroundColor: '#0f172a', color: '#ffffff' }}
              className="inline-block px-4 py-1 rounded-full text-[10px] font-black tracking-widest uppercase"
            >
              {viewMode === 'week' ? 'TEACHER WEEKLY TIMETABLE' : "TEACHER DAILY TIMETABLE"}
            </span>
          </div>

          {/* Teacher Metadata Strip (Progress Card Info Box Style) */}
          <div
            style={{ border: '1px solid #334155', backgroundColor: '#f8fafc' }}
            className="grid grid-cols-3 gap-x-4 gap-y-2 rounded-lg p-2.5 text-[10.5px] mb-3"
          >
            <div>
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 block">Teacher Name</span>
              <span className="font-extrabold text-slate-900 capitalize">{teacherFullName}</span>
            </div>
            <div>
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 block">Employee ID</span>
              <span className="font-extrabold font-mono text-slate-900">{(teacher as any).empId || teacher.id || '—'}</span>
            </div>
            <div>
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 block">Department</span>
              <span className="font-extrabold text-slate-900">{teacher.department || 'General'}</span>
            </div>
            <div>
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 block">Designation</span>
              <span className="font-extrabold text-slate-900">{(teacher as any).designation || 'Teacher'}</span>
            </div>
            <div>
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 block">
                {viewMode === 'week' ? 'Weekly Teaching Load' : "Today's Periods"}
              </span>
              <span className="font-extrabold text-slate-900">
                {viewMode === 'week'
                  ? `${totalWeeklyTeachingPeriods} Period${totalWeeklyTeachingPeriods !== 1 ? 's' : ''}`
                  : `${teacherTodaysSchedule.length} Period${teacherTodaysSchedule.length !== 1 ? 's' : ''}`}
              </span>
            </div>
            <div>
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 block">Date Issued</span>
              <span className="font-extrabold text-slate-900">{printedDateStr}</span>
            </div>
          </div>
        </div>

        {/* Screen Header */}
        <div className="no-print glass-card py-4 px-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
              Teacher Timetable
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-500 font-bold text-xs">
              <span>👤 Teacher: <strong className="text-slate-900 dark:text-slate-200">{teacherFullName}</strong></span>
              <span>🏢 Dept: <strong className="text-slate-900 dark:text-slate-200">{teacher.department}</strong></span>
              <span>📅 Today: <strong className="text-slate-900 dark:text-slate-200">{new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</strong></span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-2xl border border-slate-200/50 dark:border-slate-700/50">
            <button
              onClick={() => setViewMode('today')}
              className={`px-4 py-2 rounded-xl font-extrabold text-xs transition-all cursor-pointer ${
                viewMode === 'today'
                  ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Today
            </button>
            <button
              onClick={() => setViewMode('week')}
              className={`px-4 py-2 rounded-xl font-extrabold text-xs transition-all cursor-pointer ${
                viewMode === 'week'
                  ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Week
            </button>
          </div>
        </div>

        {viewMode === 'today' && (
          <div className="space-y-6">
            
            {/* Today's Schedule Table - FULL WIDTH */}
            <div className="glass-card p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 space-y-4 shadow-md">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
                <div className="space-y-0.5">
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Calendar className="w-5 h-5 text-brand-600 dark:text-brand-400" /> Today's Lecture Schedule
                  </h3>
                </div>
                <span className="px-3 py-1 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-black text-[10px] shadow-xs">
                  {teacherTodaysSchedule.length} Period{teacherTodaysSchedule.length !== 1 ? 's' : ''}
                </span>
              </div>

              <div className="border border-slate-200/80 dark:border-slate-800/80 rounded-2xl overflow-hidden shadow-xs">
                <table className="w-full text-center border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 font-extrabold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                      <th className="py-3.5 px-4 font-black text-center">TIME SLOT</th>
                      <th className="py-3.5 px-4 font-black text-center">SUBJECT</th>
                      <th className="py-3.5 px-4 font-black text-center">CLASS & SECTION</th>
                      <th className="py-3.5 px-4 font-black text-center">ROOM NUMBER</th>
                      <th className="py-3.5 px-4 font-black text-center">ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                    {teacherTodaysSchedule.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-slate-400 dark:text-slate-500 italic font-bold">
                          No lectures scheduled for you today.
                        </td>
                      </tr>
                    ) : (
                      teacherTodaysSchedule.map((slot, index) => {
                        const isEven = index % 2 === 0;
                        return (
                          <tr 
                            key={slot.id} 
                            className={`transition-colors duration-150 hover:bg-sky-50/20 dark:hover:bg-slate-800/40 text-slate-850 dark:text-slate-200 ${
                              isEven ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/30 dark:bg-slate-900/40'
                            }`}
                          >
                            <td className="py-3.5 px-4 text-center">
                              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sky-50 dark:bg-sky-950/45 border border-sky-100/50 dark:border-sky-900/30 rounded-xl text-[10.5px] font-black text-sky-700 dark:text-sky-400 font-mono shadow-inner">
                                <Clock className="w-3.5 h-3.5 shrink-0 text-sky-600" />
                                {slot.timeSlot}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-center font-black text-sm text-slate-900 dark:text-white">
                              {slot.subject}
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <span className="font-extrabold text-slate-800 dark:text-slate-200 text-xs bg-slate-100/80 dark:bg-slate-800 px-2.5 py-1 rounded-xl border border-slate-200/60 dark:border-slate-700">
                                Class {slot.className.replace(/^Class\s*/i, '')}-{slot.section}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              {(() => {
                                const displayRoom = getDisplayRoom(slot.roomNo, slot.className, slot.section);
                                return (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-900/40 rounded-xl text-[11px] font-extrabold font-mono text-amber-800 dark:text-amber-300 shadow-2xs">
                                    <Building2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                    {displayRoom && displayRoom !== 'Not Assigned' ? displayRoom : 'Not Assigned'}
                                  </span>
                                );
                              })()}
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  onClick={() => handleOpenClassInfo(`${slot.className}-${slot.section}`, slot.subject, slot.roomNo)}
                                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold shadow-2xs transition-colors cursor-pointer"
                                >
                                  Class Details
                                </button>
                                <button
                                  onClick={() => handleOpenLessonPlan(slot.subject)}
                                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold shadow-2xs transition-colors cursor-pointer"
                                >
                                  Lesson Plan
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bottom Row - 3 Column Grid (Substitutions, Free Periods, Quick Actions) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* 1. Substitution Card */}
              <div className="glass-card p-6 rounded-3xl border border-slate-205/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 space-y-4 shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
                  <div className="space-y-0.5">
                    <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5 text-amber-500" /> Substitution Duties
                    </h3>
                    <p className="text-[10px] text-slate-400 font-medium">Substitute schedules or room adjustments today</p>
                  </div>
                  <button
                    onClick={() => setActiveTab('teacher-substitution')}
                    className="px-2.5 py-1 text-[11px] font-bold text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 rounded-lg transition-colors"
                  >
                    Manage
                  </button>
                </div>

                <div className="space-y-3 flex-grow pt-1">
                  {substitutionSchedule.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-slate-50/60 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 text-center flex flex-col items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-300">No Substitution Duties</p>
                      <p className="text-[10px] text-slate-400">You have no substitute periods assigned today.</p>
                    </div>
                  ) : (
                    substitutionSchedule.map((sub) => (
                      <div
                        key={sub.id}
                        className={`p-3 rounded-2xl border ${
                          sub.status.includes('Substituting') ? 'bg-indigo-50/30 dark:bg-indigo-950/10 border-indigo-150/60' :
                          sub.status.includes('Cancelled') ? 'bg-rose-50/30 dark:bg-rose-950/10 border-rose-150/60' :
                          'bg-amber-50/30 dark:bg-amber-950/10 border-amber-150/60'
                        } space-y-1.5`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-black text-xs text-slate-905 dark:text-white">{sub.period}</span>
                          <span className="font-mono text-[9px] font-bold text-slate-400">{sub.time}</span>
                        </div>
                        <div className="text-[10.5px] font-bold text-slate-650 dark:text-slate-350">
                          <p>{sub.classSection} &bull; {sub.subject}</p>
                          <p className="text-[10px] text-slate-400 font-medium">Room: <span className="font-mono font-bold text-slate-600 dark:text-slate-200">{sub.room}</span></p>
                        </div>
                        <p className={`text-[9.5px] font-black uppercase tracking-wider ${
                          sub.status.includes('Substituting') ? 'text-indigo-600 dark:text-indigo-400' :
                          sub.status.includes('Cancelled') ? 'text-rose-600 dark:text-rose-400' :
                          'text-amber-600 dark:text-amber-400'
                        }`}>
                          {sub.status}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* 2. Free Periods Card */}
              <div className="glass-card p-6 rounded-3xl border border-slate-205/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 space-y-4 shadow-sm flex flex-col justify-between">
                <div className="space-y-0.5 border-b border-slate-100 dark:border-slate-800/80 pb-3">
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Info className="w-5 h-5 text-sky-505" /> Available Free Periods
                  </h3>
                  <p className="text-[10px] text-slate-400 font-medium">Periods with no lectures and suggested tasks</p>
                </div>
                
                <div className="space-y-2.5 flex-grow pt-1 max-h-[300px] overflow-y-auto pr-1">
                  {freePeriods.length === 0 ? (
                    <p className="text-xs text-slate-450 dark:text-slate-500 italic font-bold">No free periods today (full workload).</p>
                  ) : (
                    freePeriods.map((slot, idx) => (
                      <div key={idx} className="p-3 bg-slate-50/50 dark:bg-slate-900/30 rounded-2xl border border-slate-100 dark:border-slate-805/50 flex justify-between items-center text-xs">
                        <div>
                          <p className="font-extrabold text-slate-900 dark:text-white">{slot.periodName}</p>
                          <p className="text-[9.5px] font-mono font-bold text-slate-400">{slot.timeSlot}</p>
                        </div>
                        <span className="px-2 py-0.5 rounded-lg bg-sky-100/80 text-sky-800 dark:bg-sky-950/65 dark:text-sky-350 text-[9.5px] font-extrabold text-center shadow-xs">
                          {slot.suggestion}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* 3. Quick Actions Card */}
              <div className="glass-card p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 space-y-4 shadow-sm flex flex-col justify-between">
                <div className="space-y-0.5 border-b border-slate-100 dark:border-slate-800/80 pb-3">
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Zap className="w-5 h-5 text-amber-500" /> Workspace Shortcuts
                  </h3>
                  <p className="text-[10px] text-slate-400 font-medium">Quick links to navigate directly to modules</p>
                </div>

                <div className="grid grid-cols-1 gap-2 flex-grow pt-1">
                  <button onClick={() => handleQuickActionClick('students')} className="p-3 rounded-2xl bg-slate-50 hover:bg-sky-50 dark:bg-slate-900 dark:hover:bg-sky-950/40 border border-slate-200 dark:border-slate-800 hover:border-sky-200 transition-all flex items-center justify-between group cursor-pointer">
                    <div className="flex items-center gap-2.5"><Users className="w-5 h-5 text-sky-600 group-hover:scale-110 transition-transform" /><span className="font-black text-slate-800 dark:text-slate-200 text-xs">View Student List</span></div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                  
                  <button onClick={() => handleQuickActionClick('attendance')} className="p-3 rounded-2xl bg-slate-50 hover:bg-emerald-50 dark:bg-slate-900 dark:hover:bg-emerald-950/40 border border-slate-200 dark:border-slate-800 hover:border-emerald-200 transition-all flex items-center justify-between group cursor-pointer">
                    <div className="flex items-center gap-2.5"><UserCheck className="w-5 h-5 text-emerald-600 group-hover:scale-110 transition-transform" /><span className="font-black text-slate-800 dark:text-slate-200 text-xs">Mark Attendance</span></div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                  
                  <button onClick={() => handleQuickActionClick('homework')} className="p-3 rounded-2xl bg-slate-50 hover:bg-amber-50 dark:bg-slate-900 dark:hover:bg-amber-950/40 border border-slate-200 dark:border-slate-800 hover:border-amber-200 transition-all flex items-center justify-between group cursor-pointer">
                    <div className="flex items-center gap-2.5"><BookMarked className="w-5 h-5 text-amber-600 group-hover:scale-110 transition-transform" /><span className="font-black text-slate-800 dark:text-slate-200 text-xs">Create Assignment</span></div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </div>
              </div>

            </div>
          </div>
        )}

        {viewMode === 'week' && (
          <div className="glass-card p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 space-y-4 shadow-sm print:p-0 print:border-0 print:rounded-none print:shadow-none print:space-y-0">
            <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-4">
              <div className="space-y-0.5">
                <h3 className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" /> Weekly Timetable
                </h3>
                <p className="text-xs text-slate-400 font-medium">Complete weekly period schedule across all assigned classes</p>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={handlePrint} 
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-xs flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Print Timetable
                </button>
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs print:border-0 print:rounded-none print:shadow-none print:overflow-visible">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 font-extrabold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 text-[11px]">
                    <th className="py-3.5 px-4 min-w-[140px] print:min-w-0">Period & Time</th>
                    {weeklyDays.map(d => (
                      <th key={d} className="py-3.5 px-3 text-center min-w-[110px] print:min-w-0">{d}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {weeklyTimeSlots.map((slot) => {
                    const matchingPeriodSetting = activePeriods.find(p => normalizeSlotTime(`${p.startTime} - ${p.endTime}`) === normalizeSlotTime(slot));
                    const isBreakSlot = matchingPeriodSetting?.periodType === 'Break' || matchingPeriodSetting?.periodType === 'Lunch';
                    const hasSlotInBreak = isBreakSlot && weeklyDays.some(day => findTeacherSlotsForDay(slot, day).length > 0);
                    if (isBreakSlot && !hasSlotInBreak) {
                      return (
                        <tr key={slot} className="print-break-row bg-amber-50/40 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 font-extrabold">
                          <td className="py-3 px-4 font-mono text-xs print:text-[9.5px] print:whitespace-nowrap">{slot}</td>
                          <td colSpan={weeklyDays.length} className="py-3 px-4 text-center tracking-widest text-xs font-black uppercase">
                            <span className="print:hidden">☕ </span>{matchingPeriodSetting?.periodName || 'Break'}
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={slot} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap text-xs print:text-[9.5px]">
                          {slot}
                        </td>
                        {weeklyDays.map(day => {
                          const matches = findTeacherSlotsForDay(slot, day);

                          return (
                            <td key={day} className="py-3 px-2 text-center align-middle">
                              {matches.length > 0 ? (
                                <div className="space-y-1">
                                  {matches.map((match, mIdx) => (
                                    <div key={match.id || mIdx} className="print-slot-box p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border space-y-0.5 text-left mx-auto w-28 shadow-xs border-slate-100 dark:border-slate-700/50">
                                      {(() => {
                                        const subName = match.subject || '';
                                        const globalSub = subjects.find(s => s.name.toLowerCase().trim() === subName.toLowerCase().trim());
                                        const codeStr = globalSub?.code ? ` (${globalSub.code.toUpperCase()})` : '';
                                        return (
                                          <p className="font-extrabold text-[11px] text-slate-900 dark:text-white truncate print:whitespace-normal print:overflow-visible print:text-[10px] print:leading-snug">
                                            {subName}{codeStr}
                                          </p>
                                        );
                                      })()}
                                      <p className="text-[9.5px] font-bold text-sky-600 dark:text-sky-400 truncate print:whitespace-normal print:overflow-visible print:text-[9px] print:text-slate-600 print:mt-0.5">
                                        Class {match.className.replace(/^Class\s*/i, '')}-{match.section}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-[10px] text-slate-400 italic font-bold print:font-normal print:text-[9px]">
                                  <span className="print:hidden">Free</span>
                                  <span className="hidden print:inline">—</span>
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Print-Only Signature Footer (matches Progress Card official document style) */}
        <div className="hidden print:flex items-end justify-between gap-8 pt-10 px-2 mt-6">
          <div className="flex-1 text-center">
            <div style={{ borderTop: '1px solid #475569' }} className="pt-1.5 text-[10px] font-bold text-slate-700 uppercase tracking-wider">
              Teacher's Signature
            </div>
          </div>
          <div className="flex-1 text-center">
            <div style={{ borderTop: '1px solid #475569' }} className="pt-1.5 text-[10px] font-bold text-slate-700 uppercase tracking-wider">
              Academic Coordinator
            </div>
          </div>
          <div className="flex-1 text-center">
            <div style={{ borderTop: '1px solid #475569' }} className="pt-1.5 text-[10px] font-bold text-slate-700 uppercase tracking-wider">
              Principal's Signature
            </div>
          </div>
        </div>

        {showLessonPlanModal && selectedLessonPlan && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-1.5"><BookOpen className="w-5 h-5 text-purple-600" /> Lesson Plan</h3>
                <button onClick={() => setShowLessonPlanModal(false)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400">✕</button>
              </div>
              <div className="space-y-3.5 text-xs text-slate-700 dark:text-slate-300">
                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/70 dark:border-slate-700/50 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-slate-500 dark:text-slate-400">Subject:</span>
                    <span className="font-black text-slate-900 dark:text-white">{selectedLessonPlan.subject}</span>
                  </div>
                  {selectedLessonPlan.code && (
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-slate-500 dark:text-slate-400">Subject Code:</span>
                      <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{selectedLessonPlan.code}</span>
                    </div>
                  )}
                  {selectedLessonPlan.department && (
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-slate-500 dark:text-slate-400">Department:</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">{selectedLessonPlan.department}</span>
                    </div>
                  )}
                </div>
                <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-2">
                  No lesson plan has been uploaded for this subject yet.
                </p>
              </div>
              <button onClick={() => setShowLessonPlanModal(false)} className="w-full py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl font-bold transition-colors">Close</button>
            </div>
          </div>
        )}

        {showClassInfoModal && selectedClassInfo && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                  Class Details &bull; {selectedClassInfo.className}
                </h3>
                <button
                  onClick={() => setShowClassInfoModal(false)}
                  className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3.5 text-xs text-slate-700 dark:text-slate-300">
                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-150 dark:border-slate-700/50 space-y-2.5">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-slate-500 dark:text-slate-400">Class & Section:</span>
                    <span className="font-black text-slate-900 dark:text-white text-xs">{selectedClassInfo.className}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-slate-500 dark:text-slate-400">Subject:</span>
                    <span className="font-black text-sky-600 dark:text-sky-400 text-xs">{selectedClassInfo.subject}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-slate-500 dark:text-slate-400">Assigned Room:</span>
                    <span className="font-mono font-black text-slate-800 dark:text-slate-200 text-xs">{selectedClassInfo.room}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-slate-500 dark:text-slate-400">Class Teacher:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{selectedClassInfo.classTeacher}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-slate-500 dark:text-slate-400">Enrolled Students:</span>
                    <span className="font-black text-emerald-600 dark:text-emerald-400">{selectedClassInfo.studentStrength} Students</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Header & Global Filters */}
      <div className="glass-card py-3 px-5 rounded-2xl border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs no-print">
        <div className="space-y-1">
          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Clock className="w-5 h-5 text-brand-600 dark:text-brand-400 shrink-0" /> {activeTab === 'period-settings' ? 'Period Settings' : activeTab === 'teacher-timetable' ? 'Teachers Timetable' : 'Class Timetable'}
          </h2>

        </div>

        {/* Global Timetable Filters */}
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto justify-end">
          {activeTab === 'period-settings' && (
            <button
              onClick={() => setIsAutoGeneratorOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-md flex items-center gap-1.5 cursor-pointer transition-all shrink-0"
            >
              <Clock className="w-4 h-4" />
              <span>Auto-Generate Timetable</span>
            </button>
          )}

          {/* Print Button */}
          {activeTab !== 'period-settings' && (
            <button
              onClick={handlePrint}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shadow-sm cursor-pointer"
              title="Print Timetable"
            >
              <Printer className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Module Navigation Tabs */}
      <div className="glass-card p-2 rounded-2xl flex items-center gap-1 overflow-x-auto no-scrollbar border border-slate-200/80 dark:border-slate-800">
        {[
          { id: 'period-settings', label: 'Period Settings', icon: SlidersHorizontal },
          { id: 'class-timetable', label: 'Class Timetable', icon: Calendar },
          { id: 'teacher-timetable', label: 'Teacher Timetable', icon: User },
          { id: 'teacher-substitution', label: 'Teacher Substitution & Leisure', icon: UserCheck },
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as TimetableTab)}
              className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
                isActive
                  ? 'bg-sky-600 text-white shadow-md shadow-sky-500/20'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: CLASS TIMETABLE (WEEKLY GRID) */}
      {activeTab === 'class-timetable' && (
        <div id="printable-content" className="space-y-4 timetable-printable">
          <SchoolPrintHeader
            title={`Class Timetable - ${selectedClass} (Section ${selectedSection})`}
            subtitle={`Academic Session: ${academicYear}`}
          />
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap items-center gap-3">
              {/* Class Selector */}
              <div className="relative">
                <select
                  value={selectedClass}
                  onChange={e => {
                    const nextClass = e.target.value;
                    setSelectedClass(nextClass);
                    setSelectedSection('');
                  }}
                  className="appearance-none pr-9 pl-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer shadow-sm"
                >
                  <option value="">Select Class</option>
                  {classOptions.map(className => (
                    <option key={className} value={className}>{className}</option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              {/* Section Selector */}
              <div className="relative">
                <select
                  value={selectedSection}
                  onChange={e => setSelectedSection(e.target.value)}
                  className="appearance-none pr-9 pl-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer shadow-sm"
                >
                  <option value="">Select Section</option>
                  {sectionOptions.map(section => (
                    <option key={section} value={section}>Section {section}</option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div className="flex items-center gap-3 no-print">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSaturday}
                  onChange={e => setIncludeSaturday(e.target.checked)}
                  className="rounded text-sky-600 focus:ring-sky-500"
                />
                Include Saturday
              </label>

              {!isTeacher && (
                <>
                  <button
                    onClick={handlePublishTimetable}
                    disabled={!selectedClass || !selectedSection}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:pointer-events-none text-white text-xs font-bold shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> Publish Timetable
                  </button>
                  <button
                    onClick={() => handleOpenAdd()}
                    disabled={!selectedClass || !selectedSection}
                    className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:pointer-events-none text-white text-xs font-bold shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Period Slot
                  </button>
                  <button
                    onClick={async () => {
                      if (!selectedClass || !selectedSection) return;
                      await clearClassTimetable(selectedClass, selectedSection);
                      addToast('info', 'Timetable Cleared', `Cleared schedule for ${selectedClass} - Section ${selectedSection}`);
                    }}
                    disabled={!selectedClass || !selectedSection || classTimetable.length === 0}
                    className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 disabled:opacity-50 disabled:pointer-events-none text-xs font-bold shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear Schedule
                  </button>
                </>
              )}
            </div>
          </div>

          {!selectedClass || !selectedSection ? (
            <div className="glass-card bg-white dark:bg-slate-900 p-16 rounded-3xl border border-slate-200 dark:border-slate-800 text-center shadow-xl">
              <div className="w-16 h-16 mx-auto mb-4 bg-sky-50 dark:bg-sky-950/40 rounded-full flex items-center justify-center border border-sky-100 dark:border-sky-900/60 shadow-sm animate-pulse">
                <SlidersHorizontal className="w-6 h-6 text-sky-650 dark:text-sky-400" />
              </div>
              <h3 className="text-base font-black text-slate-850 dark:text-white">Please Select Class and Section</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 max-w-md mx-auto leading-relaxed">
                Use the Class and Section dropdown filters located in the header above to load the weekly timetable view.
              </p>
            </div>
          ) : (
            <div className="glass-card bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl">
              <div className="overflow-x-auto p-4">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/70 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                    <th className="py-3.5 px-4 min-w-[160px] print:min-w-0 print:w-auto">Period & Time</th>
                    {days.map(d => (
                      <th key={d} className="py-3.5 px-4 text-center min-w-[160px] print:min-w-0 print:w-auto">{d}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="font-medium divide-y divide-slate-100 dark:divide-slate-800/80">
                  {timeSlots.length === 0 ? (
                    <tr>
                      <td colSpan={days.length + 1} className="py-16 text-center text-slate-400 dark:text-slate-500">
                        <p className="text-sm font-bold">No period slots allocated for {selectedClass} - Section {selectedSection}.</p>
                        <p className="text-xs mt-1">Click <span className="font-bold text-sky-600">+ Add Period Slot</span> to allocate subjects to periods.</p>
                      </td>
                    </tr>
                  ) : (
                    timeSlots.map((slot, pIdx) => {
                      const matchingPeriodSetting = activeBranchPeriods.find(p => `${p.startTime} - ${p.endTime}` === slot);
                      const isBreakSlot = matchingPeriodSetting?.periodType === 'Break' || matchingPeriodSetting?.periodType === 'Lunch';

                      if (isBreakSlot) {
                        return (
                          <tr key={slot} className="bg-amber-50/50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 font-bold">
                            <td className="py-3 px-4 font-mono">{slot}</td>
                            <td colSpan={days.length} className="py-3 px-4 text-center uppercase tracking-widest text-[11px]">
                              ☕ {matchingPeriodSetting?.periodName || 'Break Interval'} ({matchingPeriodSetting?.periodType})
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr key={slot} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 text-slate-900 dark:text-slate-100">
                          <td className="py-3.5 px-4 font-mono font-bold whitespace-nowrap bg-slate-50/50 dark:bg-slate-800/20">
                            <span className="text-brand-600 dark:text-brand-400 block text-[10px]">
                              {matchingPeriodSetting?.periodName || `Period ${pIdx + 1}`}
                            </span>
                            {slot}
                          </td>
                          {days.map(day => {
                            const [pStartRaw, pEndRaw] = (slot || '').split('-');
                            const pStartMin = parseSortable(matchingPeriodSetting?.startTime || pStartRaw);
                            const pEndMin = parseSortable(matchingPeriodSetting?.endTime || pEndRaw);

                            const matchingSlots = (classTimetable || []).filter(t => {
                              if (!t || (t.day || '').toLowerCase() !== day.toLowerCase()) return false;
                              
                              // 1. Direct normalized string match
                              if (t.timeSlot && slot) {
                                const normT = t.timeSlot.replace(/\s+/g, '').toLowerCase();
                                const normS = slot.replace(/\s+/g, '').toLowerCase();
                                if (normT === normS) return true;
                              }

                              const tTimes = (t.timeSlot || '').split('-');
                              const tStartMin = parseSortable(t.startTime || tTimes[0]);
                              const tEndMin = parseSortable(t.endTime || tTimes[1]);

                              // 2. Start minute match (with 10 min tolerance)
                              if (tStartMin !== 9999 && pStartMin !== 9999 && Math.abs(tStartMin - pStartMin) <= 10) {
                                return true;
                              }

                              // 3. Period sequence match ONLY if start time is not drastically different (within 15 mins)
                              if (t.periodNumber) {
                                const isSeqMatch = (matchingPeriodSetting?.sequence && t.periodNumber === matchingPeriodSetting.sequence) || (t.periodNumber === (pIdx + 1));
                                if (isSeqMatch) {
                                  if (tStartMin === 9999 || pStartMin === 9999 || Math.abs(tStartMin - pStartMin) <= 15) {
                                    return true;
                                  }
                                }
                              }

                              // 4. Significant Time overlap match (at least 20 mins overlap)
                              if (tStartMin !== 9999 && tEndMin !== 9999 && pStartMin !== 9999 && pEndMin !== 9999) {
                                const overlapStart = Math.max(tStartMin, pStartMin);
                                const overlapEnd = Math.min(tEndMin, pEndMin);
                                if (overlapEnd - overlapStart >= 20) {
                                  return true;
                                }
                              }

                              return false;
                            });

                            const match = matchingSlots.length > 0 ? matchingSlots[matchingSlots.length - 1] : undefined;
                            return (
                              <td key={day} className="py-3 px-2 text-center align-middle">
                                {match ? (
                                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 space-y-1 relative group text-left mx-auto w-40 hover:shadow-lg hover:border-sky-400 transition-all">
                                    {(() => {
                                      const globalSub = subjects.find(s => s.name.toLowerCase().trim() === match.subject.toLowerCase().trim());
                                      const codeStr = globalSub?.code ? ` (${globalSub.code.toLowerCase()})` : '';
                                      return (
                                        <p className="font-extrabold text-slate-900 dark:text-white truncate">
                                          {match.subject}{codeStr}
                                        </p>
                                      );
                                    })()}
                                     {(() => {
                                       const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');
                                       const mappedTa = (teacherAssignments || []).find((ta: any) =>
                                         norm(ta.className) === norm(match.className || selectedClass) &&
                                         norm(ta.section) === norm(match.section || selectedSection) &&
                                         norm(ta.subject) === norm(match.subject)
                                       );
                                       const clsObj = (academicClasses || []).find((c: any) => norm(c.name) === norm(match.className || selectedClass));
                                       const secTeachers = (clsObj as any)?.sectionTeachers || {};
                                       const secKey = match.section || selectedSection || 'A';
                                       const cleanSecKey = secKey.replace(/^Section\s*/i, '').trim();
                                       const classTeacherName = secTeachers[secKey] || secTeachers[cleanSecKey] || secTeachers[`Section ${cleanSecKey}`];

                                       const displayTeacher = mappedTa?.teacherName || classTeacherName || match.teacherName || 'Assigned Teacher';

                                       return (
                                         <p className="text-[11px] font-bold text-brand-600 dark:text-brand-400 truncate">
                                           {displayTeacher}
                                         </p>
                                       );
                                     })()}
                                    <div className="flex items-center justify-between pt-1">
                                      {(() => {
                                        const displayRoom = getDisplayRoom(match.roomNo, match.className, match.section);
                                        const isUnassigned = displayRoom === 'No Classroom Assigned';
                                        return (
                                          <span
                                            title={isUnassigned ? 'No Classroom Assigned to this period or section' : `Room: ${displayRoom}`}
                                            className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold border truncate max-w-[110px] ${
                                              isUnassigned
                                                ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border-amber-200/70 dark:border-amber-900/50'
                                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                            }`}
                                          >
                                            {displayRoom}
                                          </span>
                                        );
                                      })()}
                                      {!isTeacher && (
                                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity no-print">
                                          <button onClick={() => handleOpenEdit(match)} className="p-1 text-sky-600 hover:text-sky-700"><Edit className="w-3.5 h-3.5" /></button>
                                          <button onClick={() => setDeletingSlot(match)} className="p-1 text-rose-500 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  !isTeacher && (
                                    <button
                                      onClick={() => handleOpenAdd(day, slot)}
                                      className="px-3 py-1.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-400 hover:text-sky-600 hover:border-sky-500 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-[11px] font-bold transition-all no-print"
                                    >
                                      + Assign Period
                                    </button>
                                  )
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}
        </div>
      )}

      {/* TAB 2: PERIOD SETTINGS */}
      {activeTab === 'period-settings' && (() => {
        // Class-specific periods
        const classSpecificPeriods = (periodSettings || []).filter(p => 
          p.className === selectedClass && 
          p.section === selectedSection && 
          p.status === 'Active'
        ).sort((a, b) => a.sequence - b.sequence);

        const hasCustomPeriods = classSpecificPeriods.length > 0;
        const activePeriodsToDisplay = classSpecificPeriods;

        // All classes & sections
        const allClassesAndSections: { className: string; section: string }[] = [];
        (academicClasses || []).forEach(c => {
          (c.sections || ['A']).forEach(sec => {
            allClassesAndSections.push({ className: c.name, section: sec });
          });
        });

        // Configured / remaining
        const configuredClassSections = (allClassesAndSections || []).filter(cs =>
          (periodSettings || []).some(p => p.className === cs.className && p.section === cs.section && p.status === 'Active')
        );
        const remainingClassSections = (allClassesAndSections || []).filter(cs =>
          !(periodSettings || []).some(p => p.className === cs.className && p.section === cs.section && p.status === 'Active')
        );

        return (
          <div className="space-y-6 text-left">
            {/* Split layout: Left (Master Template Config), Right (Status Tracker & Quick Actions) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* Column 1 & 2: Master Template Setup */}
              <div className="lg:col-span-2 glass-card p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3 dark:border-slate-800">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <Layers className="w-5 h-5 text-sky-600" />
                      <span>Master Period Schedule Template</span>
                    </h3>
                  </div>
                  <button
                    onClick={() => {
                      setIsEditingMaster(true);
                      const lastPeriod = masterPeriods[masterPeriods.length - 1];
                      const nextStart = lastPeriod?.endTime || '08:00 AM';
                      setPeriodFormData({
                        periodName: `Period ${masterPeriods.length + 1}`,
                        startTime: nextStart,
                        endTime: nextStart,
                        sequence: masterPeriods.length + 1,
                        periodType: 'Teaching',
                        status: 'Active'
                      });
                      setIsPeriodModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-md flex items-center gap-1.5 cursor-pointer transition-all shrink-0 self-start sm:self-center"
                  >
                    <Plus className="w-4 h-4" /> Add Template Period
                  </button>
                </div>

                {masterPeriods.length === 0 ? (
                  <div className="text-center py-10 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
                    <Clock className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="text-xs font-bold text-slate-500">No master periods defined yet.</p>
                    <p className="text-[11px] text-slate-400 mt-1">Click the button above to add the first period to your schedule.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {masterPeriods.map(p => (
                      <div
                        key={p.id}
                        className={`p-3.5 rounded-2xl border transition-all flex justify-between items-center ${
                          p.periodType === 'Break' || p.periodType === 'Lunch'
                            ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900'
                            : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-xs text-slate-900 dark:text-white">{p.periodName}</span>
                            <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold ${
                              p.periodType === 'Teaching' ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200' : 'bg-amber-200 text-amber-800 dark:bg-amber-900 dark:text-amber-200'
                            }`}>
                              {p.periodType}
                            </span>
                          </div>
                          <p className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 mt-1">
                            {p.startTime} - {p.endTime}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button 
                            onClick={() => {
                              setIsEditingMaster(true);
                              setPeriodFormData(p);
                              if (!['Teaching', 'Break', 'Lunch'].includes(p.periodType)) {
                                setCustomPeriodType(p.periodType);
                                setPeriodFormData({ ...p, periodType: 'Other' });
                              }
                              setIsPeriodModalOpen(true);
                            }} 
                            className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-500 hover:text-sky-600 transition-colors cursor-pointer"
                            title="Edit Period Template"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button 
                            onClick={() => setDeletingPeriodSetting(p)} 
                            className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                            title="Delete Period Template"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Column 3: Bulk Actions & Coverage Tracker */}
              <div className="glass-card p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5 flex flex-col justify-between">
                <div className="space-y-4">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 border-b pb-2.5 dark:border-slate-800">
                    <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
                    Schedule Allocation
                  </h3>
                  
                  {/* Allocation Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                      <span>Periods Assigned</span>
                      <span>{configuredClassSections.length} / {allClassesAndSections.length} Class Sections</span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-emerald-500 rounded-full transition-all"
                        style={{ width: `${(configuredClassSections.length / (allClassesAndSections.length || 1)) * 100}%` }}
                      />
                    </div>
                  </div>

                  {/* Assigned classes list */}
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-slate-500">Assigned Timetable for Classes ({configuredClassSections.length}):</span>
                    {configuredClassSections.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">No classes configured yet.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-1.5 border border-slate-100 dark:border-slate-800 rounded-xl bg-slate-50/50 dark:bg-slate-950/20 scrollbar-thin">
                        {configuredClassSections.map(cs => (
                          <span key={`${cs.className}-${cs.section}`} className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/50">
                            {cs.className} ({cs.section})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Remaining classes list */}
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-slate-500">Remaining Timetable for Classes ({remainingClassSections.length}):</span>
                    {remainingClassSections.length === 0 ? (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">🎉 All classes & sections are fully configured!</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-1.5 border border-slate-100 dark:border-slate-800 rounded-xl bg-slate-50/50 dark:bg-slate-950/20 scrollbar-thin">
                        {remainingClassSections.map(cs => (
                          <span key={`${cs.className}-${cs.section}`} className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900/50">
                            {cs.className} ({cs.section})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => {
                    setIsBulkAssignModalOpen(true);
                  }}
                  className="w-full px-4 py-2.5 mt-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-md hover:shadow-lg transition-all cursor-pointer text-center flex items-center justify-center gap-1.5"
                >
                  <Layers className="w-4 h-4" /> Bulk Assign
                </button>
              </div>
            </div>

            {/* Section 2: Active Class periods override grid */}
            <div className="glass-card p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-3 dark:border-slate-800">
                {/* Left Side: Title & Badge */}
                <div className="space-y-1.5">
                  <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <School className="w-5 h-5 text-sky-600" />
                    <span>Class Period Schedule</span>
                  </h3>
                  <div className="flex items-center gap-2">
                    {hasCustomPeriods ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 dark:bg-emerald-950/45 dark:text-emerald-400 border border-emerald-200">
                        🟢 Custom Class Schedule (Overrides Master)
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-50 text-rose-700 dark:bg-rose-950/45 dark:text-rose-400 border border-rose-200">
                        🔴 Timetable Not Configured (Unassigned)
                      </span>
                    )}
                  </div>
                </div>

                {/* Right Side: Filters with Labels & Buttons */}
                <div className="flex flex-wrap items-center gap-4">
                  {/* Class Filter */}
                  <div className="flex items-center gap-1.5 no-print">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Class:</span>
                    <div className="relative">
                      <select
                        value={selectedClass}
                        onChange={e => {
                          const nextClass = e.target.value;
                          setSelectedClass(nextClass);
                          setSelectedSection('');
                        }}
                        className="appearance-none pr-9 pl-3.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-750 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer shadow-sm"
                      >
                        <option value="">Select Class</option>
                        {classOptions.map(className => (
                          <option key={className} value={className}>{className}</option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  {/* Section Filter */}
                  <div className="flex items-center gap-1.5 no-print">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Section:</span>
                    <div className="relative">
                      <select
                        value={selectedSection}
                        onChange={e => setSelectedSection(e.target.value)}
                        className="appearance-none pr-9 pl-3.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-750 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer shadow-sm"
                      >
                        <option value="">Select Section</option>
                        {sectionOptions.map(section => (
                          <option key={section} value={section}>Section {section}</option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  {/* Buttons */}
                  <div className="flex items-center gap-2">
                    {hasCustomPeriods && (
                      <button
                        onClick={() => {
                          resetClassPeriods(selectedClass, selectedSection);
                          addToast('success', 'Reset Completed', `Reverted ${selectedClass} - Section ${selectedSection} to Master Template.`);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:bg-slate-800 dark:hover:bg-rose-950/40 text-xs font-bold transition-all cursor-pointer border border-slate-200 dark:border-slate-700"
                      >
                        Reset
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setIsEditingMaster(false);
                        const len = activePeriodsToDisplay?.length || 0;
                        const lastPeriod = activePeriodsToDisplay && activePeriodsToDisplay.length > 0 ? activePeriodsToDisplay[activePeriodsToDisplay.length - 1] : null;
                        const nextStart = lastPeriod?.endTime || '08:00 AM';
                        setPeriodFormData({
                          periodName: `Period ${len + 1}`,
                          startTime: nextStart,
                          endTime: nextStart,
                          sequence: len + 1,
                          periodType: 'Teaching',
                          status: 'Active'
                        });
                        setIsPeriodModalOpen(true);
                      }}
                      disabled={!selectedClass || !selectedSection}
                      className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:pointer-events-none text-white text-xs font-bold shadow-md flex items-center gap-1.5 cursor-pointer transition-all"
                    >
                      <Plus className="w-4 h-4" /> Add Class Period
                    </button>
                  </div>
                </div>
              </div>

              {!selectedClass || !selectedSection ? (
                <div className="text-center py-16 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900">
                  <div className="w-12 h-12 mx-auto mb-3 bg-sky-50 dark:bg-sky-950/40 rounded-full flex items-center justify-center border border-sky-100 dark:border-sky-900/60 shadow-sm animate-pulse">
                    <SlidersHorizontal className="w-5 h-5 text-sky-650 dark:text-sky-400" />
                  </div>
                  <p className="text-sm font-black text-slate-850 dark:text-white">Please Select Class and Section</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 max-w-md mx-auto leading-relaxed">
                    Use the Class and Section dropdown filters located in the header above to load the schedule details.
                  </p>
                </div>
              ) : !hasCustomPeriods ? (
                <div className="text-center py-12 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl bg-slate-50/20 dark:bg-slate-905/10">
                  <SlidersHorizontal className="w-9 h-9 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-350">No period schedule configured for {selectedClass} - Section {selectedSection}</p>
                  <p className="text-[11px] text-slate-450 dark:text-slate-500 mt-1 max-w-sm mx-auto">
                    Configure periods specifically for this class-section or assign the Master Template layout below.
                  </p>
                  <div className="flex gap-2.5 justify-center mt-4">
                    <button
                      onClick={() => {
                        bulkAssignPeriods([`${selectedClass}-${selectedSection}`]);
                        addToast('success', 'Template Applied', `Successfully copied Master Template to ${selectedClass}-${selectedSection}.`);
                      }}
                      className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer"
                    >
                      Apply Master Template
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {activePeriodsToDisplay.map(p => (
                  <div
                    key={p.id}
                    className={`p-4 rounded-2xl border transition-all ${
                      p.periodType === 'Break' || p.periodType === 'Lunch'
                        ? 'bg-amber-50/50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900'
                        : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-extrabold text-sm text-slate-900 dark:text-white">{p.periodName}</span>
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          p.periodType === 'Teaching' ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200' : 'bg-amber-200 text-amber-800 dark:bg-amber-900 dark:text-amber-200'
                        }`}>
                          {p.periodType}
                        </span>
                        <button 
                          onClick={() => {
                            setIsEditingMaster(false);
                            setPeriodFormData(p);
                            if (!['Teaching', 'Break', 'Lunch'].includes(p.periodType)) {
                              setCustomPeriodType(p.periodType);
                              setPeriodFormData({ ...p, periodType: 'Other' });
                            }
                            setIsPeriodModalOpen(true);
                          }} 
                          className="p-1 hover:bg-slate-200 dark:hover:bg-slate-750 rounded text-slate-500 hover:text-sky-600 cursor-pointer"
                          title="Edit Class Period"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button 
                          onClick={() => handleDeletePeriod(p)} 
                          className="p-1 hover:bg-slate-200 dark:hover:bg-slate-750 rounded text-slate-500 hover:text-rose-600 cursor-pointer"
                          title="Delete Class Period"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300">
                      {p.startTime} - {p.endTime}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-2">Sequence: #{p.sequence}</p>
                  </div>
                ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB 3: TEACHER TIMETABLE */}
      {activeTab === 'teacher-timetable' && (
        <div id="printable-content" className="space-y-6 timetable-printable">
          <SchoolPrintHeader
            title={`Teacher Timetable - ${selectedTeacherName}`}
            subtitle={`Academic Session: ${academicYear}`}
          />
          <div className="glass-card p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative z-30">
            <div className="flex items-center gap-3 no-print">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Select Teacher:</label>
              
              <div className="relative z-40">
                <button
                  type="button"
                  onClick={() => setIsTeacherDropdownOpen(!isTeacherDropdownOpen)}
                  className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none flex items-center justify-between gap-2 shadow-xs cursor-pointer text-left min-w-[240px]"
                >
                  <span>
                    {selectedTeacherName 
                      ? (() => {
                          const match = teachingStaff.find(st => `${st.firstName} ${st.lastName}` === selectedTeacherName);
                          if (match) {
                            const empId = match.empId || match.id;
                            const dept = match.department || 'Faculty';
                            return `${selectedTeacherName} (${empId}) - ${dept}`;
                          }
                          return selectedTeacherName;
                        })()
                      : "Select Teacher"}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                </button>

                {isTeacherDropdownOpen && (
                  <>
                    <div 
                      className="fixed inset-0 z-40 cursor-default" 
                      onClick={() => setIsTeacherDropdownOpen(false)} 
                    />
                    <div className="absolute left-0 top-full z-50 mt-1.5 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-2.5 space-y-2 max-h-72 overflow-y-auto min-w-[320px] animate-in fade-in zoom-in-95 duration-150">
                      <div className="relative">
                        <input
                          type="text"
                          placeholder="Search teacher or employee ID..."
                          value={teacherSearchQuery}
                          onChange={e => setTeacherSearchQuery(e.target.value)}
                          className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none placeholder:text-slate-400 focus:border-sky-500"
                          onClick={e => e.stopPropagation()}
                        />
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                      
                      <div className="space-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTeacherName('');
                            setIsTeacherDropdownOpen(false);
                            setTeacherSearchQuery('');
                          }}
                          className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-between ${
                            !selectedTeacherName
                              ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-900/40'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <span>-- Select Teacher --</span>
                        </button>

                        {(teachingStaff || []).filter(st => {
                          const name = `${st.firstName} ${st.lastName}`;
                          const empId = st.empId || st.id;
                          const dept = st.department || 'Faculty';
                          const query = teacherSearchQuery.toLowerCase();
                          return name.toLowerCase().includes(query) ||
                            empId.toLowerCase().includes(query) ||
                            dept.toLowerCase().includes(query);
                        }).length === 0 ? (
                          <p className="text-[10px] text-slate-400 text-center py-2">No matching teachers found</p>
                        ) : (
                          (teachingStaff || [])
                            .filter(st => {
                              const name = `${st.firstName} ${st.lastName}`;
                              const empId = st.empId || st.id;
                              const dept = st.department || 'Faculty';
                              const query = teacherSearchQuery.toLowerCase();
                              return name.toLowerCase().includes(query) ||
                                empId.toLowerCase().includes(query) ||
                                dept.toLowerCase().includes(query);
                            })
                            .map(st => {
                              const name = `${st.firstName} ${st.lastName}`;
                              const empId = st.empId || st.id;
                              const dept = st.department || 'Faculty';
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedTeacherName(name);
                                    setIsTeacherDropdownOpen(false);
                                    setTeacherSearchQuery('');
                                  }}
                                  className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-between ${
                                    selectedTeacherName === name
                                      ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-900/40'
                                      : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  <span>{name} ({empId}) - {dept}</span>
                                </button>
                              );
                            })
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
            <span className="text-xs font-bold text-sky-600 dark:text-sky-400">Auto Generated from Published Timetables</span>
          </div>

          {!selectedTeacherName ? (
            <div className="text-center py-16 border border-dashed border-slate-200 dark:border-slate-800 rounded-3xl bg-white dark:bg-slate-900 text-left relative z-10">
              <div className="w-12 h-12 mx-auto mb-3 bg-sky-50 dark:bg-sky-950/40 rounded-full flex items-center justify-center border border-sky-100 dark:border-sky-900/60 shadow-sm animate-pulse">
                <User className="w-5 h-5 text-sky-650 dark:text-sky-400" />
              </div>
              <p className="text-sm font-black text-slate-850 dark:text-white text-center">Please Select a Teacher</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 max-w-md mx-auto leading-relaxed text-center">
                Use the dropdown filter located in the header above to load the teacher's weekly schedule.
              </p>
            </div>
          ) : (
            <div className="glass-card p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 text-left relative z-10">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <User className="w-5 h-5 text-sky-600" />
                    <span>Daily Schedule Timeline: {selectedTeacherName}</span>
                  </h3>
                </div>

                <button
                  onClick={() => {
                    const targetStaff = (teachingStaff || []).find(s => `${s.firstName} ${s.lastName}` === selectedTeacherName);
                    const firstPeriod = activeBranchPeriods[0];
                    const defaultSlot = firstPeriod ? `${firstPeriod.startTime} - ${firstPeriod.endTime}` : '';
                    setFormData({
                      day: 'Monday',
                      timeSlot: defaultSlot,
                      className: targetStaff?.assignedClasses?.[0] || academicClasses[0]?.name || '',
                      section: 'A',
                      subject: targetStaff?.assignedSubjects?.[0] || subjects[0]?.name || '',
                      teacherName: selectedTeacherName,
                      roomNo: ''
                    });
                    setIsFormOpen(true);
                  }}
                  className="px-4 py-2 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-xs shadow-md transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" /> Assign Class / Subject Period
                </button>
              </div>

              {(() => {
                const isTeacherMatch = (t: TimetableSlot, targetName: string) => {
                  if (!t || !targetName) return false;

                  const targetNameLower = targetName.trim().toLowerCase();
                  const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');
                  const mappedTa = (teacherAssignments || []).find((ta: any) =>
                    norm(ta.className) === norm(t.className) &&
                    norm(ta.section) === norm(t.section) &&
                    norm(ta.subject) === norm(t.subject)
                  );
                  const slotTeacherLower = (mappedTa?.teacherName || t.teacherName || '').trim().toLowerCase();

                  if (slotTeacherLower && targetNameLower) {
                    if (slotTeacherLower === targetNameLower) return true;
                    if (slotTeacherLower.includes(targetNameLower) || targetNameLower.includes(slotTeacherLower)) return true;
                  }

                  const staffObj = (teachingStaff || []).find(st => {
                    const stFullName = `${st.firstName || ''} ${st.lastName || ''}`.trim().toLowerCase();
                    const stName = (st.name || '').trim().toLowerCase();
                    return (
                      (stFullName && (stFullName === targetNameLower || targetNameLower.includes(stFullName) || stFullName.includes(targetNameLower))) ||
                      (stName && (stName === targetNameLower || targetNameLower.includes(stName) || stName.includes(targetNameLower)))
                    );
                  });

                  if (staffObj) {
                    const staffIdStr = String(staffObj.id || '').trim();
                    const staffEmpIdStr = String(staffObj.empId || '').trim();
                    const slotTeacherIdStr = String(t.teacherId || '').trim();

                    if (slotTeacherIdStr && (slotTeacherIdStr === staffIdStr || slotTeacherIdStr === staffEmpIdStr)) {
                      return true;
                    }
                  }

                  return false;
                };

                const teacherAllSlots = (timetable || []).filter(t => isTeacherMatch(t, selectedTeacherName));
                const clashingSlotIds = new Set(
                  (teacherAllSlots || [])
                    .filter(s1 => (teacherAllSlots || []).some(s2 => s2.id !== s1.id && s2.day === s1.day && s2.timeSlot === s1.timeSlot))
                    .map(s => s.id)
                );

                // Dynamically populate timeline from active branch periods
                const baseTimeline = (activeBranchPeriods && activeBranchPeriods.length > 0)
                  ? activeBranchPeriods.map(p => ({
                      name: p.periodName,
                      slot: `${p.startTime} - ${p.endTime}`,
                      type: p.periodType || (p.isBreak ? 'Break' : 'Teaching')
                    }))
                  : [];
                const seenTimelineKeys = new Set(baseTimeline.map(p => normalizeSlotTime(p.slot)));
                (teacherAllSlots || []).forEach(s => {
                  const slotStr = (s.timeSlot || (s.startTime && s.endTime ? `${s.startTime} - ${s.endTime}` : '')).trim();
                  const key = normalizeSlotTime(slotStr);
                  if (key && !seenTimelineKeys.has(key)) {
                    seenTimelineKeys.add(key);
                    baseTimeline.push({
                      name: s.periodNumber ? `Period ${s.periodNumber}` : 'Period',
                      slot: slotStr,
                      type: 'Teaching'
                    });
                  }
                });
                const masterSchoolTimeline = baseTimeline.sort(
                  (a, b) => parseSortable((a.slot || '').split('-')[0]) - parseSortable((b.slot || '').split('-')[0])
                );

                if (teacherAllSlots.length === 0) {
                  return (
                    <div className="text-center py-16 border border-dashed border-slate-200 dark:border-slate-800 rounded-3xl bg-slate-50/50 dark:bg-slate-900/30">
                      <div className="w-12 h-12 mx-auto mb-3 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center border border-slate-200/60 dark:border-slate-700/60 shadow-xs">
                        <Calendar className="w-5 h-5 text-slate-400" />
                      </div>
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-300 text-center">No Timetable Slots Assigned</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed text-center">
                        {selectedTeacherName} has not been assigned to teach any classes or subject periods yet. Click "Assign Class / Subject Period" to create the first assignment.
                      </p>
                    </div>
                  );
                }

                return (
                  <>
                    {clashingSlotIds.size > 0 && (
                      <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-start gap-2.5 animate-in fade-in">
                        <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                        <div className="text-xs">
                          <p className="font-extrabold text-rose-800 dark:text-rose-200">
                            Schedule Clash Detected ({clashingSlotIds.size} Conflicting Slots)
                          </p>
                          <p className="mt-0.5 leading-relaxed text-rose-600 dark:text-rose-300">
                            {selectedTeacherName} is assigned to teach multiple classes simultaneously during the same time slot (highlighted in red below). Re-run <strong>Auto-Generate Timetable</strong> to automatically resolve this clash conflict-free.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* TEACHER TIMETABLE 2D WEEKLY MATRIX GRID TABLE ("PERIODIC TABLE" FORMAT) */}
                    <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-3xl bg-white dark:bg-slate-900 shadow-xl print:shadow-none print:border-none">
                      <table className="w-full text-left border-collapse text-xs print:text-[10px]">
                        <thead>
                          <tr className="bg-slate-100/70 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                            <th className="py-3.5 px-4 min-w-[150px] print:min-w-0 print:py-2 print:px-2">Period & Time</th>
                            {baseDays.map(d => (
                              <th key={d} className="py-3.5 px-4 text-center min-w-[140px] print:min-w-0 print:py-2 print:px-2">{d}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="font-medium divide-y divide-slate-100 dark:divide-slate-800/80">
                          {masterSchoolTimeline.map((timelinePeriod) => {
                            const isBreak = timelinePeriod.type === 'Break' || timelinePeriod.type === 'Lunch';
                            
                            if (isBreak) {
                              return (
                                <tr key={timelinePeriod.slot} className="bg-amber-50/50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 font-bold print:bg-slate-100">
                                  <td className="py-2.5 px-4 font-mono print:py-1.5 print:px-2">
                                    <span className="text-[10px] block font-extrabold uppercase text-amber-700 dark:text-amber-400 print:text-slate-900">{timelinePeriod.name}</span>
                                    {timelinePeriod.slot}
                                  </td>
                                  <td colSpan={baseDays.length} className="py-2.5 px-4 text-center uppercase tracking-widest text-[11px] print:py-1.5 print:px-2">
                                    ☕ {timelinePeriod.name} ({timelinePeriod.type})
                                  </td>
                                </tr>
                              );
                            }

                            return (
                              <tr key={timelinePeriod.slot} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 text-slate-900 dark:text-slate-100">
                                <td className="py-3 px-4 font-mono font-bold whitespace-nowrap bg-slate-50/50 dark:bg-slate-800/20 print:py-1.5 print:px-2 print:bg-slate-50">
                                  <span className="text-sky-600 dark:text-sky-400 block text-[10px] uppercase tracking-wider print:text-slate-900">
                                    {timelinePeriod.name}
                                  </span>
                                  {timelinePeriod.slot}
                                </td>
                                {baseDays.map(day => {
                                  const teacherSlots = (timetable || []).filter(t => isTeacherMatch(t, selectedTeacherName) && (t.day || '').toLowerCase() === day.toLowerCase());
                                  const matchSlots = (teacherSlots || []).filter(s => {
                                    if ((s.timeSlot || '').trim().toLowerCase() === (timelinePeriod.slot || '').trim().toLowerCase()) return true;
                                    const sStart = (s.startTime || s.timeSlot.split('-')[0] || '').trim();
                                    const tStart = (timelinePeriod.slot.split('-')[0] || '').trim();
                                    return sStart && tStart && sStart === tStart;
                                  });

                                  if (matchSlots.length === 0) {
                                    return (
                                      <td key={day} className="py-2.5 px-2 text-center align-middle print:py-1.5 print:px-1">
                                        <span className="text-[11px] print:text-[9.5px] font-medium text-slate-400 dark:text-slate-500 italic">Free / Prep</span>
                                      </td>
                                    );
                                  }

                                  const isClashing = matchSlots.length > 1 || matchSlots.some(s => clashingSlotIds.has(s.id));

                                  return (
                                    <td key={day} className="py-2 px-2 align-middle print:py-1 print:px-1">
                                      {matchSlots.map(matchSlot => {
                                        const classSec = `${matchSlot.className}-${matchSlot.section}`;
                                        const subject = matchSlot.subject;
                                        const room = getDisplayRoom(matchSlot.roomNo, matchSlot.className, matchSlot.section);

                                        return (
                                          <div
                                            key={matchSlot.id}
                                            className={`p-2.5 print:p-1.5 rounded-2xl print:rounded-lg border space-y-1 print:space-y-0.5 relative group text-left mx-auto max-w-[150px] shadow-xs ${
                                              isClashing
                                                ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80 hover:border-sky-400 transition-all'
                                            }`}
                                          >
                                            <div className="flex items-center justify-between">
                                              <span className="font-black text-xs print:text-[10px] text-sky-700 dark:text-sky-400 print:text-slate-900 truncate">{classSec}</span>
                                            </div>
                                            <p className="font-extrabold text-xs print:text-[10px] text-slate-900 dark:text-white truncate">{subject}</p>
                                            {room && (
                                              <p className={`text-[9.5px] print:text-[8.5px] font-bold truncate ${room === 'No Classroom Assigned' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500'}`}>
                                                🏫 {room}
                                              </p>
                                            )}

                                            <div className="no-print absolute right-1 top-1 opacity-0 group-hover:opacity-100 transition-opacity flex items-center bg-white/90 dark:bg-slate-900/90 rounded-lg p-0.5 shadow-sm border border-slate-200 dark:border-slate-700">
                                              <button
                                                onClick={() => {
                                                  setEditingSlot(matchSlot);
                                                  setFormData(matchSlot);
                                                  setIsFormOpen(true);
                                                }}
                                                className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-sky-600 rounded transition-colors"
                                              >
                                                <Edit className="w-3 h-3" />
                                              </button>
                                              <button
                                                onClick={() => setDeletingSlot(matchSlot)}
                                                className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-rose-600 rounded transition-colors"
                                              >
                                                <Trash2 className="w-3 h-3" />
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: TEACHER SUBSTITUTION & LEISURE REPLACEMENT */}
      {activeTab === 'teacher-substitution' && (
        <TeacherSubstitutionWorkspace onNavigate={onNavigate} />
      )}


      {/* Add Period Setting Modal */}
      {isPeriodModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Add New Period</h3>
              <button onClick={() => setIsPeriodModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddPeriodSettingSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold mb-1">Period Name <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Period 7 or Afternoon Break"
                  value={periodFormData.periodName}
                  onChange={e => setPeriodFormData({ ...periodFormData, periodName: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Start Time <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    type="text"
                    required
                    placeholder="02:00 PM"
                    value={periodFormData.startTime}
                    onChange={e => setPeriodFormData({ ...periodFormData, startTime: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">End Time <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    type="text"
                    required
                    placeholder="02:45 PM"
                    value={periodFormData.endTime}
                    onChange={e => setPeriodFormData({ ...periodFormData, endTime: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">Period Type <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <select
                  value={periodFormData.periodType}
                  onChange={e => setPeriodFormData({ ...periodFormData, periodType: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                >
                  <option value="Teaching">Teaching Period</option>
                  <option value="Break">Break</option>
                  <option value="Lunch">Lunch Break</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              {periodFormData.periodType === 'Other' && (
                <div>
                  <label className="block font-bold mb-1">Custom Period Type <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Assembly, Extracurricular"
                    value={customPeriodType}
                    onChange={e => setCustomPeriodType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button type="button" onClick={() => setIsPeriodModalOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold shadow-md">Add Period</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Assign Period Schedule Modal */}
      {isBulkAssignModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 text-slate-900 dark:text-slate-100 text-left">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-emerald-600" />
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">Assign Master Schedule to Classes</h3>
                  <p className="text-[11px] text-slate-500 font-bold">Clone the master period template directly to the selected classes & sections.</p>
                </div>
              </div>
              <button 
                onClick={() => {
                  setIsBulkAssignModalOpen(false);
                  setBulkSelectedClasses([]);
                  setBulkSearchQuery('');
                }} 
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
                       {/* Selection Options & Class List (Remaining Only) */}
            {(() => {
              const remainingList: { className: string; section: string; key: string }[] = [];
              (Array.isArray(academicClasses) ? academicClasses : []).forEach(c => {
                (c?.sections || ['A']).forEach(sec => {
                  const hasCustom = (Array.isArray(periodSettings) ? periodSettings : []).some(p => p.className === c.name && p.section === sec && p.status === 'Active');
                  if (!hasCustom) {
                    remainingList.push({ className: c.name, section: sec, key: `${c.name}-${sec}` });
                  }
                });
              });

              // Filter based on search query
              const filteredList = remainingList.filter(item => 
                item.className.toLowerCase().includes(bulkSearchQuery.toLowerCase()) ||
                item.section.toLowerCase().includes(bulkSearchQuery.toLowerCase())
              );

              return (
                <>
                  {/* Search bar */}
                  {remainingList.length > 0 && (
                    <div className="relative no-print mt-2">
                      <input
                        type="text"
                        placeholder="Search class or section..."
                        value={bulkSearchQuery}
                        onChange={e => setBulkSearchQuery(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-750 text-xs font-bold outline-none placeholder:text-slate-400 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 transition-all shadow-inner"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 justify-between items-center no-print">
                    {remainingList.length > 0 && (
                      <span className="text-[10px] font-black text-slate-500 dark:text-slate-400">
                        Showing {filteredList.length} of {remainingList.length} remaining
                      </span>
                    )}
                    <div className="flex gap-2 ml-auto">
                      <button
                        type="button"
                        onClick={() => {
                          const keys = filteredList.map(item => item.key);
                          setBulkSelectedClasses(prev => Array.from(new Set([...prev, ...keys])));
                        }}
                        disabled={filteredList.length === 0}
                        className="px-3 py-1 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 disabled:pointer-events-none dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        Select All Shown
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const keysToRemove = filteredList.map(item => item.key);
                          setBulkSelectedClasses(prev => prev.filter(k => !keysToRemove.includes(k)));
                        }}
                        disabled={filteredList.length === 0}
                        className="px-3 py-1 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 disabled:pointer-events-none dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        Deselect All Shown
                      </button>
                    </div>
                  </div>

                  {/* Class and Section List */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 max-h-[45vh] overflow-y-auto p-1 border border-slate-100 dark:border-slate-800 rounded-2xl bg-slate-50/55 dark:bg-slate-950/10 scrollbar-thin">
                    {remainingList.length === 0 ? (
                      <div className="col-span-full py-12 text-center text-slate-500 dark:text-slate-400">
                        <Check className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                        <p className="text-xs font-bold">All classes & sections are fully configured!</p>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">There are no remaining classes that need a template assigned.</p>
                      </div>
                    ) : filteredList.length === 0 ? (
                      <div className="col-span-full py-12 text-center text-slate-500 dark:text-slate-400">
                        <SlidersHorizontal className="w-8 h-8 text-slate-355 mx-auto mb-2" />
                        <p className="text-xs font-bold">No matching classes or sections found</p>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">Try adjusting your search query.</p>
                      </div>
                    ) : (
                      filteredList.map(item => {
                        const isChecked = bulkSelectedClasses.includes(item.key);
                        return (
                          <label
                            key={item.key}
                            className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-start gap-2.5 ${
                              isChecked 
                                ? 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-300 dark:border-sky-800' 
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={e => {
                                if (e.target.checked) {
                                  setBulkSelectedClasses(prev => [...prev, item.key]);
                                } else {
                                  setBulkSelectedClasses(prev => prev.filter(k => k !== item.key));
                                }
                              }}
                              className="mt-0.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500 w-3.5 h-3.5 cursor-pointer"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-black text-slate-900 dark:text-white leading-tight">{item.className}</p>
                              <p className="text-[10px] font-bold text-slate-500 mt-0.5">Section {item.section}</p>
                              <span className="inline-block text-[8px] font-black uppercase tracking-wider mt-1.5 px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900/40">
                                Remaining
                              </span>
                            </div>
                          </label>
                        );
                      })
                    )}
                  </div>
                </>
              );
            })()}

            {/* Footer buttons */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-500">
                Selected: <span className="text-sky-600 dark:text-sky-400 font-extrabold">{bulkSelectedClasses.length}</span> Class Sections
              </span>
              <div className="flex items-center gap-3">
                <button 
                  type="button" 
                  onClick={() => {
                    setIsBulkAssignModalOpen(false);
                    setBulkSelectedClasses([]);
                    setBulkSearchQuery('');
                  }} 
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleSaveBulkAssign}
                  disabled={bulkSelectedClasses.length === 0}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:pointer-events-none text-white text-xs font-bold shadow-md hover:shadow-lg transition-all cursor-pointer"
                >
                  Apply & Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Apply Suggestion Toast/Banner (When template is edited/created) */}
      {showApplySuggestion && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm w-full bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900 rounded-3xl p-4 shadow-2xl flex gap-3.5 items-start text-left animate-in slide-in-from-bottom-5">
          <div className="p-2 bg-amber-50 dark:bg-amber-950/40 rounded-xl text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900">
            <Zap className="w-5 h-5 fill-amber-500 text-amber-500" />
          </div>
          <div className="flex-1 min-w-0">
            <h4 className="text-xs font-black text-slate-900 dark:text-white">Apply Updates to Classes?</h4>
            <p className="text-[11px] text-slate-500 font-bold mt-1">You updated the Master Period template. Would you like to update your classes and sections too?</p>
            <div className="flex items-center gap-2 mt-3">
              <button 
                onClick={() => {
                  setShowApplySuggestion(false);
                  setIsBulkAssignModalOpen(true);
                }}
                className="px-2.5 py-1.5 bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-black rounded-lg transition-colors cursor-pointer"
              >
                Yes, Assign Now
              </button>
              <button 
                onClick={() => setShowApplySuggestion(false)}
                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[10px] font-black rounded-lg transition-colors cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Period Allocation Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingSlot ? 'Edit Period Allocation' : 'Add Class Period Allocation'}
              </h3>
              <button onClick={() => setIsFormOpen(false)} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {validationErrors.length > 0 && (
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs space-y-1 font-bold">
                <div className="flex items-center gap-1.5 text-rose-800 dark:text-rose-200 font-extrabold mb-1">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>Validation Engine Conflicts ({validationErrors.length})</span>
                </div>
                <ul className="list-disc pl-4 space-y-0.5 font-normal">
                  {validationErrors.map((err, i) => <li key={i}>{err}</li>)}
                </ul>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Class <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select
                    required
                    value={formData.className}
                    onChange={e => {
                      const nextClass = e.target.value;
                      const nextSections = getSectionsForClass(nextClass);
                      const nextClsObj = academicClasses.find(c => c.name.toLowerCase().trim() === nextClass.toLowerCase().trim());
                      const nextAssigned = nextClsObj?.subjects || [];
                      const nextSub = nextAssigned[0] || subjects[0]?.name || '';
                      setFormData({
                        ...formData,
                        className: nextClass,
                        section: nextSections.includes(formData.section || '') ? formData.section : nextSections[0] || 'A',
                        subject: nextSub
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                  >
                    {classOptions.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Section <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select
                    required
                    value={formData.section}
                    onChange={e => setFormData({ ...formData, section: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                  >
                    {getSectionsForClass(formData.className).map(s => <option key={s} value={s}>Section {s}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold mb-1">Day <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select
                    value={formData.day}
                    onChange={e => setFormData({ ...formData, day: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                  >
                    {days.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Start Time <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={e => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">End Time <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={e => setEndTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1 flex items-center justify-between">
                  <span>Subject * (Loaded from Subject Mapping)</span>
                  <span className="text-[10px] text-sky-600 dark:text-sky-400 font-bold">
                    {formData.className} Mapping
                  </span>
                </label>
                
                <div className="relative">
                  <button
                    type="button"
                    disabled={availableClassSubjects.length === 0}
                    onClick={() => setIsSubjectDropdownOpen(!isSubjectDropdownOpen)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none flex items-center justify-between shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-left"
                  >
                    <span>
                      {formData.subject 
                        ? (() => {
                            const sub = availableClassSubjects.find(s => s.name === formData.subject);
                            const codeStr = sub?.code ? ` (${sub.code.toLowerCase()})` : '';
                            return `${formData.subject}${codeStr}`;
                          })()
                        : "Select Subject"}
                    </span>
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  </button>

                  {isSubjectDropdownOpen && (
                    <div className="absolute z-50 mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-2.5 space-y-2 max-h-60 overflow-y-auto">
                      <div className="relative">
                        <input
                          type="text"
                          placeholder="Search subject..."
                          value={subjectSearchQuery}
                          onChange={e => setSubjectSearchQuery(e.target.value)}
                          className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none placeholder:text-slate-400 focus:border-sky-500"
                          onClick={e => e.stopPropagation()}
                        />
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                      
                      <div className="space-y-0.5">
                        {(availableClassSubjects || []).filter(sub => 
                          (sub.name || '').toLowerCase().includes(subjectSearchQuery.toLowerCase()) ||
                          (sub.code && sub.code.toLowerCase().includes(subjectSearchQuery.toLowerCase()))
                        ).length === 0 ? (
                          <p className="text-[10px] text-slate-400 text-center py-2">No matching subjects found</p>
                        ) : (
                          (availableClassSubjects || [])
                            .filter(sub => 
                              (sub.name || '').toLowerCase().includes(subjectSearchQuery.toLowerCase()) ||
                              (sub.code && sub.code.toLowerCase().includes(subjectSearchQuery.toLowerCase()))
                            )
                            .map(sub => {
                              const codeStr = sub.code ? ` (${sub.code.toLowerCase()})` : '';
                              return (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() => {
                                    setFormData({ ...formData, subject: sub.name });
                                    setIsSubjectDropdownOpen(false);
                                    setSubjectSearchQuery('');
                                  }}
                                  className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-between ${
                                    formData.subject === sub.name
                                      ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-900/40'
                                      : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  <span>{sub.name}{codeStr}</span>
                                </button>
                              );
                            })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {availableClassSubjects.length === 0 ? (
                  <p className="text-[10px] text-rose-600 dark:text-rose-450 mt-1.5 font-bold flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-500 fill-rose-50" /> No subjects assigned to {formData.className} in Class Management.
                  </p>
                ) : (
                  <p className="text-[10px] text-sky-600 dark:text-sky-400 mt-1.5 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-sky-600" /> Loaded {availableClassSubjects.length} subject(s) assigned to {formData.className} in Class Management
                  </p>
                )}
              </div>

              <div>
                <label className="block font-bold mb-1 flex items-center justify-between">
                  <span>Assigned Teacher (Auto Loaded from Teacher Assignment)</span>
                  <span className="text-[10px] text-sky-600 font-normal">Read Only</span>
                </label>
                <input
                  type="text"
                  readOnly
                  value={autoAssignedTeacher}
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 outline-none cursor-not-allowed"
                />
                {autoAssignedTeacher === 'No Teacher Assigned' && formData.subject && (
                  <p className="text-[10px] text-amber-600 dark:text-amber-450 mt-1.5 font-bold flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 fill-amber-50" /> No teacher assigned to this subject in Class Management.
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold">Room / Lab No</label>
                  {(() => {
                    const clsObj = academicClasses.find(c => c.name.toLowerCase().trim() === formData.className?.toLowerCase().trim());
                    const secDefault = clsObj?.sectionDetails?.[formData.section || selectedSection]?.roomNo;
                    if (secDefault) {
                      return (
                        <span className="text-[10px] text-brand-600 dark:text-brand-400 font-medium">
                          Section Assigned: {secDefault}
                        </span>
                      );
                    }
                    return null;
                  })()}
                </div>
                <input
                  type="text"
                  placeholder="e.g. Room 101 or Physics Lab"
                  value={formData.roomNo || ''}
                  onChange={e => setFormData({ ...formData, roomNo: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold shadow-md"
                >
                  {editingSlot ? 'Save Period Changes' : 'Assign Period'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Modal */}
      <ConfirmModal
        isOpen={!!deletingSlot}
        title="Delete Period Allocation"
        message={`Are you sure you want to delete ${deletingSlot?.subject} on ${deletingSlot?.day}?`}
        onConfirm={() => {
          if (deletingSlot) {
            deleteTimetableSlot(deletingSlot.id);
            addToast('success', 'Period Slot Removed');
            setDeletingSlot(null);
          }
        }}
        onCancel={() => setDeletingSlot(null)}
      />

      <ConfirmModal
        isOpen={!!deletingPeriodSetting}
        title="Delete Period Setting"
        message={`Are you sure you want to delete "${deletingPeriodSetting?.periodName}"?`}
        onConfirm={() => {
          if (deletingPeriodSetting) {
            deletePeriodSetting(deletingPeriodSetting.id);
            addToast('success', 'Period Setting Removed');
            setDeletingPeriodSetting(null);
          }
        }}
        onCancel={() => setDeletingPeriodSetting(null)}
      />

      {/* Auto Timetable Generator Smart Wizard Modal */}
      <AutoTimetableGeneratorModal
        isOpen={isAutoGeneratorOpen}
        onClose={() => setIsAutoGeneratorOpen(false)}
        initialAcademicYear={academicYear}
        onSuccess={() => {
          if (fetchPeriods) {
            fetchPeriods(true);
          }
          if (fetchTimetables) {
            fetchTimetables(true);
          }
          const clsObj = academicClasses.find(c => c.name.toLowerCase().trim() === selectedClass.toLowerCase().trim());
          if (clsObj && selectedSection) {
            lastFetchedTimetableRef.current = '';
            loadTimetableForClassSection(clsObj.id, selectedSection, academicYear);
          }
        }}
      />
    </div>
  );
};

export default TimetableView;
