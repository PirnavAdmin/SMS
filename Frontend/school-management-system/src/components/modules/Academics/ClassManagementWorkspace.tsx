import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  School, Calendar, Presentation, Layers, BookOpen, 
  Users, UserPlus, Clock, ShieldCheck, Plus, Edit, 
  Trash2, Search, X, Check, ChevronLeft, ChevronRight, AlertCircle, ChevronDown,
  BarChart2, CheckSquare, Copy, Archive, CheckCircle2, RefreshCw,
  ArrowLeft, Activity, Settings, Clipboard, Download, Lock, CheckSquare as CheckSquareIcon, ArrowRightLeft, BookOpen as BookOpenIcon, UserCheck, Play, Info
} from 'lucide-react';
import { useToast } from '../../../context/ToastContext';
import { useData, AcademicClass } from '../../../context/DataContext';
import { useAuth } from '../../../context/AuthContext';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Badge } from '../../common/Badge';
import { StatCard } from '../../common/StatCard';
import { TimetableSlot, SubjectItem, TeacherAssignment } from '../../../types';
import { 
  addSectionApi, 
  updateSectionApi, 
  deleteSectionApi,
  mapSubjectApi, 
  removeSubjectApi, 
  assignTeacherApi,
  unassignTeacherApi,
  fetchClassStudentsApi, 
  allocateStudentApi, 
  autoAllocateApi 
} from '../../../api/academic';
import { formatTitleCase } from '../../../utils/validation';
import { formatConfiguredStudentId } from '../../../utils/idGenerator';

const CLASS_NAMES = [
  'Nursery', 'LKG', 'UKG', 
  'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 
  'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10',
  'Class 11', 'Class 12', 'Other'
];
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export const normalizeSectionLetter = (sec: string | any): string => {
  if (!sec) return '';
  const str = typeof sec === 'string' ? sec : (sec.sectionName || sec.name || '');
  return str.replace(/^Section\s*/i, '').trim();
};

export const isValidSection = (sec: string | any): boolean => {
  const clean = normalizeSectionLetter(sec).toLowerCase();
  return Boolean(clean && clean !== 'unassigned' && clean !== 'none');
};

const isNameEquivalent = (n1: string, n2: string): boolean => {
  const norm = (s: string) => s
    .toLowerCase()
    .replace(/\b(grade|class)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
  return norm(n1) === norm(n2);
};

const isYearMatch = (classYear?: string, targetYear?: string): boolean => {
  if (!targetYear || targetYear === 'All' || targetYear === 'All Years' || !targetYear.trim()) return true;
  if (!classYear || classYear === 'All' || classYear === 'All Years' || !classYear.trim()) return true;
  
  const cleanTarget = String(targetYear).replace(/[\u2013\u2014]/g, '-').replace(/[^0-9-]/g, '').trim();
  const cleanClass = String(classYear).replace(/[\u2013\u2014]/g, '-').replace(/[^0-9-]/g, '').trim();
  
  if (cleanTarget === cleanClass) return true;
  
  const targetDigits = cleanTarget.replace(/[^0-9]/g, '');
  const classDigits = cleanClass.replace(/[^0-9]/g, '');
  
  if (targetDigits.length >= 4 && classDigits.length >= 4) {
    if (targetDigits.slice(0, 4) === classDigits.slice(0, 4)) return true;
  }
  
  return false;
};

const isBranchMatch = (classBranch?: string, targetBranch?: string): boolean => {
  if (!targetBranch || targetBranch === 'All' || targetBranch === 'All Branches' || targetBranch === 'All Campuses' || !targetBranch.trim()) return true;
  if (!classBranch || classBranch === 'All' || classBranch === 'All Branches' || classBranch === 'All Campuses' || !classBranch.trim()) return true;
  
  const b1 = String(classBranch).toLowerCase().trim();
  const b2 = String(targetBranch).toLowerCase().trim();
  return b1 === b2 || b1.includes(b2) || b2.includes(b1);
};

interface ClassManagementWorkspaceProps {
  initialTab?: string;
  onTabChange?: (tab: string) => void;
  selectedClassId: string;
  setSelectedClassId: (id: string) => void;
  classWorkspaceTab: 'overview' | 'sections' | 'subjects' | 'teachers' | 'students' | 'timetable' | 'settings' | 'future';
  setClassWorkspaceTab: (tab: any) => void;
  autoOpenClassModal?: boolean;
  setAutoOpenClassModal?: (open: boolean) => void;
}

const formatTeacherDisplayName = (name?: string): string => {
  if (!name || typeof name !== 'string') return '';
  const cleaned = name
    .replace(/\s*\([^)]*(?:tch|emp|stf|id|\d)[^)]*\)/gi, '')
    .replace(/\s*\([^)]*\)$/, '')
    .trim();
  return formatTitleCase(cleaned);
};

const normalizeTeacherName = (name?: string): string => {
  if (!name || typeof name !== 'string') return '';
  return name
    .replace(/\s*\([^)]*(?:tch|emp|stf|id|\d)[^)]*\)/gi, '')
    .replace(/\s*\([^)]*\)$/, '')
    .replace(/^(dr|mr|mrs|ms|prof|shri|smt)\.?\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
};

const isMeaningfulTeacherValue = (val?: unknown): val is string => {
  if (val == null) return false;
  const s = String(val).trim().toLowerCase();
  return Boolean(s && s !== 'unassigned' && s !== 'not assigned' && s !== 'none' && s !== 'null' && s !== 'undefined' && s !== '-');
};

const matchesTeacherRef = (teacher: any, refId?: unknown, refName?: unknown): boolean => {
  if (!teacher) return false;
  const teacherIds = new Set<string>();
  if (teacher.id != null && String(teacher.id).trim()) {
    teacherIds.add(String(teacher.id).trim().toLowerCase());
  }
  if (teacher.empId != null && String(teacher.empId).trim()) {
    teacherIds.add(String(teacher.empId).trim().toLowerCase());
  }

  if (isMeaningfulTeacherValue(refId)) {
    const cleanRefId = String(refId).trim().toLowerCase();
    if (teacherIds.has(cleanRefId)) return true;
  }

  if (isMeaningfulTeacherValue(refName)) {
    const rawRefName = String(refName).trim();
    // Direct ID match if refName itself holds an ID/EMP code
    if (teacherIds.has(rawRefName.toLowerCase())) return true;
    // Parenthesized EMP code / ID inside name, e.g. "Chari Pandit (TCH-2026-0001)"
    const parenMatches = rawRefName.match(/\(([^)]+)\)/g);
    if (parenMatches) {
      for (const m of parenMatches) {
        const inner = m.slice(1, -1).trim().toLowerCase();
        if (inner && teacherIds.has(inner)) return true;
      }
    }
    const normRef = normalizeTeacherName(rawRefName);
    const teacherNames = [
      normalizeTeacherName(teacher.name),
      normalizeTeacherName(`${teacher.firstName || ''} ${teacher.lastName || ''}`)
    ].filter(Boolean);
    if (normRef && teacherNames.includes(normRef)) return true;
  }

  return false;
};

interface TeacherSearchDropdownProps {
  value?: string;
  onChange: (teacherId: string) => void;
  teachers: any[];
  placeholder?: string;
  emptyMessage?: string;
  alignRight?: boolean;
  className?: string;
}

const TeacherSearchDropdown: React.FC<TeacherSearchDropdownProps> = ({
  value,
  onChange,
  teachers,
  placeholder = 'Unassigned',
  emptyMessage = 'No teaching staff found.',
  alignRight = false,
  className = ''
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selectedTeacher = useMemo(() => {
    if (!value) return null;
    return teachers.find(t => matchesTeacherRef(t, value, value)) || null;
  }, [teachers, value]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const filteredTeachers = useMemo(() => {
    if (!search.trim()) return teachers;
    const q = search.toLowerCase().trim();
    return teachers.filter(t => {
      const name = (t.name || `${t.firstName} ${t.lastName}`).toLowerCase();
      const empCode = (t.empId || t.id || '').toLowerCase();
      const desig = (t.designation || '').toLowerCase();
      const dept = (t.department || '').toLowerCase();
      const primSub = (t.primarySubject || '').toLowerCase();
      return name.includes(q) || empCode.includes(q) || desig.includes(q) || dept.includes(q) || primSub.includes(q);
    });
  }, [teachers, search]);

  const selectedFullName = selectedTeacher 
    ? (selectedTeacher.name || `${selectedTeacher.firstName} ${selectedTeacher.lastName}`) 
    : (value && isNaN(Number(value)) ? value : '');

  return (
    <div className={`relative ${isOpen ? 'z-50' : 'z-10'} ${className}`} ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => {
          setIsOpen(prev => !prev);
          setSearch('');
        }}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-slate-800 border rounded-xl text-left transition-all cursor-pointer ${
          isOpen 
            ? 'border-sky-500 ring-2 ring-sky-500/20 shadow-xs' 
            : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {selectedTeacher || (value && isNaN(Number(value))) ? (
            <span className="text-xs font-black text-slate-900 dark:text-white truncate">
              {formatTeacherDisplayName(selectedFullName || value)}
            </span>
          ) : (
            <span className="text-xs font-bold text-slate-400 dark:text-slate-500">
              {placeholder}
            </span>
          )}
        </div>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180 text-sky-600' : ''}`} />
      </button>

      {/* Popover Dropdown */}
      {isOpen && (
        <div className="absolute top-full left-0 w-full mt-1.5 z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-2 space-y-1.5 animate-in fade-in zoom-in-95 duration-150">
          {/* Search Box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search teacher or EMP code..."
              className="w-full pl-8 pr-7 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:border-sky-500 focus:bg-white dark:focus:bg-slate-900"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* List of Teachers (5 visible at a time with scroll) */}
          <div className="max-h-52 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
            {/* Unassigned Option */}
            <button
              type="button"
              onClick={() => {
                onChange('');
                setIsOpen(false);
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-bold text-left transition-all ${
                !selectedTeacher 
                  ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-black' 
                  : 'text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>Unassigned</span>
              {!selectedTeacher && <Check className="w-3.5 h-3.5 text-sky-600" />}
            </button>

            {filteredTeachers.map(t => {
              const fullName = t.name || `${t.firstName} ${t.lastName}`;
              const empCode = t.empId || t.id;
              const isSelected = selectedTeacher?.id === t.id;
              const desig = t.designation || 'Teacher';
              const dept = t.department || '';

              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onChange(t.id);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-start justify-between gap-2 p-2 rounded-xl text-left transition-all cursor-pointer ${
                    isSelected 
                      ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-100 font-bold border border-sky-200 dark:border-sky-800' 
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/80 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                        {fullName}
                      </span>
                      {empCode && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700">
                          {empCode}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 font-medium truncate mt-0.5">
                      {desig} {dept ? `• ${dept}` : ''}
                    </p>
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />}
                </button>
              );
            })}

            {filteredTeachers.length === 0 && (
              <div className="py-4 px-2 text-center text-xs text-slate-400 font-bold">
                {search.trim() ? 'No matching teachers found.' : emptyMessage}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const ClassManagementWorkspace: React.FC<ClassManagementWorkspaceProps> = ({
  initialTab,
  onTabChange,
  selectedClassId,
  setSelectedClassId,
  classWorkspaceTab,
  setClassWorkspaceTab,
  autoOpenClassModal,
  setAutoOpenClassModal
}) => {
  const { 
    branches: rawBranches = [],
    academicYears: rawAcademicYears = [], addAcademicYear, updateAcademicYear, deleteAcademicYear,
    academicClasses: rawAcademicClasses = [], addAcademicClass, updateAcademicClass, deleteAcademicClass,
    students: rawStudents = [], updateStudent, staff: rawStaff = [], timetable: rawTimetable = [], addTimetableSlot, updateTimetableSlot, deleteTimetableSlot,
    teacherAssignments: rawTeacherAssignments = [], addTeacherAssignment, updateTeacherAssignment, deleteTeacherAssignment,
    subjects: rawSubjects = [], addSubject, updateSubject, deleteSubject,
    fetchAcademicClasses, fetchSubjects, fetchStudents
  } = useData() || ({} as any);

  const branches = Array.isArray(rawBranches) ? rawBranches : [];
  const academicYears = Array.isArray(rawAcademicYears) ? rawAcademicYears : [];
  const academicClasses = Array.isArray(rawAcademicClasses) ? rawAcademicClasses : [];
  const students = Array.isArray(rawStudents) ? rawStudents : [];
  const staff = Array.isArray(rawStaff) ? rawStaff : [];
  const timetable = Array.isArray(rawTimetable) ? rawTimetable : [];
  const teacherAssignments = Array.isArray(rawTeacherAssignments) ? rawTeacherAssignments : [];
  const subjects = Array.isArray(rawSubjects) ? rawSubjects : [];

  const { addToast } = useToast();
  const { selectedAcademicYear, setSelectedAcademicYear, selectedBranch, setSelectedBranch, hasPermission } = useAuth();
  const canCreateClass = hasPermission('academics.classes.class_management.create');
  const canEditClass = hasPermission('academics.classes.class_management.edit');
  const canDeleteClass = hasPermission('academics.classes.class_management.delete');
  const canAssignClass = hasPermission('academics.classes.class_management.assign');
  const canArchiveClass = hasPermission('academics.classes.class_management.archive');

  const defaultCampus = useMemo(() => {
    if (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' && selectedBranch !== 'All Campuses') {
      return selectedBranch;
    }
    const activeBranch = branches.find((b: any) => b?.status === 'Active' || !b?.status);
    return activeBranch?.branchName || activeBranch?.name || branches[0]?.branchName || branches[0]?.name || '';
  }, [selectedBranch, branches]);

  const defaultAcademicYear = useMemo(() => {
    if (selectedAcademicYear && selectedAcademicYear !== 'All' && selectedAcademicYear !== 'All Years') {
      return selectedAcademicYear;
    }
    const activeAY = academicYears.find((ay: any) => ay?.isCurrent || ay?.status === 'Active');
    return activeAY?.academicYear || academicYears[0]?.academicYear || '';
  }, [selectedAcademicYear, academicYears]);

  // Selected class & section state inside Workspace Cockpit
  const activeClass = academicClasses.find(c => c?.id === selectedClassId);
  const [activeWorkspaceSection, setActiveWorkspaceSection] = useState<string>('A');

  const [, setIdSettingsVersion] = useState(0);

  useEffect(() => {
    fetchAcademicClasses?.();
    fetchSubjects?.();
    const handleIdSettingsUpdated = () => setIdSettingsVersion(v => v + 1);
    window.addEventListener('id_sequence_settings_updated', handleIdSettingsUpdated);
    return () => window.removeEventListener('id_sequence_settings_updated', handleIdSettingsUpdated);
  }, []);

  useEffect(() => {
    if (activeClass) {
      const validSecs = (activeClass.sections || []).filter(isValidSection).map(normalizeSectionLetter);
      if (validSecs.length > 0 && !validSecs.includes(normalizeSectionLetter(activeWorkspaceSection))) {
        setActiveWorkspaceSection(validSecs[0]);
      }
    }
  }, [activeClass, activeWorkspaceSection]);

  // Search & Filters state for Class Setup list
  const [filterCampus, setFilterCampus] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [searchClassName, setSearchClassName] = useState('');

  // Sync local campus filter with global selectedBranch from header
  useEffect(() => {
    if (selectedBranch && selectedBranch !== 'All Branches' && selectedBranch !== 'All Campuses') {
      setFilterCampus(selectedBranch);
    } else {
      setFilterCampus('');
    }
  }, [selectedBranch]);

  // Sync local academic year filter with global selectedAcademicYear from header
  useEffect(() => {
    if (selectedAcademicYear) {
      setFilterYear(selectedAcademicYear);
    } else {
      setFilterYear('');
    }
  }, [selectedAcademicYear]);

  const [customClassName, setCustomClassName] = useState('');
  const [isClassDropdownOpen, setIsClassDropdownOpen] = useState(false);

  // Section List specific search & filters
  const [sectionSearchText, setSectionSearchText] = useState('');
  const [sectionFilterStatus, setSectionFilterStatus] = useState('');
  const [sectionFilterCapacity, setSectionFilterCapacity] = useState('');

  // Modals controllers
  const [isClassModalOpen, setIsClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<AcademicClass | null>(null);
  const [openedFromDashboard, setOpenedFromDashboard] = useState(false);
  const [classFormErrors, setClassFormErrors] = useState<string[]>([]);

  // Section Setup controllers
  const [isSectionModalOpen, setIsSectionModalOpen] = useState(false);
  const [editingSectionName, setEditingSectionName] = useState<string | null>(null);

  // Bulk Setup actions
  const [showBulkAddModal, setShowBulkAddModal] = useState(false);
  const [bulkAddSectionsList, setBulkAddSectionsList] = useState('');
  const [bulkAddCapacity, setBulkAddCapacity] = useState('40');
  const [selectedSections, setSelectedSections] = useState<string[]>([]);
  const [copyClassSourceId, setCopyClassSourceId] = useState('');

  // Dependency alert modal state
  const [dependencyModalData, setDependencyModalData] = useState<{ title: string; reasons: string[] } | null>(null);
  const [classToDelete, setClassToDelete] = useState<AcademicClass | null>(null);
  const [sectionToDelete, setSectionToDelete] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form inputs state
  const [classForm, setClassForm] = useState({
    campus: '',
    academicYear: '',
    name: '',
    displayName: '',
    status: '' as '' | 'Active' | 'Inactive',
    remarks: '',
    displayOrder: ''
  });

  const [sectionForm, setSectionForm] = useState<{
    name: string;
    capacity: string | number;
    status: 'Active' | 'Inactive' | 'Archived' | '';
    remarks: string;
    roomNo: string;
  }>({
    name: 'A',
    capacity: '',
    status: '',
    remarks: '',
    roomNo: ''
  });

  // Track async creation redirection
  const prevClassesLength = useRef((academicClasses || []).length);
  const newlyCreatedClassRef = useRef<{ name: string; campus: string; academicYear: string } | null>(null);

  useEffect(() => {
    const currentLen = (academicClasses || []).length;
    if (currentLen > prevClassesLength.current && newlyCreatedClassRef.current) {
      const match = (academicClasses || []).find(c => 
        c.name === newlyCreatedClassRef.current?.name &&
        ((c as any).campus === newlyCreatedClassRef.current?.campus || (c as any).branch === newlyCreatedClassRef.current?.campus) &&
        ((c as any).academicYear === newlyCreatedClassRef.current?.academicYear)
      );
      if (match) {
        setSelectedClassId(match.id);
        setClassWorkspaceTab('sections');
        addToast('success', 'Class created successfully', 'Continue by configuring Sections.');
        newlyCreatedClassRef.current = null;
      }
    }
    prevClassesLength.current = currentLen;
  }, [academicClasses]);

  // Scroll to top on class selection or tab switch
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [selectedClassId]);

  // General Filtered Lists local variables
  const activeClassStudents = useMemo(() => {
    if (!activeClass) return [];
    return students.filter(s => s.className === activeClass.name || isNameEquivalent(s.className || '', activeClass.name));
  }, [students, activeClass]);

  const activeSectionStudents = useMemo(() => {
    if (!activeClass || !activeWorkspaceSection) return [];
    const target = activeWorkspaceSection.replace(/^Section\s*/i, '').trim();
    return activeClassStudents.filter(s => (s.section || '').replace(/^Section\s*/i, '').trim() === target);
  }, [activeClassStudents, activeWorkspaceSection]);

  const unassignedStudentsInClass = useMemo(() => {
    if (!activeClass) return [];
    return activeClassStudents.filter(s => {
      const clean = (s.section || '').replace(/^Section\s*/i, '').trim();
      return !clean || clean.toLowerCase() === 'unassigned';
    });
  }, [activeClassStudents]);

  // Teachers (Filtered strictly to Teaching Staff only)
  const teachersList = useMemo(() => {
    return staff.filter(s => {
      const fullName = (s.name || `${s.firstName || ''} ${s.lastName || ''}`).trim();
      if (!fullName || fullName.toLowerCase().includes('string string')) return false;

      const cat = ((s as any).employeeCategory || (s as any).staffType || '').toLowerCase();
      const roleStr = (s.role || '').toLowerCase();
      const desigStr = (s.designation || '').toLowerCase();
      const deptStr = (s.department || '').toLowerCase();

      // Exclude non-teaching designations
      if (
        desigStr.includes('hr') || 
        desigStr.includes('driver') || 
        desigStr.includes('conductor') || 
        desigStr.includes('accountant') || 
        desigStr.includes('receptionist') || 
        desigStr.includes('clerk') || 
        desigStr.includes('peon') || 
        desigStr.includes('security') || 
        desigStr.includes('sweeper') ||
        desigStr.includes('attendant')
      ) {
        return false;
      }

      if (cat === 'staff' && !desigStr.includes('teacher') && !desigStr.includes('faculty') && !desigStr.includes('lecturer')) {
        return false;
      }

      return (
        cat === 'teacher' ||
        roleStr === 'teacher' || 
        desigStr.includes('teacher') || 
        desigStr.includes('faculty') || 
        desigStr.includes('lecturer') || 
        desigStr.includes('professor') ||
        desigStr.includes('hod') ||
        desigStr.includes('pgt') ||
        desigStr.includes('tgt') ||
        desigStr.includes('prt') ||
        desigStr.includes('instructor') ||
        deptStr.includes('academic') ||
        deptStr.includes('science') ||
        deptStr.includes('mathematics') ||
        deptStr.includes('english') ||
        deptStr.includes('languages') ||
        deptStr.includes('social') ||
        deptStr.includes('commerce') ||
        deptStr.includes('computer')
      );
    });
  }, [staff]);

  // Helper function to identify if a teacher teaches a specific subject
  const isTeacherForSubject = (t: any, subName: string): boolean => {
    const subjectsStr = [
      t.primarySubject,
      t.secondarySubject,
      t.specialization,
      ...(t.assignedSubjects || [])
    ].filter(Boolean);
    
    // Also check active teacherAssignments
    const assignedSubs = (teacherAssignments || [])
      .filter(ta => String(ta.teacherId) === String(t.id) && ta.subject)
      .map(ta => ta.subject);

    const allTeacherSubjects = Array.from(new Set([...subjectsStr, ...assignedSubs])).map(s => s.toLowerCase().trim());
    const target = (subName || '').toLowerCase().trim();
    return allTeacherSubjects.some(s => s === target || s.includes(target) || target.includes(s));
  };

  // Subject list search
  const [subjectSearchQuery, setSubjectSearchQuery] = useState('');

  // Student list search & filter parameters
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [studentFilterGender, setStudentFilterGender] = useState('');
  const [selectedStudentsForAllocation, setSelectedStudentsForAllocation] = useState<string[]>([]);
  const [bulkTargetSection, setBulkTargetSection] = useState<string>('');
  const [allocPage, setAllocPage] = useState<number>(1);
  const [allocPageSize, setAllocPageSize] = useState<number>(10);

  // Reset pagination on class, section or search query change
  useEffect(() => {
    setAllocPage(1);
  }, [selectedClassId, studentSearchQuery, activeWorkspaceSection]);

  const filteredUnassignedStudents = useMemo(() => {
    return unassignedStudentsInClass.filter(s => {
      const nameStr = `${s.firstName} ${s.lastName}`.toLowerCase();
      const matchesSearch = !studentSearchQuery || nameStr.includes(studentSearchQuery.toLowerCase()) || s.id.includes(studentSearchQuery);
      const matchesGender = !studentFilterGender || s.gender === studentFilterGender;
      return matchesSearch && matchesGender;
    });
  }, [unassignedStudentsInClass, studentSearchQuery, studentFilterGender]);

  // Helper function to calculate class metrics & setup health dynamically
  const classesProgress = useMemo(() => {
    return academicClasses.map(cl => {
      const clStudents = students.filter(s => s.className === cl.name);
      const unassignedCount = clStudents.filter(s => !s.section).length;

      const details = (cl as any).sectionDetails || {};
      let totalCapacity = 0;
      cl.sections.forEach(sec => {
        totalCapacity += (details[sec]?.capacity ?? 40);
      });
      if (totalCapacity === 0) totalCapacity = cl.sections.length * 40;

      // Milestone calculations
      const hasSections = cl.sections.length > 0;
      const hasSubjects = (cl.subjects || []).length > 0;

      let hasAllClassTeachers = hasSections;
      if (hasSections) {
        cl.sections.forEach(sec => {
          const warden = ((cl as any).sectionTeachers || {})[sec];
          if (!warden) hasAllClassTeachers = false;
        });
      }

      let hasAllSubjectTeachers = hasSubjects && hasSections;
      if (hasSubjects && hasSections) {
        cl.sections.forEach(sec => {
          cl.subjects.forEach(sub => {
            const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');
            const assignment = teacherAssignments.find(ta => 
              norm(ta.className) === norm(cl.name) && 
              norm(ta.section) === norm(sec) && 
              norm(ta.subject) === norm(sub)
            );
            if (!assignment) hasAllSubjectTeachers = false;
          });
        });
      }

      const allStudentsAllocated = clStudents.length > 0 && unassignedCount === 0;

      // 20 points per completed milestone
      let score = 20; // 20 pts for class created
      if (hasSections) score += 20;
      if (hasAllClassTeachers) score += 20;
      if (hasAllSubjectTeachers) score += 20;
      if (allStudentsAllocated) score += 20;

      let status: 'Ready' | 'Almost Ready' | 'In Progress' | 'Needs Configuration' = 'Needs Configuration';
      let message = 'Requires Setup Actions';
      
      if (score === 100) {
        status = 'Ready';
        message = 'Excellent - Ready for Timetable';
      } else if (score >= 80) {
        status = 'Almost Ready';
        message = 'Good - Ready for Student Placement';
      } else if (score >= 50) {
        status = 'In Progress';
        message = 'Setup In Progress';
      }

      return {
        class: cl,
        score,
        status,
        message,
        totalCapacity,
        studentsCount: clStudents.length,
        unassignedCount,
        hasSections,
        hasSubjects,
        hasAllClassTeachers,
        hasAllSubjectTeachers,
        allStudentsAllocated
      };
    });
  }, [academicClasses, students, teacherAssignments]);

  const activeClassProgress = useMemo(() => {
    if (!activeClass) return null;
    return classesProgress.find(c => c.class.id === activeClass.id) || null;
  }, [classesProgress, activeClass]);

  // CONFIGURATION LOCK VERIFICATION GUARD
  const verifySafetyLock = (action: () => void) => {
    if (activeClassProgress && activeClassProgress.score === 100) {
      if (confirm("This class has already been configured and may have attendance, homework, or examination records. Continue?")) {
        action();
      }
    } else {
      action();
    }
  };

  // Class setup KPI cards calculations
  const classKPIs = useMemo(() => {
    const filteredForKPIs = academicClasses.filter(c => {
      const campus = (c as any).campus || (c as any).branch || defaultCampus;
      const year = (c as any).academicYear || defaultAcademicYear || '';
      const matchesCampus = isBranchMatch(campus, selectedBranch);
      const matchesYear = isYearMatch(year, selectedAcademicYear);
      return matchesCampus && matchesYear;
    });

    const total = filteredForKPIs.length;
    const active = filteredForKPIs.filter(c => (c as any).status === 'Active' || !(c as any).status).length;
    const archived = filteredForKPIs.filter(c => (c as any).status === 'Archived').length;

    let totalCapacity = 0;
    let occupiedSeats = 0;

    filteredForKPIs.forEach(cl => {
      const details = (cl as any).sectionDetails || {};
      let clCapacity = 0;
      const validSecs = (cl.sections || []).filter(isValidSection);
      if (validSecs.length > 0) {
        validSecs.forEach(sec => {
          const cleanSec = normalizeSectionLetter(sec);
          clCapacity += (details[sec]?.capacity ?? details[cleanSec]?.capacity ?? 40);
        });
      } else {
        clCapacity = 0;
      }
      totalCapacity += clCapacity;

      const clStudentsCount = students.filter(s => s.className === cl.name).length;
      occupiedSeats += clStudentsCount;
    });

    const remainingSeats = Math.max(0, totalCapacity - occupiedSeats);

    return {
      total,
      active,
      archived,
      totalCapacity,
      occupiedSeats,
      remainingSeats
    };
  }, [academicClasses, students, selectedBranch, selectedAcademicYear, defaultCampus, defaultAcademicYear]);

  // Section details calculation inside cockpit
  const sectionKPIs = useMemo(() => {
    if (!activeClass) return null;
    const cl = activeClass;
    const validSections = (cl.sections || []).filter(isValidSection);
    const clStudents = students.filter(s => s.className === cl.name);
    const assignedCount = clStudents.filter(s => !!s.section && isValidSection(s.section)).length;
    const waitingCount = clStudents.filter(s => !s.section || !isValidSection(s.section)).length;

    const details = (cl as any).sectionDetails || {};
    let totalCap = 0;
    let activeSecsCount = 0;
    let inactiveSecsCount = 0;

    validSections.forEach(sec => {
      const cleanSec = normalizeSectionLetter(sec);
      const secDetail = details[sec] || details[cleanSec] || details[`Section ${cleanSec}`] || {};
      const status = secDetail.status || 'Active';
      if (status === 'Active') {
        activeSecsCount++;
        totalCap += (Number(secDetail.capacity) || 40);
      } else {
        inactiveSecsCount++;
      }
    });

    const freeSeats = validSections.length > 0 ? Math.max(0, totalCap - assignedCount) : 0;
    const avgOccupancy = totalCap > 0 ? Math.round((assignedCount / totalCap) * 100) : 0;

    return {
      totalSections: validSections.length,
      activeSections: activeSecsCount,
      inactiveSections: inactiveSecsCount,
      totalCapacity: validSections.length > 0 ? totalCap : 0,
      occupiedSeats: assignedCount,
      remainingSeats: freeSeats,
      averageOccupancy: avgOccupancy,
      studentsWaiting: waitingCount
    };
  }, [activeClass, students]);

  // Section Checklist Validation
  const sectionChecklist = useMemo(() => {
    if (!activeClass) return [];
    const details = (activeClass as any).sectionDetails || {};
    const validSections = (activeClass.sections || []).filter(isValidSection);

    return [
      { id: 1, name: 'At least one section exists', passed: validSections.length > 0 },
      { id: 2, name: 'Every section has a unique name letter', passed: new Set(validSections.map(normalizeSectionLetter)).size === validSections.length },
      { id: 3, name: 'All capacities configured (> 0)', passed: validSections.length > 0 && validSections.every(sec => {
        const cleanSec = normalizeSectionLetter(sec);
        const detail = details[sec] || details[cleanSec] || details[`Section ${cleanSec}`] || {};
        return (Number(detail.capacity) || 0) > 0;
      }) },
    ] as Array<{ id: number; name: string; passed: boolean; isWarning?: boolean }>;
  }, [activeClass]);

  const isSectionsSetupValid = useMemo(() => {
    return sectionChecklist.filter(c => !c.isWarning).every(c => c.passed);
  }, [sectionChecklist]);

  const handleOpenAddClass = () => {
    setEditingClass(null);
    setClassForm({
      campus: defaultCampus,
      academicYear: defaultAcademicYear,
      name: '',
      displayName: '',
      status: '' as any,
      remarks: '',
      displayOrder: ''
    });
    setCustomClassName('');
    setIsClassDropdownOpen(false);
    setClassFormErrors([]);
    setIsClassModalOpen(true);
  };

  const handleCloseClassModal = () => {
    setIsClassModalOpen(false);
    if (openedFromDashboard) {
      setOpenedFromDashboard(false);
      onTabChange?.('academic-dashboard');
    }
  };

  useEffect(() => {
    if (autoOpenClassModal) {
      setOpenedFromDashboard(true);
      handleOpenAddClass();
      if (setAutoOpenClassModal) {
        setAutoOpenClassModal(false);
      }
    }
  }, [autoOpenClassModal]);

  const handleOpenEditClass = (c: AcademicClass) => {
    setEditingClass(c);
    const isPredefined = CLASS_NAMES.includes(c.name);
    const rawCampus = (c as any).campus || (c as any).campusLocation || (c as any).branch;
    const resolvedCampus = rawCampus && rawCampus !== 'All' ? rawCampus : defaultCampus;
    setClassForm({
      campus: resolvedCampus,
      academicYear: (c as any).academicYear || selectedAcademicYear || defaultAcademicYear || '',
      name: isPredefined ? c.name : 'Other',
      displayName: (c as any).displayName || c.name,
      status: ((c as any).status === 'Archived' ? 'Active' : (c as any).status || 'Active') as any,
      remarks: (c as any).remarks || '',
      displayOrder: (c as any).displayOrder !== undefined && (c as any).displayOrder !== null ? String((c as any).displayOrder) : ''
    });
    setCustomClassName(isPredefined ? '' : c.name);
    setIsClassDropdownOpen(false);
    setClassFormErrors([]);
    setIsClassModalOpen(true);
  };

  const handleSaveClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const { name, campus, academicYear, displayName, status, remarks, displayOrder } = classForm;
    const finalName = name === 'Other' ? customClassName : name;
    if (!finalName || (branches && branches.length > 0 && !campus) || !academicYear || !status) {
      addToast('warning', 'Validation Error', 'Academic Year, Class Name, and Status are required.');
      return;
    }

    const isDuplicate = academicClasses.some(c => {
      const cCampus = (c as any).campus || (c as any).branch || defaultCampus;
      const cYear = (c as any).academicYear || defaultAcademicYear || '';
      return isNameEquivalent(c.name, finalName) && 
             (!campus || !cCampus || cCampus.toLowerCase() === campus.toLowerCase()) &&
             cYear === academicYear;
    });

    if (isDuplicate) {
      setClassFormErrors(['This class setup already exists in the selected campus and academic year.']);
      addToast('warning', 'Duplicate Entry', 'This class setup already exists in the selected campus and academic year.');
      return;
    }

    const campusConflict = academicClasses.some(c => {
      const cCampus = (c as any).campus || (c as any).branch || defaultCampus;
      return isNameEquivalent(c.name, finalName) && 
             Boolean(campus && cCampus && cCampus.toLowerCase() === campus.toLowerCase());
    });

    if (campusConflict) {
      setClassFormErrors(['This class already exists in the selected campus.']);
      addToast('warning', 'Campus Conflict', 'This class already exists in the selected campus.');
      return;
    }

    const ayObj = academicYears.find(ay => ay.academicYear === academicYear) || { academicYear: academicYear || defaultAcademicYear };

    setIsSubmitting(true);
    setClassFormErrors([]);

    const cleanName = finalName.trim();
    const newClassData = {
      name: cleanName,
      branch: campus,
      campus,
      academicYear,
      displayName: cleanName,
      status,
      remarks,
      displayOrder: displayOrder !== '' ? parseInt(displayOrder) : undefined,
      sections: [],
      subjects: [],
      teacher: '',
      sectionTeachers: {},
      sectionDetails: {}
    };

    // Update active top bar branch/year filters in global auth context
    setSelectedBranch(campus);
    setSelectedAcademicYear(academicYear);

    // Reset local views filters
    setFilterCampus('');
    setFilterYear('');
    setFilterStatus('');
    setSearchClassName('');

    Promise.resolve(addAcademicClass(newClassData as any))
      .then(() => {
        setIsClassModalOpen(false);
        setIsSubmitting(false);

        // Form reset on successful creation
        setClassForm({
          campus: defaultCampus,
          academicYear: ayObj ? ayObj.academicYear : '',
          name: '',
          displayName: '',
          status: '' as any,
          remarks: '',
          displayOrder: ''
        });
        setCustomClassName('');
      })
      .catch(err => {
        console.error(err);
        setIsSubmitting(false);
      });
  };

  const handleUpdateClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass) return;

    verifySafetyLock(() => {
      updateAcademicClass(editingClass.id, {
        displayName: classForm.displayName,
        status: classForm.status,
        remarks: classForm.remarks,
        displayOrder: classForm.displayOrder !== '' ? parseInt(classForm.displayOrder, 10) : undefined,
        campus: classForm.campus,
        campusLocation: classForm.campus,
        branch: classForm.campus,
        academicYear: classForm.academicYear,
        lastUpdated: new Date().toLocaleDateString()
      } as any);

      addToast('success', 'Class setup updated', `Updated class ${editingClass.name} parameters.`);
      setIsClassModalOpen(false);
      setEditingClass(null);
    });
  };

  // Delete Class Validation Checks
  const triggerDeleteCheck = (cls: AcademicClass) => {
    const reasons: string[] = [];

    // Check Sections
    if (cls.sections && cls.sections.length > 0) {
      reasons.push(`Sections exist (${cls.sections.join(', ')})`);
    }

    // Check Students
    const clStudents = students.filter(s => s.className === cls.name && s.section);
    if (clStudents.length > 0) {
      reasons.push(`${clStudents.length} students are allocated to sections in this class`);
    }

    // Check Timetable
    const hasTimetable = timetable.some(t => t.className === cls.name);
    if (hasTimetable) {
      reasons.push('Weekly period timetable slots exist');
    }

    // Check Subject Mappings
    if (cls.subjects && cls.subjects.length > 0) {
      reasons.push(`${cls.subjects.length} course subjects are mapped`);
    }

    if (reasons.length > 0) {
      setDependencyModalData({
        title: `Cannot Delete ${cls.name}`,
        reasons
      });
    } else {
      verifySafetyLock(() => {
        setClassToDelete(cls);
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!classToDelete) return;
    try {
      await deleteAcademicClass(classToDelete.id);
      addToast('success', 'Class Removed', `Deleted class setup ${classToDelete.name}`);
      setClassToDelete(null);
    } catch {
      setClassToDelete(null);
    }
  };

  // Archive Class
  const handleArchiveClass = (cls: AcademicClass) => {
    verifySafetyLock(() => {
      updateAcademicClass(cls.id, { status: 'Archived' } as any);
      addToast('info', 'Class Archived', `${cls.name} has been archived.`);
    });
  };

  const handleRestoreClass = (cls: AcademicClass) => {
    updateAcademicClass(cls.id, { status: 'Active' } as any);
    addToast('success', 'Class Restored', `${cls.name} is now active.`);
  };

  // Section CRUD Actions
  const handleOpenAddSection = () => {
    if (!activeClass) return;
    setEditingSectionName(null);
    const existingLetters = (activeClass.sections || []).filter(isValidSection).map(normalizeSectionLetter);
    const nextLetter = ALPHABET.find(l => !existingLetters.includes(l)) || 'A';
    setSectionForm({
      name: nextLetter,
      capacity: '',
      status: '',
      remarks: '',
      roomNo: ''
    });
    setIsSectionModalOpen(true);
  };

  const handleOpenEditSection = (secName: string) => {
    if (!activeClass) return;
    const cleanSec = normalizeSectionLetter(secName);
    const details = (activeClass as any).sectionDetails || {};
    const detail = details[cleanSec] || details[secName] || details[`Section ${cleanSec}`] || {};
    setEditingSectionName(cleanSec);
    setSectionForm({
      name: cleanSec,
      capacity: detail.capacity !== undefined ? detail.capacity : '',
      status: detail.status || 'Active',
      remarks: detail.remarks || '',
      roomNo: detail.roomNo || ''
    });
    setIsSectionModalOpen(true);
  };

  const handleSaveSection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass) return;
    const { name, status, remarks, roomNo } = sectionForm;
    const cleanName = normalizeSectionLetter(name);
    const capacityNum = Number(sectionForm.capacity);

    if (!sectionForm.capacity || isNaN(capacityNum) || capacityNum <= 0) {
      addToast('warning', 'Invalid Capacity', 'Please enter a valid seat capacity.');
      return;
    }

    if (!status) {
      addToast('warning', 'Status Required', 'Please select a status for the section.');
      return;
    }
    const capacity = capacityNum;

    const currentSections = (activeClass.sections || []).filter(isValidSection).map(normalizeSectionLetter);
    const details = { ...((activeClass as any).sectionDetails || {}) };

    if (editingSectionName) {
      const cleanEditing = normalizeSectionLetter(editingSectionName);
      const assignedCount = students.filter(s => s.className === activeClass.name && normalizeSectionLetter(s.section) === cleanEditing).length;
      if (capacity < assignedCount) {
        addToast('warning', 'Capacity Violation', 'Capacity cannot be less than the number of assigned students.');
        return;
      }

      verifySafetyLock(() => {
        updateSectionApi(activeClass.id, cleanEditing, { capacity, status, remarks })
          .then(res => {
            if (res && res.success) {
              details[cleanEditing] = { capacity, status, remarks, roomNo };
              details[`Section ${cleanEditing}`] = { capacity, status, remarks, roomNo };
              updateAcademicClass(activeClass.id, {
                sections: currentSections,
                sectionDetails: details
              } as any);
              addToast('success', 'Section configuration saved', `Saved Section ${cleanName}`);
              fetchAcademicClasses?.();
              setIsSectionModalOpen(false);
            } else {
              addToast('error', 'Error', res?.message || 'Failed to update section.');
            }
          })
          .catch(err => {
            console.error(err);
            // offline fallback
            details[cleanEditing] = { capacity, status, remarks, roomNo };
            details[`Section ${cleanEditing}`] = { capacity, status, remarks, roomNo };
            updateAcademicClass(activeClass.id, {
              sections: currentSections,
              sectionDetails: details
            } as any);
            addToast('success', 'Section configuration saved', `Saved Section ${cleanName} (offline)`);
            setIsSectionModalOpen(false);
          });
      });
    } else {
      if (currentSections.includes(cleanName)) {
        addToast('warning', 'Duplicate Section', `Section ${cleanName} already exists in this class setup.`);
        return;
      }
      addSectionApi(activeClass.id, { section_letter: cleanName, capacity, status, remarks })
        .then(res => {
          if (res && res.success) {
            currentSections.push(cleanName);
            details[cleanName] = { capacity, status, remarks, roomNo };
            details[`Section ${cleanName}`] = { capacity, status, remarks, roomNo };
            updateAcademicClass(activeClass.id, {
              sections: currentSections,
              sectionDetails: details
            } as any);
            addToast('success', 'Section configuration saved', `Saved Section ${cleanName}`);
            fetchAcademicClasses?.();
            setIsSectionModalOpen(false);
          } else {
            addToast('error', 'Error', res?.message || 'Failed to create section.');
          }
        })
        .catch(err => {
          console.error(err);
          // offline fallback
          currentSections.push(cleanName);
          details[cleanName] = { capacity, status, remarks, roomNo };
          details[`Section ${cleanName}`] = { capacity, status, remarks, roomNo };
          updateAcademicClass(activeClass.id, {
            sections: currentSections,
            sectionDetails: details
          } as any);
          addToast('success', 'Section configuration saved', `Saved Section ${cleanName} (offline)`);
          setIsSectionModalOpen(false);
        });
    }
  };

  // Section Deletion checks
  const triggerDeleteSectionCheck = (secName: string) => {
    if (!activeClass) return;
    const cleanSec = normalizeSectionLetter(secName);
    const reasons: string[] = [];

    const clStudents = students.filter(s => s.className === activeClass.name && normalizeSectionLetter(s.section) === cleanSec);
    if (clStudents.length > 0) {
      reasons.push(`${clStudents.length} student(s) currently allocated to Section ${cleanSec}`);
    }

    const hasTimetable = timetable.some(t => t.className === activeClass.name && normalizeSectionLetter(t.section) === cleanSec);
    if (hasTimetable) {
      reasons.push('A weekly timetable period schedule is mapped');
    }

    if (reasons.length > 0) {
      setDependencyModalData({
        title: `Cannot Delete Section ${cleanSec}`,
        reasons
      });
    } else {
      verifySafetyLock(() => {
        setSectionToDelete(cleanSec);
      });
    }
  };

  const handleConfirmDeleteSection = () => {
    if (!activeClass || !sectionToDelete) return;
    const cleanDelete = normalizeSectionLetter(sectionToDelete);
    const currentSections = (activeClass.sections || []).filter(s => {
      const cleanS = normalizeSectionLetter(s);
      return cleanS !== cleanDelete && s !== sectionToDelete;
    });
    const details = { ...((activeClass as any).sectionDetails || {}) };
    delete details[sectionToDelete];
    delete details[cleanDelete];
    delete details[`Section ${cleanDelete}`];

    deleteSectionApi(activeClass.id, cleanDelete)
      .then(res => {
        if (res && res.success) {
          updateAcademicClass(activeClass.id, {
            sections: currentSections,
            sectionDetails: details
          } as any);
          addToast('success', 'Section Removed', `Deleted Section ${cleanDelete}`);
          fetchAcademicClasses?.();
        } else {
          addToast('error', 'Cannot Delete Section', res?.message || 'Failed to delete section.');
        }
      })
      .catch(err => {
        console.error(err);
        const errorMsg = err?.message || 'Failed to delete section.';
        if (
          err?.status === 400 || 
          err?.status === 409 || 
          errorMsg.toLowerCase().includes('active student') || 
          errorMsg.toLowerCase().includes('cannot delete') || 
          errorMsg.toLowerCase().includes('referenced')
        ) {
          addToast('error', 'Cannot Delete Section', errorMsg);
        } else {
          // offline fallback only for genuine network disconnects
          updateAcademicClass(activeClass.id, {
            sections: currentSections,
            sectionDetails: details
          } as any);
          addToast('info', 'Section Removed (Offline)', `Deleted Section ${cleanDelete} locally`);
        }
      })
      .finally(() => {
        setSectionToDelete(null);
        setSelectedSections(selectedSections.filter(s => normalizeSectionLetter(s) !== cleanDelete));
      });
  };

  // Archive Section
  const handleArchiveSection = (secName: string) => {
    if (!activeClass) return;
    verifySafetyLock(() => {
      const details = { ...((activeClass as any).sectionDetails || {}) };
      if (details[secName]) {
        details[secName].status = 'Archived';
        updateAcademicClass(activeClass.id, { sectionDetails: details } as any);
        addToast('info', 'Section Archived', `Section ${secName} moved to archive.`);
      }
    });
  };

  const handleRestoreSection = (secName: string) => {
    if (!activeClass) return;
    const details = { ...((activeClass as any).sectionDetails || {}) };
    if (details[secName]) {
      details[secName].status = 'Active';
      updateAcademicClass(activeClass.id, { sectionDetails: details } as any);
      addToast('success', 'Section Restored', `Section ${secName} is now active.`);
    }
  };

  // Open Bulk Add Modal with intelligent suggestions
  const handleOpenBulkAddModal = () => {
    if (!activeClass) return;
    const existing = activeClass.sections || [];
    const nextLetters = ALPHABET.filter(l => !existing.includes(l)).slice(0, 3);
    setBulkAddSectionsList(nextLetters.length > 0 ? nextLetters.join(', ') : '');
    setBulkAddCapacity('40');
    setShowBulkAddModal(true);
  };

  // Bulk operations
  const handleBulkAddSections = async () => {
    if (!activeClass) return;
    if (!bulkAddSectionsList.trim()) {
      addToast('warning', 'Input Required', 'Please enter section names (e.g. B, C, D).');
      return;
    }

    // Parse sections: split by commas, semicolons, or whitespace, handle "Section X" format, and ranges like "B-E"
    const rawTokens = bulkAddSectionsList
      .split(/[,;\n]+/)
      .map(s => s.trim())
      .filter(Boolean);

    const parsedLetters: string[] = [];
    rawTokens.forEach(token => {
      const rangeMatch = token.match(/^([A-Za-z])\s*(?:[-–—]|to)\s*([A-Za-z])$/i);
      if (rangeMatch) {
        const startCharCode = rangeMatch[1].toUpperCase().charCodeAt(0);
        const endCharCode = rangeMatch[2].toUpperCase().charCodeAt(0);
        if (startCharCode <= endCharCode) {
          for (let code = startCharCode; code <= endCharCode; code++) {
            parsedLetters.push(String.fromCharCode(code));
          }
        } else {
          for (let code = startCharCode; code >= endCharCode; code--) {
            parsedLetters.push(String.fromCharCode(code));
          }
        }
      } else {
        const clean = token.replace(/^Section\s*/i, '').trim().toUpperCase();
        if (clean) {
          parsedLetters.push(clean);
        }
      }
    });

    const uniqueLetters = Array.from(new Set(parsedLetters));
    if (uniqueLetters.length === 0) {
      addToast('warning', 'Invalid Input', 'Please enter valid section letters.');
      return;
    }

    const currentSections = [...activeClass.sections];
    const details = { ...((activeClass as any).sectionDetails || {}) };

    const toAdd = uniqueLetters.filter(l => !currentSections.includes(l));
    if (toAdd.length === 0) {
      addToast('warning', 'Sections Exist', 'All entered sections already exist in this class.');
      return;
    }

    setIsSubmitting(true);
    const capacityNum = Number(bulkAddCapacity) > 0 ? Number(bulkAddCapacity) : 40;

    try {
      let addedCount = 0;
      for (const letter of toAdd) {
        try {
          const res = await addSectionApi(activeClass.id, {
            section_letter: letter,
            capacity: capacityNum,
            status: 'Active',
            remarks: 'Added via bulk config wizard'
          });
          if (res && (res.success !== false || res.data)) {
            currentSections.push(letter);
            details[letter] = {
              capacity: capacityNum,
              status: 'Active',
              remarks: 'Added via bulk config wizard'
            };
            addedCount++;
          } else {
            // Still track locally if already exists in backend or fallback
            currentSections.push(letter);
            details[letter] = {
              capacity: capacityNum,
              status: 'Active',
              remarks: 'Added via bulk config wizard'
            };
            addedCount++;
          }
        } catch (apiErr) {
          console.warn(`Failed to add section ${letter} via API, applying local fallback:`, apiErr);
          currentSections.push(letter);
          details[letter] = {
            capacity: capacityNum,
            status: 'Active',
            remarks: 'Added via bulk config wizard'
          };
          addedCount++;
        }
      }

      await updateAcademicClass(activeClass.id, {
        sections: currentSections,
        sectionDetails: details
      } as any);

      await fetchAcademicClasses();

      addToast('success', 'Bulk Configuration Complete', `Successfully added ${addedCount} section${addedCount > 1 ? 's' : ''}.`);
      setShowBulkAddModal(false);
      setBulkAddSectionsList('');
    } catch (err: any) {
      console.error('Error adding bulk sections:', err);
      addToast('error', 'Error', 'Failed to configure sections.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBulkDelete = () => {
    if (!activeClass || selectedSections.length === 0) return;
    verifySafetyLock(async () => {
      const blocked: string[] = [];
      const clearSections = selectedSections.filter(sec => {
        const hasStudents = students.some(s => s.className === activeClass.name && s.section === sec);
        const hasTimetable = timetable.some(t => t.className === activeClass.name && t.section === sec);
        if (hasStudents || hasTimetable) {
          blocked.push(sec);
          return false;
        }
        return true;
      });

      if (blocked.length > 0) {
        addToast('warning', 'Bulk action blocked', `Sections ${blocked.join(', ')} contain students or timetables.`);
      }

      if (clearSections.length > 0) {
        setIsSubmitting(true);
        try {
          await Promise.all(
            clearSections.map(s => deleteSectionApi(activeClass.id, s).catch(() => null))
          );
          const currentSections = activeClass.sections.filter(s => !clearSections.includes(s));
          const details = { ...((activeClass as any).sectionDetails || {}) };
          clearSections.forEach(s => delete details[s]);

          await updateAcademicClass(activeClass.id, {
            sections: currentSections,
            sectionDetails: details
          } as any);

          await fetchAcademicClasses();

          addToast('success', 'Bulk delete successful', `Removed ${clearSections.length} sections.`);
          setSelectedSections([]);
        } finally {
          setIsSubmitting(false);
        }
      }
    });
  };

  const handleBulkArchive = () => {
    if (!activeClass || selectedSections.length === 0) return;
    verifySafetyLock(async () => {
      setIsSubmitting(true);
      try {
        await Promise.all(
          selectedSections.map(sec => 
            updateSectionApi(activeClass.id, sec, { status: 'Archived' }).catch(() => null)
          )
        );
        const details = { ...((activeClass as any).sectionDetails || {}) };
        selectedSections.forEach(sec => {
          if (details[sec]) details[sec].status = 'Archived';
        });
        await updateAcademicClass(activeClass.id, { sectionDetails: details } as any);
        await fetchAcademicClasses();
        addToast('success', 'Bulk archive completed', `Archived ${selectedSections.length} sections.`);
        setSelectedSections([]);
      } finally {
        setIsSubmitting(false);
      }
    });
  };

  const handleBulkUpdateCapacity = async (capacity: number) => {
    if (!activeClass || selectedSections.length === 0) return;
    setIsSubmitting(true);
    try {
      await Promise.all(
        selectedSections.map(sec => 
          updateSectionApi(activeClass.id, sec, { capacity }).catch(() => null)
        )
      );
      const details = { ...((activeClass as any).sectionDetails || {}) };
      selectedSections.forEach(sec => {
        if (details[sec]) details[sec].capacity = capacity;
      });
      await updateAcademicClass(activeClass.id, { sectionDetails: details } as any);
      await fetchAcademicClasses();
      addToast('success', 'Capacity Updated', `Capacity updated for ${selectedSections.length} sections.`);
      setSelectedSections([]);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Complete step and redirect
  const handleSaveAndContinue = () => {
    if (!isSectionsSetupValid) {
      addToast('warning', 'Validation Pending', 'Please complete required checklist details first.');
      return;
    }
    setActiveWorkspaceSection(activeClass?.sections[0] || 'A');
    addToast('success', 'Sections configured successfully.');
    setClassWorkspaceTab('subjects');
  };

  // Filter sections lists
  const filteredSectionsList = useMemo(() => {
    if (!activeClass) return [];
    const details = (activeClass as any).sectionDetails || {};
    return (activeClass.sections || []).filter(sec => {
      if (!isValidSection(sec)) return false;
      const cleanSec = normalizeSectionLetter(sec);

      const detail = details[cleanSec] || details[sec] || details[`Section ${cleanSec}`] || {};
      const status = detail.status || 'Active';
      const cap = Number(detail.capacity) || 40;

      const matchesSearch = !sectionSearchText || 
        cleanSec.toLowerCase().includes(sectionSearchText.toLowerCase()) || 
        (typeof sec === 'string' && sec.toLowerCase().includes(sectionSearchText.toLowerCase()));
      const matchesStatus = !sectionFilterStatus || status === sectionFilterStatus;
      
      let matchesCapacity = true;
      if (sectionFilterCapacity === 'small') matchesCapacity = cap <= 30;
      else if (sectionFilterCapacity === 'medium') matchesCapacity = cap > 30 && cap <= 45;
      else if (sectionFilterCapacity === 'large') matchesCapacity = cap > 45;

      return matchesSearch && matchesStatus && matchesCapacity;
    });
  }, [activeClass, sectionSearchText, sectionFilterStatus, sectionFilterCapacity]);

  // Sort classes logically by displayOrder or ref index
  const filteredClasses = useMemo(() => {
    const rawFiltered = academicClasses.filter(c => {
      const campus = (c as any).campus || (c as any).branch || defaultCampus;
      const year = (c as any).academicYear || defaultAcademicYear || '';
      const status = (c as any).status || 'Active';
      const name = c.name.toLowerCase();
      const disp = ((c as any).displayName || '').toLowerCase();

      const matchesCampus = isBranchMatch(campus, filterCampus);
      const matchesYear = isYearMatch(year, filterYear);
      const matchesStatus = !filterStatus || status === filterStatus;
      const matchesSearch = !searchClassName || name.includes(searchClassName.toLowerCase()) || disp.includes(searchClassName.toLowerCase());

      return matchesCampus && matchesYear && matchesStatus && matchesSearch;
    });

    const getGradeWeight = (name: string) => {
      const normalized = name.toLowerCase().trim();
      if (normalized.includes('nursery')) return 0.1;
      if (normalized.includes('lkg')) return 0.2;
      if (normalized.includes('ukg')) return 0.3;
      
      const match = normalized.match(/\d+/);
      if (match) {
        const num = parseInt(match[0], 10);
        if (normalized.includes('intermediate') && normalized.includes('1st')) {
          return 11;
        }
        if (normalized.includes('intermediate') && normalized.includes('2nd')) {
          return 12;
        }
        return num;
      }
      return 99;
    };

    // Custom Sorting by Display Order parameter
    return [...rawFiltered].sort((a, b) => {
      const orderA = (a as any).displayOrder;
      const orderB = (b as any).displayOrder;
      const hasOrderA = orderA !== undefined && orderA !== null && orderA !== '';
      const hasOrderB = orderB !== undefined && orderB !== null && orderB !== '';
      if (hasOrderA && hasOrderB) {
        return parseInt(orderA, 10) - parseInt(orderB, 10);
      }
      if (hasOrderA) return -1;
      if (hasOrderB) return 1;

      const wA = getGradeWeight(a.name);
      const wB = getGradeWeight(b.name);
      if (wA !== wB) return wA - wB;

      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [academicClasses, filterCampus, filterYear, filterStatus, searchClassName, defaultCampus, defaultAcademicYear]);

  // -------------------------------------------------------------
  // SUBJECT MASTER & MAPPING HANDLERS
  // -------------------------------------------------------------
  const handleToggleSubjectMapping = async (subjectName: string) => {
    if (!activeClass) return;
    const validGlobalNames = subjects.map(s => s.name);
    const currentMapped = (activeClass.subjects || []).filter(s => validGlobalNames.includes(s));
    
    let updated: string[];
    if (currentMapped.includes(subjectName)) {
      const subObj = subjects.find(s => s.name === subjectName);
      const numericSubId = subObj ? subObj.id.replace(/\D/g, '') : '0';

      // Check if teacher assignments exist for this subject in any section of this class
      const classTeacherAssignments = teacherAssignments.filter(ta => ta.className === activeClass.name && ta.subject === subjectName);
      if (classTeacherAssignments.length > 0) {
        try {
          await Promise.all(classTeacherAssignments.map(async (ta) => {
            await unassignTeacherApi(activeClass.id, ta.section, numericSubId).catch((err) => {
              console.error(`Failed to unassign teacher for section ${ta.section}:`, err);
            });
            deleteTeacherAssignment(ta.id);
          }));
        } catch (error) {
          console.error('Error unassigning teachers:', error);
        }
      }
      
      try {
        const res = await removeSubjectApi(activeClass.id, numericSubId);
        if (res && res.success) {
          updated = currentMapped.filter(s => s !== subjectName);
          const updatedPeriods = { ...(activeClass.weeklyPeriods || {}) };
          delete updatedPeriods[subjectName];
          updateAcademicClass(activeClass.id, { subjects: updated, weeklyPeriods: updatedPeriods } as any);
          addToast('error', 'Subject removed');
        } else {
          addToast('error', 'Mapping Failed', res?.message || 'Could not unmap subject.');
        }
      } catch (err: any) {
        addToast('error', 'Mapping Failed', err.message || 'Could not unmap subject due to server error.');
      }
    } else {
      try {
        const res = await mapSubjectApi(activeClass.id, { subject_name: subjectName, weekly_periods: 5 });
        if (res && res.success) {
          updated = [...currentMapped, subjectName];
          const updatedPeriods = { ...(activeClass.weeklyPeriods || {}), [subjectName]: 5 };
          updateAcademicClass(activeClass.id, { subjects: updated, weeklyPeriods: updatedPeriods } as any);
          addToast('success', 'Subject Mapped', `${subjectName} mapped to ${activeClass.name}`);
        } else {
          addToast('error', 'Mapping Failed', res?.message || 'Could not map subject.');
        }
      } catch (err: any) {
        addToast('error', 'Mapping Failed', err.message || 'Could not map subject due to server error.');
      }
    }
  };

  const handleUpdateSubjectPeriods = async (subjectName: string, count: number) => {
    if (!activeClass) return;
    if (count < 1 || count > 20) return;
    const updatedPeriods = { ...(activeClass.weeklyPeriods || {}), [subjectName]: count };
    updateAcademicClass(activeClass.id, { weeklyPeriods: updatedPeriods } as any);
    
    try {
      const res = await mapSubjectApi(activeClass.id, { subject_name: subjectName, weekly_periods: count });
      if (!res || !res.success) {
        addToast('error', 'Update Failed', res?.message || 'Could not update weekly periods count.');
      }
    } catch (err) {
      console.error('Failed to sync updated weekly periods with database', err);
    }
  };

  const handleCopySubjectMappings = () => {
    if (!activeClass || !copyClassSourceId) return;
    const source = academicClasses.find(c => c.id === copyClassSourceId);
    if (source) {
      updateAcademicClass(activeClass.id, {
        subjects: [...(source.subjects || [])]
      } as any);
      addToast('success', 'Subjects Mapped', `Copied subject mappings from ${source.name}`);
      setCopyClassSourceId('');
    }
  };

  // Strict check: returns the other class/section where this teacher is already assigned as Class Teacher (or null)
  const getClassTeacherConflict = (
    teacher: any,
    targetClass: AcademicClass | undefined,
    targetSection: string
  ): { className: string; section: string } | null => {
    if (!teacher || !targetClass || !targetSection) return null;

    const targetYear = (targetClass as any).academicYear || selectedAcademicYear || defaultAcademicYear || '';
    const targetBranch = (targetClass as any).branch || defaultCampus || '';
    const targetSecNorm = normalizeSectionLetter(targetSection).toLowerCase();

    const isSameSlot = (clsName?: string, sec?: string, clsId?: string): boolean => {
      const sameClass = (clsId && targetClass.id && String(clsId) === String(targetClass.id)) ||
        (Boolean(clsName) && isNameEquivalent(clsName || '', targetClass.name || ''));
      if (!sameClass) return false;
      const cleanKey = normalizeSectionLetter(sec || '')
        .replace(new RegExp(`^${(targetClass.name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[-/]?\\s*`, 'i'), '')
        .trim()
        .toLowerCase();
      return cleanKey === targetSecNorm;
    };

    // 1. Check active teacherAssignments with Class Teacher role
    for (const ta of teacherAssignments || []) {
      const roleLower = (ta.role || '').toLowerCase();
      const isCT = roleLower.includes('class') || (ta as any).isClassTeacher === true;
      const isActive = (ta.status || 'Active').toLowerCase() === 'active';
      if (!isCT || !isActive) continue;
      if (!isYearMatch((ta as any).academicYear, targetYear) || !isBranchMatch((ta as any).branch, targetBranch)) continue;
      if (isSameSlot(ta.className, ta.section, (ta as any).classId)) continue;
      if (matchesTeacherRef(teacher, ta.teacherId, ta.teacherName)) {
        return {
          className: ta.className,
          section: normalizeSectionLetter(ta.section) || ta.section
        };
      }
    }

    // 2. Check academicClasses sectionTeachers map & section objects across all non-archived classes
    for (const cls of academicClasses || []) {
      if (!cls) continue;
      if ((cls.status || 'Active').toLowerCase() === 'archived') continue;
      if (!isYearMatch((cls as any).academicYear, targetYear) || !isBranchMatch((cls as any).branch, targetBranch)) continue;

      const secTeachers: Record<string, any> = (cls as any).sectionTeachers || {};
      for (const [secKey, ctVal] of Object.entries(secTeachers)) {
        if (!isMeaningfulTeacherValue(ctVal)) continue;
        if (isSameSlot(cls.name, secKey, cls.id)) continue;
        if (matchesTeacherRef(teacher, ctVal, ctVal)) {
          return {
            className: cls.name,
            section: normalizeSectionLetter(secKey) || secKey
          };
        }
      }

      if (Array.isArray(cls.sections)) {
        for (const secObj of cls.sections as any[]) {
          if (!secObj || typeof secObj !== 'object') continue;
          const secName = secObj.sectionName || secObj.name || '';
          const ctId = secObj.classTeacherId;
          const ctName = secObj.classTeacherName;
          if (!isMeaningfulTeacherValue(ctId) && !isMeaningfulTeacherValue(ctName)) continue;
          if (isSameSlot(cls.name, secName, cls.id)) continue;
          if (matchesTeacherRef(teacher, ctId, ctName)) {
            return {
              className: cls.name,
              section: normalizeSectionLetter(secName) || secName
            };
          }
        }
      }
    }

    return null;
  };

  // -------------------------------------------------------------
  // TEACHER ASSIGNMENT HANDLERS
  // -------------------------------------------------------------
  const handleAssignClassTeacher = async (teacherId: string) => {
    if (!activeClass || !activeWorkspaceSection) return;
    const details = (activeClass as any).sectionTeachers || {};
    const cleanSec = normalizeSectionLetter(activeWorkspaceSection);

    const findCurrentSectionCTAssignments = () =>
      (teacherAssignments || []).filter(ta => {
        const roleLower = (ta.role || '').toLowerCase();
        const isCT = roleLower.includes('class') || (ta as any).isClassTeacher === true;
        if (!isCT) return false;
        return (
          isNameEquivalent(ta.className || '', activeClass.name || '') &&
          normalizeSectionLetter(ta.section || '').toLowerCase() === cleanSec.toLowerCase()
        );
      });

    if (!teacherId) {
      const updatedTeachers = {
        ...details,
        [activeWorkspaceSection]: '',
        [cleanSec]: '',
        [`Section ${cleanSec}`]: ''
      };
      try {
        await assignTeacherApi(activeClass.id, activeWorkspaceSection, {
          teacher_id: '',
          role: "Class Teacher"
        });
        await updateAcademicClass(activeClass.id, { sectionTeachers: updatedTeachers } as any);
        // Remove stale Class Teacher assignment entries for this section from local state
        findCurrentSectionCTAssignments().forEach(ta => {
          if (ta.id) deleteTeacherAssignment(ta.id);
        });
        addToast('info', 'Class Teacher Removed', `Unassigned Class Teacher from ${activeClass.name} - Section ${cleanSec}.`);
      } catch (err: any) {
        console.error('Failed to unassign class teacher:', err);
        addToast('error', 'Error', err.message || 'Failed to unassign class teacher.');
      }
      return;
    }

    const t = teachersList.find(s => String(s.id) === String(teacherId) || (s.empId && String(s.empId) === String(teacherId)));
    if (!t) {
      addToast('error', 'Invalid Teacher', 'Selected teacher could not be found. Please refresh and try again.');
      return;
    }
    const teacherFullName = formatTeacherDisplayName(t.name || `${t.firstName || ''} ${t.lastName || ''}`);

    // Strict validation: block if teacher is already Class Teacher for ANY other class or section
    const assignedConflict = getClassTeacherConflict(t, activeClass, activeWorkspaceSection);
    if (assignedConflict) {
      addToast(
        'error',
        'Already Assigned as Class Teacher',
        `${teacherFullName} is already assigned as Class Teacher for ${assignedConflict.className} - Section ${assignedConflict.section}. A teacher can only be Class Teacher for one class/section.`
      );
      return;
    }

    const updatedTeachers = {
      ...details,
      [activeWorkspaceSection]: teacherFullName,
      [cleanSec]: teacherFullName,
      [`Section ${cleanSec}`]: teacherFullName
    };

    try {
      const teacherSubjects = [
        t.primarySubject,
        t.secondarySubject,
        t.department,
        t.designation,
        ...(t.assignedSubjects || [])
      ].filter(Boolean) as string[];

      const matchedSubject = (activeClass.subjects || []).find(subName => 
        teacherSubjects.some(tSub => 
          subName.toLowerCase().includes(tSub.toLowerCase()) || 
          tSub.toLowerCase().includes(subName.toLowerCase())
        )
      ) || (activeClass.subjects && activeClass.subjects.length > 0 ? activeClass.subjects[0] : undefined);

      await assignTeacherApi(activeClass.id, activeWorkspaceSection, {
        teacher_id: t.id || t.empId || teacherId,
        role: "Class Teacher",
        ...(matchedSubject ? { subject_name: matchedSubject } : {})
      });
      await updateAcademicClass(activeClass.id, { sectionTeachers: updatedTeachers } as any);

      // Keep local teacherAssignments Class Teacher role entry in sync immediately
      const existingCTEntries = findCurrentSectionCTAssignments();
      if (existingCTEntries.length > 0) {
        updateTeacherAssignment(existingCTEntries[0].id, {
          teacherId: t.id,
          teacherName: teacherFullName,
          className: activeClass.name,
          section: cleanSec,
          role: 'Class Teacher',
          status: 'Active'
        } as any);
        existingCTEntries.slice(1).forEach(extra => {
          if (extra.id) deleteTeacherAssignment(extra.id);
        });
      } else {
        addTeacherAssignment({
          academicYear: (activeClass as any).academicYear || selectedAcademicYear || defaultAcademicYear || '',
          branch: (activeClass as any).branch || defaultCampus,
          className: activeClass.name,
          section: cleanSec,
          subject: '',
          teacherId: t.id,
          teacherName: teacherFullName,
          role: 'Class Teacher',
          status: 'Active'
        } as any);
      }

      await fetchAcademicClasses();

      // Auto-assign subject if class teacher is assigned and has a teaching subject
      const autoAssignedSubjects: string[] = [];
      if (t) {
        const teacherSubjects = [
          t.primarySubject,
          t.secondarySubject,
          t.department,
          t.designation,
          ...(t.assignedSubjects || [])
        ].filter(Boolean) as string[];

        const targetSubjects = (activeClass.subjects || []).filter(subName => 
          teacherSubjects.some(tSub => 
            subName.toLowerCase().includes(tSub.toLowerCase()) || 
            tSub.toLowerCase().includes(subName.toLowerCase())
          )
        );

        targetSubjects.forEach(targetSubject => {
          const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');
          const exist = teacherAssignments.find(ta => 
            norm(ta.className) === norm(activeClass.name) && 
            norm(ta.section) === norm(activeWorkspaceSection) && 
            norm(ta.subject) === norm(targetSubject)
          );

          if (exist) {
            updateTeacherAssignment(exist.id, { 
              teacherId: t.id, 
              teacherName: teacherFullName,
              className: activeClass.name,
              section: activeWorkspaceSection,
              subject: targetSubject
            });
          } else {
            addTeacherAssignment({
              academicYear: (activeClass as any).academicYear || selectedAcademicYear || defaultAcademicYear || '',
              branch: (activeClass as any).branch || defaultCampus,
              className: activeClass.name,
              section: activeWorkspaceSection,
              subject: targetSubject,
              teacherId: t.id,
              teacherName: teacherFullName,
              status: 'Active'
            });
          }
          autoAssignedSubjects.push(targetSubject);
        });
      }

      const subjectsMsg = autoAssignedSubjects.length > 0
        ? ` and auto-assigned to teach: ${autoAssignedSubjects.join(', ')}`
        : '';

      addToast('success', 'Class Teacher Assigned', `Assigned ${teacherFullName} as Class Teacher for Section ${activeWorkspaceSection}${subjectsMsg}.`);
    } catch (err: any) {
      console.error('Failed to assign class teacher:', err);
      addToast('error', 'Error', err.message || 'Failed to assign class teacher.');
    }
  };

  const handleAssignSubjectTeacher = async (subjectName: string, teacherId: string) => {
    if (!activeClass || !activeWorkspaceSection) return;
    const t = teachersList.find(s => s.id === teacherId);
    if (!t) return;
    const teacherFullName = t.name || `${t.firstName} ${t.lastName}`;
    const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');

    const exist = teacherAssignments.find(ta => 
      norm(ta.className) === norm(activeClass.name) && 
      norm(ta.section) === norm(activeWorkspaceSection) && 
      norm(ta.subject) === norm(subjectName)
    );

    if (exist) {
      updateTeacherAssignment(exist.id, { 
        teacherId: t.id, 
        teacherName: teacherFullName,
        className: activeClass.name,
        section: activeWorkspaceSection,
        subject: subjectName
      });
    } else {
      addTeacherAssignment({
        academicYear: (activeClass as any).academicYear || selectedAcademicYear || defaultAcademicYear || '',
        branch: (activeClass as any).branch || defaultCampus,
        className: activeClass.name,
        section: activeWorkspaceSection,
        subject: subjectName,
        teacherId: t.id,
        teacherName: teacherFullName,
        status: 'Active'
      });
    }
    addToast('success', 'Subject Teacher Mapped', `Mapped ${teacherFullName} to ${subjectName} in Section ${activeWorkspaceSection}`);

    try {
      await assignTeacherApi(activeClass.id, activeWorkspaceSection, {
        teacher_id: t.id || t.empId || teacherId,
        role: "Subject Teacher",
        subject_name: subjectName
      });
      await fetchAcademicClasses();
    } catch (err: any) {
      console.warn('Subject teacher API sync error:', err);
    }
  };

  const handleRemoveSubjectTeacher = (subjectName: string) => {
    if (!activeClass || !activeWorkspaceSection) return;
    verifySafetyLock(() => {
      const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');
      const exist = teacherAssignments.find(ta => 
        norm(ta.className) === norm(activeClass.name) && 
        norm(ta.section) === norm(activeWorkspaceSection) && 
        norm(ta.subject) === norm(subjectName)
      );

      if (exist) {
        deleteTeacherAssignment(exist.id);
        addToast('error', 'Teacher assignment removed');
      }

      const targetSub = (subjects || []).find(s => norm(s.name) === norm(subjectName));
      const subId = (exist as any)?.subjectId || targetSub?.id;
      if (subId) {
        const numericSubId = typeof subId === 'string' && subId.startsWith('SUB-') ? subId.replace(/^SUB-/i, '') : subId;
        unassignTeacherApi(activeClass.id, activeWorkspaceSection, numericSubId)
          .then(() => fetchAcademicClasses())
          .catch(() => {});
      }
    });
  };

  // Calculate teacher workloads dynamically based on assigned class/sections
  const activeTeachersWorkload = useMemo(() => {
    const loads: Record<string, { subjects: string[]; classes: string[]; periods: number }> = {};
    
    teacherAssignments.forEach(ta => {
      const sub = subjects.find(s => s.name === ta.subject);
      const periods = sub?.weeklyPeriodCount || 4;
      const tName = ta.teacherName;
      if (tName) {
        if (!loads[tName]) {
          loads[tName] = { subjects: [], classes: [], periods: 0 };
        }
        if (!loads[tName].subjects.includes(ta.subject)) {
          loads[tName].subjects.push(ta.subject);
        }
        const clSec = `${ta.className} ${ta.section}`;
        if (!loads[tName].classes.includes(clSec)) {
          loads[tName].classes.push(clSec);
        }
        loads[tName].periods += periods;
      }
    });

    return loads;
  }, [teacherAssignments, subjects]);

  // -------------------------------------------------------------
  // STUDENT SECTION ALLOCATION HANDLERS
  // -------------------------------------------------------------
  const handleSelectStudentForAlloc = (studId: string) => {
    if (selectedStudentsForAllocation.includes(studId)) {
      setSelectedStudentsForAllocation(selectedStudentsForAllocation.filter(id => id !== studId));
    } else {
      setSelectedStudentsForAllocation([...selectedStudentsForAllocation, studId]);
    }
  };

  const handleAllocateStudents = () => {
    if (!activeClass || !activeWorkspaceSection || selectedStudentsForAllocation.length === 0) return;
    const cleanActiveSec = (activeWorkspaceSection || '').replace(/^Section\s*/i, '').trim();
    
    // Check capacity constraints
    const details = (activeClass as any).sectionDetails?.[cleanActiveSec] || {};
    const cap = details.capacity ? Number(details.capacity) : 40;
    const currentCount = students.filter(s =>
      (s.className === activeClass.name || isNameEquivalent(s.className || '', activeClass.name)) &&
      (s.section || '').replace(/^Section\s*/i, '').trim() === cleanActiveSec &&
      !selectedStudentsForAllocation.includes(s.id)
    ).length;
    
    if (cap > 0 && currentCount + selectedStudentsForAllocation.length > cap) {
      addToast('warning', 'Capacity Exceeded', `Cannot allocate ${selectedStudentsForAllocation.length} students. Section seat limit is ${cap}.`);
      return;
    }

    let nextRoll = currentCount + 1;
    const allocPromises = selectedStudentsForAllocation.map(id => {
      const roll = `R-${nextRoll++}`;
      updateStudent(id, {
        section: cleanActiveSec,
        rollNo: roll
      } as any);
      return allocateStudentApi(id, {
        section_letter: cleanActiveSec,
        roll_no: roll
      }).catch(err => console.warn('Allocate student notice:', err));
    });

    Promise.all(allocPromises).then(() => {
      if (typeof fetchStudents === 'function') {
        fetchStudents();
      }
    });

    addToast('success', 'Allocation complete', `Assigned ${selectedStudentsForAllocation.length} students to Section ${cleanActiveSec}`);
    setSelectedStudentsForAllocation([]);
  };

  const handleRemoveStudentFromSection = (studId: string) => {
    updateStudent(studId, {
      section: '',
      rollNo: ''
    } as any);
    allocateStudentApi(studId, { section_letter: 'Unassigned', roll_no: '' })
      .then(() => {
        if (typeof fetchStudents === 'function') {
          fetchStudents();
        }
      })
      .catch(err => console.warn('Unassign student notice:', err));
    addToast('success', 'Student De-allocated', 'Student unassigned from section successfully.');
  };

  const handleChangeStudentSection = (studId: string, destSec: string) => {
    if (!activeClass) return;
    const rawClean = (destSec || '').replace(/^Section\s*/i, '').trim();
    const cleanDestSec = (!rawClean || rawClean.toLowerCase() === 'unassigned') ? '' : rawClean;
    const destCount = cleanDestSec ? students.filter(s =>
      (s.className === activeClass.name || isNameEquivalent(s.className || '', activeClass.name)) &&
      (s.section || '').replace(/^Section\s*/i, '').trim() === cleanDestSec &&
      s.id !== studId
    ).length : 0;

    const newRoll = cleanDestSec ? `R-${destCount + 1}` : '';

    // Immediately update local student state so the UI reflects the change with zero lag
    updateStudent(studId, {
      section: cleanDestSec ? cleanDestSec : 'Unassigned',
      rollNo: newRoll
    } as any);

    addToast('success', 'Student Transferred', cleanDestSec ? `Moved student to Section ${cleanDestSec}` : 'Student unassigned successfully');

    // Call allocateStudentApi in the background to persist to backend and sync with database
    allocateStudentApi(studId, {
      section_letter: cleanDestSec || 'Unassigned',
      roll_no: newRoll
    }).then(() => {
      if (typeof fetchStudents === 'function') {
        fetchStudents();
      }
    }).catch(err => {
      console.warn('Backend allocation notice:', err);
    });
  };

  const handleUpdateRollNumber = (studId: string, newRoll: string) => {
    updateStudent(studId, { rollNo: newRoll } as any);
    addToast('success', 'Roll Number Saved');
  };

  // Auto Allocate Students evenly among sections
  const handleAutoAllocate = () => {
    if (!activeClass) return;
    const activeSecs = activeClass.sections
      .map(s => s.replace(/^Section\s*/i, '').trim())
      .filter(s => s && s.toLowerCase() !== 'unassigned' && s.toLowerCase() !== 'none');
    if (activeSecs.length === 0) {
      addToast('warning', 'No Sections', 'Please configure class sections first.');
      return;
    }

    const unassigned = unassignedStudentsInClass;
    if (unassigned.length === 0) {
      addToast('info', 'All Allocated', 'There are no unassigned students left.');
      return;
    }

    // Immediately allocate in local state
    let secIdx = 0;
    unassigned.forEach(stud => {
      const targetSec = activeSecs[secIdx % activeSecs.length];
      const details = (activeClass as any).sectionDetails?.[targetSec] || {};
      const cap = details.capacity ? Number(details.capacity) : 40;
      const count = students.filter(s =>
        (s.className === activeClass.name || isNameEquivalent(s.className || '', activeClass.name)) &&
        (s.section || '').replace(/^Section\s*/i, '').trim() === targetSec
      ).length;
      
      if (cap <= 0 || count < cap) {
        const roll = `R-${count + 1}`;
        updateStudent(stud.id, {
          section: targetSec,
          rollNo: roll
        } as any);
        allocateStudentApi(stud.id, { section_letter: targetSec, roll_no: roll }).catch(() => {});
      }
      secIdx++;
    });

    addToast('success', 'Auto-allocated Students', `Allocated ${unassigned.length} unassigned student(s) evenly across sections based on lowest section strength, capacity limits, and sequential roll numbers.`);
    autoAllocateApi(activeClass.id)
      .then(() => {
        if (typeof fetchStudents === 'function') {
          fetchStudents();
        }
      })
      .catch(() => {});
  };

  // Auto Generate Roll Numbers sequentially
  const handleAutoGenerateRolls = () => {
    if (!activeClass || !activeWorkspaceSection) return;
    const roster = activeSectionStudents;
    roster.forEach((stud, idx) => {
      updateStudent(stud.id, {
        rollNo: `R-${idx + 1}`
      } as any);
    });
    addToast('success', 'Roll Numbers Generated', `Sequenced ${roster.length} roll numbers.`);
  };

  return (
    <div className="space-y-6 animate-in fade-in pb-12 text-slate-900 dark:text-slate-101 text-left">
      
      <div className="min-h-[65vh]">

        {/* -------------------------------------------------------------
            MODULE: CLASSES DIRECTORY & COCKPIT WORKSPACE
            ------------------------------------------------------------- */}
        <div className="space-y-6">
          {activeClass ? (
            // Selected class cockpit workspace tabs
            <div className="space-y-3.5 animate-in fade-in">
              
              {/* Cockpit header */}
              <div className="flex items-center gap-3">
                <button
                  onClick={() => {
                    setSelectedClassId('');
                    setClassWorkspaceTab('overview');
                    window.scrollTo({ top: 0, behavior: 'instant' });
                    document.documentElement.scrollTop = 0;
                    document.body.scrollTop = 0;
                  }}
                  className="p-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shadow-sm cursor-pointer shrink-0"
                  title="Back to Directory"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <School className="w-6 h-6 text-sky-600 dark:text-sky-400" />
                    <span>{activeClass.name} Configuration</span>
                  </h2>
                </div>
              </div>

              {/* Workspace tab navigation bar */}
              <div className="glass-card p-1.5 rounded-2xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {[
                  { id: 'overview', label: 'Overview', icon: BarChart2 },
                  { id: 'sections', label: 'Sections', icon: Layers },
                  { id: 'subjects', label: 'Subjects', icon: BookOpen },
                  { id: 'teachers', label: 'Teachers', icon: Users },
                  { id: 'students', label: 'Students', icon: UserPlus }
                ].map(tab => {
                  const Icon = tab.icon;
                  const isSelected = classWorkspaceTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setClassWorkspaceTab(tab.id as any)}
                      className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                        isSelected 
                          ? 'bg-sky-600 text-white shadow-md shadow-sky-500/20 font-extrabold' 
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-sky-500'}`} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* WORKSPACE TAB RENDERING */}
              <div className="min-h-[450px]">
                {classWorkspaceTab === 'overview' && (
                  <div className="space-y-6 animate-in fade-in text-left">
                    {/* KPI cards */}
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 items-stretch">
                      <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 transition-all">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Students</span>
                        <span className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">{activeClassStudents.length}</span>
                      </div>
                      <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 transition-all">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Sections</span>
                        <span className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">{(activeClass.sections || []).filter(isValidSection).length}</span>
                      </div>
                      <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 transition-all">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Teachers</span>
                        <span className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                          {new Set(teacherAssignments.filter(ta => ta.className === activeClass.name).map(ta => ta.teacherName)).size || 0}
                        </span>
                      </div>
                      <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 transition-all">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Subjects</span>
                        <span className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">{(activeClass.subjects || []).length}</span>
                      </div>
                      <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 transition-all">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Capacity</span>
                        <span className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                          {sectionKPIs?.totalCapacity ?? 40}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch font-bold">
                      {/* Class Teacher detail */}
                      <div className="lg:col-span-3 p-5 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs space-y-4 flex flex-col justify-between">
                        <div>
                          <h4 className="font-black text-slate-900 dark:text-white text-xs uppercase tracking-wider mb-3">Class Teacher</h4>
                          <div className="space-y-2">
                            {(activeClass.sections || []).filter(isValidSection).map(sec => {
                              const cleanSec = normalizeSectionLetter(sec);
                              const details = (activeClass as any).sectionTeachers || {};
                              const rawClassTeacher = details[cleanSec] || details[sec] || details[`Section ${cleanSec}`] || 'Not Assigned';
                              const isAssigned = Boolean(rawClassTeacher && rawClassTeacher !== 'Not Assigned' && rawClassTeacher !== 'Unassigned');
                              const classTeacher = isAssigned ? formatTeacherDisplayName(rawClassTeacher) : 'Not Assigned';
                              return (
                                <div key={cleanSec} className="flex justify-between items-center text-xs p-2.5 bg-slate-50/90 dark:bg-slate-950 rounded-xl border border-slate-200/60 dark:border-slate-800 gap-2">
                                  <span className="font-bold text-slate-900 dark:text-white shrink-0 whitespace-nowrap">Section {cleanSec}:</span>
                                  <span className={!isAssigned ? 'text-rose-500 font-semibold truncate text-right' : 'text-slate-500 dark:text-slate-400 font-medium truncate text-right'} title={isAssigned ? classTeacher : undefined}>{classTeacher}</span>
                                </div>
                              );
                            })}
                            {(activeClass.sections || []).filter(isValidSection).length === 0 && (
                              <p className="text-slate-400 italic text-xs text-center py-2">No sections configured.</p>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Quick Actions Panel - Modern Enterprise Design with expanded width & clean single-line actions */}
                      <div className="lg:col-span-6 p-5 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs space-y-4 flex flex-col justify-between">
                        <div>
                          <h4 className="font-black text-slate-900 dark:text-white text-xs uppercase tracking-wider mb-3">Quick Actions</h4>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <button 
                              onClick={() => setClassWorkspaceTab('sections')} 
                              className="group px-3.5 py-3 rounded-xl bg-slate-50/80 hover:bg-brand-50/60 dark:bg-slate-800/60 dark:hover:bg-brand-950/30 border border-slate-200/70 hover:border-brand-400 dark:border-slate-700/60 dark:hover:border-brand-500 transition-all flex items-center justify-between gap-3 text-left cursor-pointer hover:shadow-2xs active:scale-[0.98]"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 pr-1">
                                <div className="p-1.5 rounded-lg bg-brand-100/70 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 shrink-0">
                                  <Layers className="w-4 h-4" />
                                </div>
                                <span className="text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">Add Section</span>
                              </div>
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-0.5 transition-all shrink-0 ml-3" />
                            </button>

                            <button 
                              onClick={() => setClassWorkspaceTab('subjects')} 
                              className="group px-3.5 py-3 rounded-xl bg-slate-50/80 hover:bg-brand-50/60 dark:bg-slate-800/60 dark:hover:bg-brand-950/30 border border-slate-200/70 hover:border-brand-400 dark:border-slate-700/60 dark:hover:border-brand-500 transition-all flex items-center justify-between gap-3 text-left cursor-pointer hover:shadow-2xs active:scale-[0.98]"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 pr-1">
                                <div className="p-1.5 rounded-lg bg-blue-100/70 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 shrink-0">
                                  <BookOpen className="w-4 h-4" />
                                </div>
                                <span className="text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">Assign Subject</span>
                              </div>
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-0.5 transition-all shrink-0 ml-3" />
                            </button>

                            <button 
                              onClick={() => setClassWorkspaceTab('teachers')} 
                              className="group px-3.5 py-3 rounded-xl bg-slate-50/80 hover:bg-brand-50/60 dark:bg-slate-800/60 dark:hover:bg-brand-950/30 border border-slate-200/70 hover:border-brand-400 dark:border-slate-700/60 dark:hover:border-brand-500 transition-all flex items-center justify-between gap-3 text-left cursor-pointer hover:shadow-2xs active:scale-[0.98]"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 pr-1">
                                <div className="p-1.5 rounded-lg bg-emerald-100/70 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 shrink-0">
                                  <UserCheck className="w-4 h-4" />
                                </div>
                                <span className="text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">Assign Teacher</span>
                              </div>
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-0.5 transition-all shrink-0 ml-3" />
                            </button>

                            <button 
                              onClick={() => setClassWorkspaceTab('students')} 
                              className="group px-3.5 py-3 rounded-xl bg-slate-50/80 hover:bg-brand-50/60 dark:bg-slate-800/60 dark:hover:bg-brand-950/30 border border-slate-200/70 hover:border-brand-400 dark:border-slate-700/60 dark:hover:border-brand-500 transition-all flex items-center justify-between gap-3 text-left cursor-pointer hover:shadow-2xs active:scale-[0.98]"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 pr-1">
                                <div className="p-1.5 rounded-lg bg-purple-100/70 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 shrink-0">
                                  <UserPlus className="w-4 h-4" />
                                </div>
                                <span className="text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">Allocate Students</span>
                              </div>
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-0.5 transition-all shrink-0 ml-3" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Configuration Checklist status */}
                      <div className="lg:col-span-3 p-5 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs space-y-4 flex flex-col justify-between">
                        <div>
                          <h4 className="font-black text-slate-900 dark:text-white text-xs uppercase tracking-wider mb-3">Setup Checklist</h4>
                          <div className="space-y-2 text-xs">
                            <div className="flex justify-between items-center p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800">
                              <span className="font-bold text-slate-900 dark:text-white">Sections created:</span>
                              <span className={(activeClass.sections || []).filter(isValidSection).length > 0 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-500 font-semibold'}>{(activeClass.sections || []).filter(isValidSection).length > 0 ? '✔ Yes' : '✖ No'}</span>
                            </div>
                            <div className="flex justify-between items-center p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800">
                              <span className="font-bold text-slate-900 dark:text-white">Subjects mapped:</span>
                              <span className={(activeClass.subjects || []).length > 0 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-500 font-semibold'}>{(activeClass.subjects || []).length > 0 ? '✔ Yes' : '✖ No'}</span>
                            </div>
                            <div className="flex justify-between items-center p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800">
                              <span className="font-bold text-slate-900 dark:text-white">Class Teachers:</span>
                              <span className={activeClassProgress?.hasAllClassTeachers ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-500 font-semibold'}>{activeClassProgress?.hasAllClassTeachers ? '✔ Assigned' : '✖ Missing'}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* COCKPIT TAB: SECTIONS DETAILS */}
                {classWorkspaceTab === 'sections' && (
                  <div className="space-y-6 animate-in fade-in">
                    {/* Dashboard KPIs */}
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 items-stretch">
                      <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 transition-all text-left">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Total Sections</span>
                        <span className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">{sectionKPIs?.totalSections ?? 0}</span>
                      </div>
                      <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 transition-all text-left">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Active Sections</span>
                        <span className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tracking-tight">{sectionKPIs?.activeSections ?? 0}</span>
                      </div>
                      <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 transition-all text-left">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Total Capacity</span>
                        <span className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">{sectionKPIs?.totalCapacity ?? 0}</span>
                      </div>
                      <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 transition-all text-left">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Occupied Seats</span>
                        <span className="text-lg font-extrabold text-sky-600 dark:text-sky-400 tracking-tight">{sectionKPIs?.occupiedSeats ?? 0}</span>
                      </div>
                      <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 transition-all text-left">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Remaining Seats</span>
                        <span className="text-lg font-extrabold text-amber-500 dark:text-amber-400 tracking-tight">{sectionKPIs?.remainingSeats ?? 0}</span>
                      </div>
                      <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 transition-all text-left">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Avg Occupancy</span>
                        <span className="text-lg font-extrabold text-sky-600 dark:text-sky-400 tracking-tight">{sectionKPIs?.averageOccupancy ?? 0}%</span>
                      </div>
                    </div>

                    {/* Filter & Search actions bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-808 text-xs font-bold">
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            placeholder="Search Section..."
                            value={sectionSearchText}
                            onChange={e => setSectionSearchText(e.target.value)}
                            className="pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-xs w-40"
                          />
                        </div>
                      </div>

                      <div className="flex gap-2">
                        {canCreateClass && (
                          <>
                            <button
                              onClick={handleOpenBulkAddModal}
                              className="px-3 py-1.5 bg-slate-100 dark:bg-slate-805 hover:bg-slate-202 text-slate-700 dark:text-slate-200 rounded-xl flex items-center gap-1 border border-slate-200"
                            >
                              <Clipboard className="w-3.5 h-3.5" /> Bulk Add Sections
                            </button>
                            <button
                              onClick={handleOpenAddSection}
                              className="px-3.5 py-1.5 bg-sky-600 hover:bg-sky-505 text-white rounded-xl shadow flex items-center gap-1.5"
                            >
                              <Plus className="w-4 h-4" /> Add Section
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Bulk actions panel */}
                    {selectedSections.length > 0 && (canDeleteClass || canArchiveClass || canEditClass) && (
                      <div className="p-3 bg-sky-50/50 dark:bg-sky-955/20 border border-sky-100 dark:border-sky-900 rounded-2xl flex items-center justify-between text-xs font-bold gap-3">
                        <span>Selected: {selectedSections.length} sections</span>
                        <div className="flex gap-2 items-center flex-wrap">
                          {canDeleteClass && <button onClick={handleBulkDelete} className="px-3 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg border border-rose-250 transition-colors">Delete Selected</button>}
                          {canArchiveClass && <button onClick={handleBulkArchive} className="px-3 py-1 bg-slate-105 hover:bg-slate-200 text-slate-705 dark:text-slate-200 rounded-lg border border-slate-250 transition-colors">Archive Selected</button>}
                          <div className="h-4 w-px bg-slate-200 dark:bg-slate-808 mx-1" />

                          <select
                            onChange={e => {
                              if (e.target.value) handleBulkUpdateCapacity(parseInt(e.target.value));
                            }}
                            className="p-1 rounded bg-white dark:bg-slate-808 border border-slate-200 text-[11px]"
                          >
                            <option value="">Bulk Update Capacity...</option>
                            <option value="30">30 Seats</option>
                            <option value="40">40 Seats</option>
                            <option value="50">50 Seats</option>
                            <option value="60">60 Seats</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Sections Cards Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                      {filteredSectionsList.length === 0 ? (
                        <div className="col-span-full py-12 px-4 text-center bg-slate-50/50 dark:bg-slate-900/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                          <div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 flex items-center justify-center">
                            <Layers className="w-6 h-6" />
                          </div>
                          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">No Sections Found</h3>
                          <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                            {sectionSearchText || sectionFilterStatus || sectionFilterCapacity
                              ? "No sections match your active search or filter criteria."
                              : "No sections are currently configured for this class. Click '+ Add Section' to configure one."}
                          </p>
                          {!sectionSearchText && !sectionFilterStatus && !sectionFilterCapacity && (
                            <button
                              onClick={handleOpenAddSection}
                              className="btn-glass-primary mt-4 px-4 py-2 text-white text-xs font-bold rounded-xl shadow inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Plus className="w-4 h-4" /> Add Section
                            </button>
                          )}
                        </div>
                      ) : (
                        filteredSectionsList.map(sec => {
                          const cleanSec = normalizeSectionLetter(sec);
                          const details = (activeClass as any).sectionDetails || {};
                          const detail = details[cleanSec] || details[sec] || details[`Section ${cleanSec}`] || {};
                          const cap = Number(detail.capacity) || 40;
                          const assigned = students.filter(s => s.className === activeClass.name && normalizeSectionLetter(s.section) === cleanSec).length;
                          const free = Math.max(0, cap - assigned);
                          const percent = Math.min(100, Math.round((assigned / (cap || 1)) * 100));

                          const isSelected = selectedSections.includes(cleanSec) || selectedSections.includes(sec);
                          const status = detail.status || 'Active';
                          const teachers = (activeClass as any).sectionTeachers || {};
                          const rawClassTeacher = teachers[cleanSec] || teachers[sec] || teachers[`Section ${cleanSec}`] || 'Unassigned';
                          const isCtAssigned = Boolean(rawClassTeacher && rawClassTeacher !== 'Unassigned' && rawClassTeacher !== 'Not Assigned');
                          const classTeacher = isCtAssigned ? formatTeacherDisplayName(rawClassTeacher) : 'Unassigned';
                          const roomNo = detail.roomNo || 'Unassigned';

                          return (
                            <div 
                              key={cleanSec} 
                              className={`p-5 rounded-2xl border text-left flex flex-col justify-between space-y-4 relative transition-all ${
                                status === 'Archived' 
                                  ? 'opacity-60 bg-slate-50/50 dark:bg-slate-905/30 border-brand-400 dark:border-brand-800'
                                  : isSelected 
                                    ? 'border-brand-500 bg-sky-50/20 dark:bg-sky-955/10 shadow-md'
                                    : 'border-brand-400 dark:border-brand-800 bg-white dark:bg-slate-900 hover:border-brand-500 hover:shadow'
                              }`}
                            >
                              {/* Selection checkbox */}
                              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                                <div className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => {
                                      if (isSelected) setSelectedSections(selectedSections.filter(s => normalizeSectionLetter(s) !== cleanSec));
                                      else setSelectedSections([...selectedSections, cleanSec]);
                                    }}
                                    className="rounded border-slate-300 text-sky-600 dark:bg-slate-855"
                                  />
                                  <span className="text-base font-black text-slate-850 dark:text-white">Section {cleanSec}</span>
                                </div>
                                <Badge variant={status === 'Active' ? 'success' : status === 'Archived' ? 'danger' : 'warning'}>
                                  {status}
                                </Badge>
                              </div>

                              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-355 font-bold">
                                <div className="flex justify-between"><span className="text-slate-455">Current Enrolled:</span> <span>{assigned} Students</span></div>
                                <div className="flex justify-between"><span className="text-slate-455">Seats Remaining:</span> <span className="text-sky-600">{free} / {cap} Seats</span></div>
                                <div className="flex justify-between"><span className="text-slate-455">Room Number:</span> <span className="text-slate-800 dark:text-white">{roomNo}</span></div>
                                <div className="flex justify-between items-center gap-2"><span className="text-slate-455 shrink-0">Class Teacher:</span> <span className="text-slate-800 dark:text-white truncate text-right" title={isCtAssigned ? classTeacher : undefined}>{classTeacher}</span></div>
                              </div>

                              {/* Progress occupancy bar */}
                              <div className="space-y-1 pt-1.5 font-bold">
                                <div className="flex justify-between items-baseline text-[10px] text-slate-450 uppercase font-mono">
                                    <span>Occupancy Rate</span>
                                    <span className={percent > 95 ? 'text-rose-500' : percent > 80 ? 'text-amber-500' : 'text-emerald-500'}>{percent}%</span>
                                </div>
                                <div className="h-2 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden p-0.5 flex">
                                  <div 
                                    className={`h-full rounded-full transition-all ${
                                      percent > 95 ? 'bg-rose-500' : percent > 80 ? 'bg-amber-500' : 'bg-emerald-500'
                                    }`} 
                                    style={{ width: `${percent}%` }}
                                  />
                                </div>
                              </div>

                              {/* Quick actions controls */}
                              <div className="flex justify-end items-center gap-1.5 text-xs font-bold pt-1">
                                {status !== 'Archived' ? (
                                  <>
                                    {canEditClass && (
                                      <button 
                                        onClick={() => handleOpenEditSection(cleanSec)} 
                                        className="p-1.5 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-950/40 text-slate-400 hover:text-sky-600 transition-colors"
                                        title="Edit Section Setup"
                                      >
                                        <Edit className="w-4 h-4" />
                                      </button>
                                    )}
                                    {canDeleteClass && (
                                      <button 
                                        onClick={() => triggerDeleteSectionCheck(cleanSec)} 
                                        className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-600 transition-colors"
                                        title="Delete Section"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    )}
                                  </>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] text-slate-400 uppercase">Read Only</span>
                                    {canArchiveClass && <button onClick={() => handleRestoreSection(cleanSec)} className="text-emerald-600 hover:underline">Restore Active</button>}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* COCKPIT TAB: SUBJECTS MAPPING */}
                {classWorkspaceTab === 'subjects' && (() => {
                  const mappedSubjectsList = subjects.filter(sub => (activeClass.subjects || []).includes(sub.name));
                  const mappedCount = mappedSubjectsList.length;
                  const filteredSubjects = subjects.filter(sub => {
                    const q = subjectSearchQuery.toLowerCase();
                    return sub.name.toLowerCase().includes(q) ||
                           (sub.code || sub.subjectId || '').toLowerCase().includes(q) ||
                           (sub.department || '').toLowerCase().includes(q);
                  });

                  return (
                    <div className="p-6 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs space-y-6 text-left animate-in fade-in">
                      {/* Header bar inside container */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                        <div>
                          <h4 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                            <BookOpen className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                            <span>Subject Allocation</span>
                          </h4>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                          <div className="relative">
                            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                              type="text"
                              placeholder="Search subjects..."
                              value={subjectSearchQuery}
                              onChange={e => setSubjectSearchQuery(e.target.value)}
                              className="w-full sm:w-56 pl-9 pr-8 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/50 shadow-xs"
                            />
                            {subjectSearchQuery && (
                              <button
                                onClick={() => setSubjectSearchQuery('')}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-white"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <span className="px-3 py-1.5 rounded-xl text-xs font-black bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300 border border-sky-200/60 dark:border-sky-800 shrink-0">
                            {mappedCount} Subjects Allocated
                          </span>
                          <button
                            type="button"
                            onClick={() => onTabChange?.('subjects')}
                            className="px-3 py-1.5 rounded-xl text-xs font-black bg-sky-600 hover:bg-sky-500 text-white transition flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add Subject
                          </button>
                        </div>
                      </div>

                      {/* Subject Cards Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                        {filteredSubjects.length === 0 ? (
                          <div className="col-span-full py-8 text-center text-slate-400 font-bold text-xs">
                            No subjects match your search.
                          </div>
                        ) : (
                          filteredSubjects.map(sub => {
                          const isMapped = (activeClass.subjects || []).includes(sub.name);
                          const subCode = sub.code || sub.subjectId;
                          const deptName = sub.department || 'General Academics';

                          return (
                            <div 
                              key={sub.id} 
                              onClick={() => handleToggleSubjectMapping(sub.name)}
                              className={`p-4 rounded-2xl border text-left cursor-pointer transition-all duration-200 flex flex-col justify-between space-y-3 relative group ${
                                isMapped 
                                  ? 'border-brand-500 bg-sky-50/40 dark:bg-sky-950/20 shadow-xs hover:border-brand-600' 
                                  : 'border-brand-400 dark:border-brand-800 hover:border-brand-500 bg-white dark:bg-slate-900'
                              }`}
                            >
                              {/* Top row: Subject name + label/badge next to it + check icon */}
                              <div className="flex items-start justify-between gap-2">
                                <div className="space-y-1 min-w-0 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-black text-slate-900 dark:text-white">
                                      {sub.name}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700">
                                      {subCode}
                                    </span>
                                  </div>
                                </div>
                                <div className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-all ${
                                  isMapped ? 'bg-sky-600 border-sky-600 text-white shadow-xs' : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                                }`}>
                                  {isMapped && <Check className="w-3 h-3 stroke-[3]" />}
                                </div>
                              </div>

                              {/* Periods Selector (only visible when mapped) */}
                              {isMapped && (
                                <div 
                                  className="flex items-center justify-between bg-white dark:bg-slate-950 p-2 rounded-xl border border-slate-100 dark:border-slate-800 shadow-3xs"
                                  onClick={e => e.stopPropagation()}
                                >
                                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Periods/Week:</span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const current = activeClass.weeklyPeriods?.[sub.name] ?? 5;
                                        handleUpdateSubjectPeriods(sub.name, Math.max(1, current - 1));
                                      }}
                                      className="w-5 h-5 flex items-center justify-center rounded bg-slate-105 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-750 dark:text-slate-200 text-xs font-black transition-colors cursor-pointer"
                                    >
                                      -
                                    </button>
                                    <span className="text-xs font-mono font-black text-brand-600 w-4 text-center">
                                      {activeClass.weeklyPeriods?.[sub.name] ?? 5}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const current = activeClass.weeklyPeriods?.[sub.name] ?? 5;
                                        handleUpdateSubjectPeriods(sub.name, Math.min(20, current + 1));
                                      }}
                                      className="w-5 h-5 flex items-center justify-center rounded bg-slate-105 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-750 dark:text-slate-200 text-xs font-black transition-colors cursor-pointer"
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* Bottom row: Department name in small size */}
                              <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[10px] font-bold">
                                <span className="text-slate-400 dark:text-slate-400 font-medium truncate block" title={deptName}>
                                  {deptName}
                                </span>
                              </div>
                            </div>
                          );
                        }))}
                      </div>
                    </div>
                  );
                })()}

                {/* COCKPIT TAB: TEACHERS ASSIGNMENT */}
                {classWorkspaceTab === 'teachers' && (() => {
                  const secTeachersMap = (activeClass as any).sectionTeachers || {};
                  const cleanActiveSec = normalizeSectionLetter(activeWorkspaceSection);
                  const currentSectionClassTeacherName =
                    secTeachersMap[activeWorkspaceSection] ||
                    secTeachersMap[cleanActiveSec] ||
                    secTeachersMap[`Section ${cleanActiveSec}`];

                  const selectedClassTeacher = teachersList.find(t => {
                    if (isMeaningfulTeacherValue(currentSectionClassTeacherName)) {
                      return matchesTeacherRef(t, currentSectionClassTeacherName, currentSectionClassTeacherName);
                    }
                    return false;
                  }) || teachersList.find(t => {
                    return teacherAssignments.some(ta => {
                      const roleLower = (ta.role || '').toLowerCase();
                      const isCT = roleLower.includes('class') || (ta as any).isClassTeacher === true;
                      return (
                        isCT &&
                        (ta.status || 'Active').toLowerCase() === 'active' &&
                        isNameEquivalent(ta.className || '', activeClass.name || '') &&
                        normalizeSectionLetter(ta.section || '').toLowerCase() === cleanActiveSec.toLowerCase() &&
                        matchesTeacherRef(t, ta.teacherId, ta.teacherName)
                      );
                    });
                  });

                  // Always keep the currently assigned teacher for this section visible in the trigger/dropdown;
                  // strictly exclude teachers assigned as Class Teacher in any other class or section.
                  const availableClassTeachers = teachersList.filter(t => {
                    if (selectedClassTeacher && String(t.id) === String(selectedClassTeacher.id)) {
                      return true;
                    }
                    return !getClassTeacherConflict(t, activeClass, activeWorkspaceSection);
                  });

                  const selectedClassTeacherConflict = selectedClassTeacher
                    ? getClassTeacherConflict(selectedClassTeacher, activeClass, activeWorkspaceSection)
                    : null;
                  const mappedSubjectsForClass = (activeClass.subjects || []).map((subName: string, index: number) => {
                    const master = subjects.find(s => s.name.toLowerCase() === subName.toLowerCase());
                    return master || {
                      id: `SUB-CLASS-${index}-${subName.replace(/\s+/g, '')}`,
                      name: subName,
                      code: subName.slice(0, 3).toUpperCase(),
                      department: 'General Academics',
                      status: 'Active'
                    };
                  });

                  return (
                    <div className="space-y-6 animate-in fade-in">
                      {/* Single Unified Container */}
                      <div className="p-5 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs space-y-4 text-left">
                        {/* Header bar inside container */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                          <div>
                            <h4 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                              <UserCheck className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                              <span>Teacher-Subject Allocation</span>
                            </h4>
                          </div>
                          <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-950 rounded-2xl border border-slate-200/50 dark:border-slate-800">
                            {(activeClass.sections || []).filter(isValidSection).map(sec => {
                              const cleanSec = normalizeSectionLetter(sec);
                              return (
                                <button
                                  key={cleanSec}
                                  onClick={() => setActiveWorkspaceSection(cleanSec)}
                                  className={`px-3 py-1.5 rounded-xl font-black text-[11px] transition-all cursor-pointer ${
                                    normalizeSectionLetter(activeWorkspaceSection) === cleanSec 
                                      ? 'bg-sky-600 text-white shadow-xs' 
                                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                  }`}
                                >
                                  Section {cleanSec}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Content Grid */}
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
                          {/* Left Column: Class Teacher */}
                          <div className="p-5 bg-slate-50/60 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800 rounded-2xl space-y-4 text-left">
                            <h5 className="font-extrabold text-slate-900 dark:text-white text-xs uppercase tracking-wider text-sky-600 dark:text-sky-400">Class Teacher</h5>
                            <div className="space-y-2">
                              <label className="block text-xs text-slate-500 font-bold">Class Teacher Selection</label>
                              <TeacherSearchDropdown
                                value={selectedClassTeacher?.id || (isMeaningfulTeacherValue(currentSectionClassTeacherName) ? formatTeacherDisplayName(currentSectionClassTeacherName) : '')}
                                onChange={handleAssignClassTeacher}
                                teachers={availableClassTeachers}
                                placeholder="Select Class Teacher..."
                                emptyMessage="All eligible teachers are already assigned as Class Teacher."
                              />
                              {selectedClassTeacherConflict && (
                                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[10.5px] font-bold text-amber-800 dark:text-amber-300 leading-snug">
                                  Also assigned as Class Teacher for {selectedClassTeacherConflict.className} - Section {selectedClassTeacherConflict.section}. Please unassign from one section.
                                </div>
                              )}
                            </div>

                            {/* Designation & Subject */}
                            {selectedClassTeacher && (() => {
                              const enrolledSubjects = (selectedClassTeacher.assignedSubjects && selectedClassTeacher.assignedSubjects.length > 0)
                                ? selectedClassTeacher.assignedSubjects
                                : [selectedClassTeacher.primarySubject, selectedClassTeacher.secondarySubject, selectedClassTeacher.specialization]
                                    .filter((s): s is string => Boolean(s && typeof s === 'string' && s.trim() !== ''));

                              const displaySubjects = enrolledSubjects.length > 0
                                ? enrolledSubjects.join(', ')
                                : (selectedClassTeacher.department && !['administration', 'general', 'academics'].includes(selectedClassTeacher.department.toLowerCase())
                                    ? selectedClassTeacher.department
                                    : 'None Assigned');

                              return (
                                <div className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl space-y-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                                  <div className="flex items-start justify-between gap-3">
                                    <span className="text-slate-400 shrink-0">Designation:</span>
                                    <span className="text-slate-900 dark:text-white font-extrabold text-right">
                                      {selectedClassTeacher.designation || 'Teacher'}
                                    </span>
                                  </div>
                                  <div className="flex items-start justify-between gap-3">
                                    <span className="text-slate-400 shrink-0">Subject:</span>
                                    <span className="text-slate-900 dark:text-white font-extrabold text-right break-words min-w-0 leading-snug">
                                      {displaySubjects}
                                    </span>
                                  </div>
                                </div>
                              );
                            })()}

                            <div className="p-3 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl text-[10px] text-slate-500 font-medium">
                              Only one active Class Teacher can be allocated per section. Teachers assigned in other classes or sections are automatically excluded.
                            </div>
                          </div>

                          {/* Right Column: Subject Teacher Allocation */}
                          <div className="lg:col-span-2 p-5 bg-slate-50/60 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800 rounded-2xl space-y-4 text-left">
                            <h5 className="font-extrabold text-slate-900 dark:text-white text-xs uppercase tracking-wider text-sky-600 dark:text-sky-400">Subject Teacher Allocation</h5>
                            
                            <div className="divide-y divide-slate-200/60 dark:divide-slate-800 space-y-2.5">
                              {mappedSubjectsForClass.length === 0 ? (
                                <div className="text-center py-8 px-4 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900/60 shadow-xs">
                                  <div className="w-10 h-10 mx-auto mb-3 bg-sky-50 dark:bg-sky-950/40 rounded-full flex items-center justify-center border border-sky-100 dark:border-sky-900/60 shadow-xs animate-pulse">
                                    <BookOpen className="w-4.5 h-4.5 text-sky-600 dark:text-sky-400" />
                                  </div>
                                  <p className="text-xs font-black text-slate-800 dark:text-white">No subjects mapped to this class</p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 max-w-sm mx-auto leading-relaxed">
                                    Please configure the academic subjects first by navigating to the <button onClick={() => setClassWorkspaceTab('subjects')} className="text-sky-600 dark:text-sky-400 underline font-black hover:text-sky-500 transition-colors">Subjects tab</button> page.
                                  </p>
                                </div>
                              ) : (
                                mappedSubjectsForClass.map(sub => {
                                  const subName = sub.name;
                                  const subCode = sub.code || (sub as any).subjectId;
                                  const deptName = sub.department || 'General Academics';
                                  const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');
                                  const mapping = teacherAssignments.find(ta => 
                                    norm(ta.className) === norm(activeClass.name) && 
                                    norm(ta.section) === norm(activeWorkspaceSection) && 
                                    (ta.subject?.toLowerCase() === subName?.toLowerCase() || norm(ta.subject) === norm(subName))
                                  );

                                  const assignedVal = mapping?.teacherId || mapping?.teacherName || '';

                                  // Filter teaching staff to those specific to this subject or department
                                  const eligibleSubjectTeachers = teachersList.filter(t => {
                                    const cleanSub = subName.toLowerCase().trim();
                                    const cleanDept = (deptName || '').toLowerCase().trim();

                                    // 1. Check assignedSubjects
                                    const hasAssigned = (t.assignedSubjects || []).some((s: string) => s.toLowerCase().trim() === cleanSub);
                                    if (hasAssigned) return true;

                                    // 2. Check primarySubject / secondarySubject / specialization
                                    const prim = (t.primarySubject || '').toLowerCase().trim();
                                    const sec = (t.secondarySubject || '').toLowerCase().trim();
                                    const spec = (t.specialization || '').toLowerCase().trim();
                                    if (prim === cleanSub || sec === cleanSub || spec === cleanSub) return true;

                                    // 3. Check department matching
                                    const tDept = (t.department || '').toLowerCase().trim();
                                    if (tDept && cleanDept && tDept !== 'academics' && tDept !== 'general' && (tDept === cleanDept || tDept === cleanSub)) {
                                      return true;
                                    }

                                    // 4. Check designation matching
                                    const desig = (t.designation || '').toLowerCase().trim();
                                    if (desig.includes(cleanSub) || (cleanDept && desig.includes(cleanDept))) {
                                      return true;
                                    }

                                    // 5. Always include currently assigned teacher so selection displays accurately
                                    if (assignedVal) {
                                      const cleanAssigned = String(assignedVal).trim().toLowerCase();
                                      const tFullName = (t.name || `${t.firstName} ${t.lastName}`).trim().toLowerCase();
                                      if (String(t.id).toLowerCase() === cleanAssigned || (t.empId && String(t.empId).toLowerCase() === cleanAssigned) || tFullName === cleanAssigned) {
                                        return true;
                                      }
                                    }

                                    return false;
                                  });

                                  const dropdownTeachers = eligibleSubjectTeachers.length > 0 ? eligibleSubjectTeachers : teachersList;

                                  return (
                                    <div key={sub.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2.5 text-xs">
                                      <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <p className="font-extrabold text-slate-900 dark:text-white">{subName}</p>
                                          {subCode && (
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700">
                                              {subCode}
                                            </span>
                                          )}
                                        </div>
                                        {deptName && (
                                          <p className="text-[10px] text-slate-400 font-medium mt-0.5">{deptName}</p>
                                        )}
                                      </div>
                                        
                                      <div className="flex items-center gap-2">
                                        <div className="w-52 sm:w-60">
                                          <TeacherSearchDropdown
                                            value={assignedVal}
                                            onChange={teacherId => handleAssignSubjectTeacher(subName, teacherId)}
                                            teachers={dropdownTeachers}
                                            placeholder={`Select ${subName} Teacher...`}
                                          />
                                        </div>
                                        {mapping && (
                                          <button 
                                            type="button"
                                            onClick={() => handleRemoveSubjectTeacher(subName)}
                                            className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors shrink-0"
                                            title="Unassign Teacher"
                                          >
                                            <X className="w-4 h-4" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Section Staffing & Overview Table */}
                      <div className="p-5 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <h5 className="font-extrabold text-slate-900 dark:text-white text-xs uppercase tracking-wider text-sky-600 dark:text-sky-400">
                            {activeClass.name} - Section Staff Info
                          </h5>
                          <span className="text-[11px] text-slate-400 font-bold">
                            {(activeClass.sections || []).filter(isValidSection).length} Sections Configured
                          </span>
                        </div>

                        <div className="overflow-x-auto border border-slate-200/80 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-950 text-xs">
                          <table className="w-full text-left border-collapse">
                            <thead className="bg-slate-50 dark:bg-slate-900/60 uppercase text-[10px] text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200/80 dark:border-slate-800">
                              <tr>
                                <th className="py-3.5 px-4 text-center whitespace-nowrap">Section</th>
                                <th className="py-3.5 px-4 text-center whitespace-nowrap">Class Teacher</th>
                                <th className="py-3.5 px-4 text-center whitespace-nowrap">Subject Coverage</th>
                                <th className="py-3.5 px-4 text-center whitespace-nowrap">Assigned Subject Teachers</th>
                                <th className="py-3.5 px-4 text-center whitespace-nowrap">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-bold">
                              {(activeClass.sections || []).filter(isValidSection).map(sec => {
                                const cleanSec = normalizeSectionLetter(sec);
                                const teachers = (activeClass as any).sectionTeachers || {};
                                const classTeacherName = teachers[cleanSec] || teachers[sec] || teachers[`Section ${cleanSec}`];
                                const isCTAssigned = Boolean(classTeacherName && classTeacherName !== 'Unassigned');
                                
                                const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');
                                const secSubjectAssignments = mappedSubjectsForClass.map(sub => {
                                  const ta = teacherAssignments.find(t => 
                                    norm(t.className) === norm(activeClass.name) && 
                                    norm(t.section) === norm(sec) && 
                                    norm(t.subject) === norm(sub.name)
                                  );
                                  return {
                                    subject: sub.name,
                                    code: sub.code || (sub as any).subjectId,
                                    teacherName: ta?.teacherName
                                  };
                                });

                                const assignedCount = secSubjectAssignments.filter(s => Boolean(s.teacherName)).length;
                                const totalCount = mappedSubjectsForClass.length;
                                const isAllSubjectsAssigned = totalCount > 0 && assignedCount === totalCount;
                                const isFullyStaffed = isCTAssigned && isAllSubjectsAssigned;

                                const isSelected = activeWorkspaceSection === sec;

                                return (
                                  <tr 
                                    key={sec} 
                                    onClick={() => setActiveWorkspaceSection(sec)}
                                    className={`cursor-pointer transition-colors ${
                                      isSelected 
                                        ? 'bg-sky-50/60 dark:bg-sky-950/20' 
                                        : 'hover:bg-slate-50/50 dark:hover:bg-slate-900/40'
                                    }`}
                                  >
                                    <td className="py-3.5 px-4 text-slate-900 dark:text-white font-black whitespace-nowrap align-middle text-center">
                                      <div className="inline-flex items-center justify-center gap-2">
                                        <span className={`w-2 h-2 rounded-full shrink-0 ${isSelected ? 'bg-sky-500 ring-2 ring-sky-300 dark:ring-sky-700' : 'bg-slate-300 dark:bg-slate-700'}`} />
                                        <span className="text-xs">Section {sec}</span>
                                      </div>
                                    </td>
                                    <td className="py-3.5 px-4 whitespace-nowrap align-middle text-center">
                                      {isCTAssigned ? (
                                        <span className="font-extrabold text-slate-900 dark:text-white text-xs">
                                          {formatTeacherDisplayName(classTeacherName)}
                                        </span>
                                      ) : (
                                        <span className="px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200/60 dark:border-amber-800/60 inline-block">
                                          Unassigned
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-3.5 px-4 text-center whitespace-nowrap align-middle">
                                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-black border inline-block ${
                                        isAllSubjectsAssigned 
                                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border-emerald-200/60 dark:border-emerald-800' 
                                          : assignedCount > 0 
                                            ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400 border-sky-200/60 dark:border-sky-800' 
                                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                      }`}>
                                        {assignedCount} / {totalCount} Subjects
                                      </span>
                                    </td>
                                    <td className="py-3.5 px-4 text-center align-middle">
                                      {(() => {
                                        const allocated = secSubjectAssignments.filter(s => Boolean(s.teacherName));
                                        if (allocated.length === 0) {
                                          return <span className="text-[11px] text-slate-400 font-normal italic">None allocated</span>;
                                        }
                                        return (
                                          <div className="grid grid-cols-2 gap-2 max-w-lg mx-auto">
                                            {allocated.map((s, idx) => {
                                              const isLastOdd = allocated.length % 2 !== 0 && idx === allocated.length - 1;
                                              return (
                                                <div 
                                                  key={s.subject} 
                                                  className={`flex items-center justify-center ${isLastOdd ? 'col-span-2' : ''}`}
                                                >
                                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 shadow-2xs whitespace-nowrap hover:border-slate-300 dark:hover:border-slate-600 transition-colors">
                                                    <span className="font-mono text-[9px] font-black text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60 px-1.5 py-0.5 rounded border border-sky-200/60 dark:border-sky-800/60">
                                                      {s.code || s.subject}
                                                    </span>
                                                    <span className="text-slate-900 dark:text-white font-extrabold">
                                                      {formatTeacherDisplayName(s.teacherName)}
                                                    </span>
                                                  </span>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        );
                                      })()}
                                    </td>
                                    <td className="py-3.5 px-4 text-center whitespace-nowrap align-middle">
                                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-black border inline-block whitespace-nowrap ${
                                        isFullyStaffed
                                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border-emerald-200/60 dark:border-emerald-800'
                                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border-amber-200/60 dark:border-amber-800'
                                      }`}>
                                        {isFullyStaffed ? 'Fully Staffed' : 'Pending Allocation'}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* COCKPIT TAB: STUDENT SECTION ALLOCATOR */}
                {classWorkspaceTab === 'students' && (() => {
                  const displayedStudents = activeClassStudents.filter(s => {
                    const nameStr = `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase();
                    const idStr = (s.id || '').toLowerCase();
                    const autoIdStr = formatConfiguredStudentId(s).toLowerCase();
                    const admStr = (s.admissionNo || '').toLowerCase();
                    const regStr = ((s as any).registrationNumber || '').toLowerCase();
                    const q = studentSearchQuery.toLowerCase().trim();
                    return !q || nameStr.includes(q) || idStr.includes(q) || autoIdStr.includes(q) || admStr.includes(q) || regStr.includes(q);
                  });

                  const totalStudents = displayedStudents.length;
                  const totalPages = Math.max(1, Math.ceil(totalStudents / allocPageSize));
                  const currentPage = Math.min(Math.max(1, allocPage), totalPages);
                  const startIndex = (currentPage - 1) * allocPageSize;
                  const endIndex = Math.min(startIndex + allocPageSize, totalStudents);
                  const paginatedStudents = displayedStudents.slice(startIndex, endIndex);

                  const isAllCurrentPageSelected = paginatedStudents.length > 0 && paginatedStudents.every(s => selectedStudentsForAllocation.includes(s.id));
                  const isAllSelected = displayedStudents.length > 0 && selectedStudentsForAllocation.length === displayedStudents.length;

                  const handleToggleAll = () => {
                    if (isAllCurrentPageSelected) {
                      const pageIds = new Set(paginatedStudents.map(s => s.id));
                      setSelectedStudentsForAllocation(prev => prev.filter(id => !pageIds.has(id)));
                    } else {
                      const combined = new Set([...selectedStudentsForAllocation, ...paginatedStudents.map(s => s.id)]);
                      setSelectedStudentsForAllocation(Array.from(combined));
                    }
                  };

                  const handleSelectAllAcrossPages = () => {
                    if (isAllSelected) {
                      setSelectedStudentsForAllocation([]);
                    } else {
                      setSelectedStudentsForAllocation(displayedStudents.map(s => s.id));
                    }
                  };

                  const handleToggleStudent = (id: string) => {
                    setSelectedStudentsForAllocation(prev => 
                      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
                    );
                  };

                  const handleBulkAssign = async () => {
                    if (selectedStudentsForAllocation.length === 0) {
                      addToast('warning', 'Selection Required', 'Please select at least one student.');
                      return;
                    }
                    if (!bulkTargetSection) {
                      addToast('warning', 'Target Section Required', 'Please choose a target section.');
                      return;
                    }

                    const secVal = bulkTargetSection === 'Unassigned' ? '' : bulkTargetSection.replace(/^Section\s*/i, '').trim();

                    // Update students in state and sync with backend API
                    let runningCount = secVal ? students.filter(s =>
                      (s.className === activeClass.name || isNameEquivalent(s.className || '', activeClass.name)) &&
                      (s.section || '').replace(/^Section\s*/i, '').trim() === secVal
                    ).length : 0;

                    const countToAssign = selectedStudentsForAllocation.length;
                    const bulkPromises = selectedStudentsForAllocation.map(sId => {
                      const roll = secVal ? `R-${++runningCount}` : '';
                      updateStudent(sId, { section: secVal, rollNo: roll } as any);
                      return allocateStudentApi(sId, { section_letter: secVal || 'Unassigned', roll_no: roll }).catch(() => {});
                    });

                    Promise.all(bulkPromises).then(() => {
                      if (typeof fetchStudents === 'function') {
                        fetchStudents();
                      }
                    });

                    addToast('success', 'Bulk Allocation Completed', `Assigned ${countToAssign} student(s) to ${secVal ? `Section ${secVal}` : 'Unassigned'}.`);
                    setSelectedStudentsForAllocation([]);
                    setBulkTargetSection('');
                  };

                  return (
                    <div className="space-y-6 animate-in fade-in">
                      {/* Unified Container */}
                      <div className="p-6 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs space-y-6 text-left">
                        {/* Header bar inside container */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                          <div>
                            <h4 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                              <UserPlus className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                              <span>Student Section Assignment</span>
                            </h4>
                          </div>
                          
                          <div className="flex items-center gap-2">
                            <button
                              onClick={handleAutoAllocate}
                              className="px-3.5 py-1.5 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900 text-sky-700 dark:text-sky-300 font-extrabold text-xs rounded-xl border border-sky-200/80 dark:border-sky-800 flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" /> Auto-Allocate Students
                            </button>
                          </div>
                        </div>

                        {/* Auto-Allocation Explanation Banner */}
                        <div className="p-3.5 rounded-2xl bg-sky-50/80 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/80 text-xs flex items-start gap-2.5 text-sky-900 dark:text-sky-200 shadow-2xs">
                          <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-slate-900 dark:text-white">Auto-Allocation Basis & Rules:</span>
                              <span className="px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-200 text-[10px] font-black uppercase tracking-wider">
                                Balanced Strength Policy
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-350 leading-relaxed font-medium">
                              Directly enrolled unassigned students are auto-allocated to active sections based on 3 rules:
                              <span className="font-bold text-sky-800 dark:text-sky-300"> 1. Lowest Section Count</span> (equalizes student count across Section A, B, etc.),
                              <span className="font-bold text-sky-800 dark:text-sky-300"> 2. Maximum Seat Capacity</span> (respects configured section capacity limits e.g. 40 seats), and
                              <span className="font-bold text-sky-800 dark:text-sky-300"> 3. Sequential Roll Numbers</span> (auto-generates R-1, R-2, ...).
                            </p>
                          </div>
                        </div>

                        {/* Controls Bar: Search & Counts */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="relative w-full sm:w-72">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="text"
                              placeholder="Search student name, ID or admission no..."
                              value={studentSearchQuery}
                              onChange={e => setStudentSearchQuery(e.target.value)}
                              className="w-full pl-9 pr-3 py-2 bg-slate-50/70 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-xs font-bold text-slate-900 dark:text-white focus:border-sky-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
                            />
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-xs font-bold text-slate-400">
                              {displayedStudents.length} Students {studentSearchQuery.trim() ? 'Matching' : 'Total'}
                            </span>
                          </div>
                        </div>

                        {/* Bulk Action Toolbar when students are selected */}
                        {selectedStudentsForAllocation.length > 0 && (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 rounded-2xl animate-in fade-in zoom-in-95">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-sky-600 text-white">
                                {selectedStudentsForAllocation.length} Selected
                              </span>
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                                Bulk Section Allocation:
                              </span>
                              {displayedStudents.length > selectedStudentsForAllocation.length && (
                                <button
                                  type="button"
                                  onClick={handleSelectAllAcrossPages}
                                  className="text-[11px] font-black text-sky-700 dark:text-sky-300 hover:underline cursor-pointer ml-1"
                                >
                                  (Select all {displayedStudents.length} across all pages)
                                </button>
                              )}
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                              {(() => {
                                const availableClassSections = (activeClass.sections || [])
                                  .map(sec => sec.replace(/^Section\s*/i, '').trim())
                                  .filter(sec => sec && sec.toLowerCase() !== 'unassigned' && sec.toLowerCase() !== 'none');

                                return (
                                  <select
                                    value={bulkTargetSection}
                                    onChange={e => setBulkTargetSection(e.target.value)}
                                    className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500/30"
                                  >
                                    <option value="">Choose Section...</option>
                                    {availableClassSections.map(cleanSec => (
                                      <option key={cleanSec} value={cleanSec}>Section {cleanSec}</option>
                                    ))}
                                    <option value="Unassigned">Unassigned</option>
                                  </select>
                                );
                              })()}

                              <button
                                type="button"
                                onClick={handleBulkAssign}
                                disabled={!bulkTargetSection}
                                className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1 shadow-2xs ${
                                  bulkTargetSection
                                    ? 'bg-sky-600 hover:bg-sky-700 text-white'
                                    : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" /> Assign to Section
                              </button>

                              <button
                                type="button"
                                onClick={() => setSelectedStudentsForAllocation([])}
                                className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white transition-colors cursor-pointer"
                              >
                                Deselect All
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Students Table */}
                        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs">
                          <table className="w-full text-left font-bold border-collapse">
                            <thead className="bg-slate-50 dark:bg-slate-900/60 uppercase text-[10px] text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200/80 dark:border-slate-800">
                              <tr>
                                <th className="py-3 px-3 w-10 text-center">
                                  <input
                                    type="checkbox"
                                    title={isAllCurrentPageSelected ? "Deselect Page" : "Select Page"}
                                    checked={isAllCurrentPageSelected}
                                    onChange={handleToggleAll}
                                    className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 cursor-pointer accent-sky-600"
                                  />
                                </th>
                                <th className="py-3.5 px-4 whitespace-nowrap">Student ID</th>
                                <th className="py-3.5 px-4 whitespace-nowrap">Student Name</th>
                                <th className="py-3.5 px-4 whitespace-nowrap">Current Section</th>
                                <th className="py-3.5 px-4 text-center whitespace-nowrap">Assign Section</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                              {(() => {
                                const availableClassSections = (activeClass.sections || [])
                                  .map(sec => sec.replace(/^Section\s*/i, '').trim())
                                  .filter(sec => sec && sec.toLowerCase() !== 'unassigned' && sec.toLowerCase() !== 'none');

                                return paginatedStudents.map(stud => {
                                  const isSelected = selectedStudentsForAllocation.includes(stud.id);
                                  const cleanStudSec = (stud.section || '').replace(/^Section\s*/i, '').trim();
                                  const isUnassigned = !cleanStudSec || cleanStudSec.toLowerCase() === 'unassigned' || cleanStudSec.toLowerCase() === 'none';
                                  const isAssigned = !isUnassigned && availableClassSections.some(sec => sec.toLowerCase() === cleanStudSec.toLowerCase());

                                  return (
                                    <tr 
                                      key={stud.id} 
                                      className={`transition-colors ${
                                        isSelected 
                                          ? 'bg-sky-50/70 dark:bg-sky-950/30' 
                                          : 'hover:bg-slate-50/50 dark:hover:bg-slate-900/50'
                                      }`}
                                    >
                                      <td className="py-3 px-3 text-center align-middle">
                                        <input
                                          type="checkbox"
                                          checked={isSelected}
                                          onChange={() => handleToggleStudent(stud.id)}
                                          className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 cursor-pointer accent-sky-600"
                                        />
                                      </td>
                                      <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400 font-bold whitespace-nowrap align-middle">
                                        <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{formatConfiguredStudentId(stud)}</span>
                                      </td>
                                      <td className="py-3 px-4 text-slate-900 dark:text-white font-extrabold whitespace-nowrap align-middle">
                                        {stud.firstName} {stud.lastName}
                                      </td>
                                      <td className="py-3 px-4 whitespace-nowrap align-middle">
                                        {isAssigned ? (
                                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-black bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800">
                                            Section {cleanStudSec}
                                          </span>
                                        ) : (
                                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-700 shadow-2xs">
                                            Unassigned
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-3 px-4 text-center whitespace-nowrap align-middle">
                                        <select
                                          value={
                                            (() => {
                                              if (isUnassigned) return '';
                                              const matched = availableClassSections.find(sec => sec.toLowerCase() === cleanStudSec.toLowerCase());
                                              return matched || '';
                                            })()
                                          }
                                          onChange={e => handleChangeStudentSection(stud.id, e.target.value)}
                                          className="p-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-sky-500/20 cursor-pointer"
                                        >
                                          <option value="">Unassigned</option>
                                          {availableClassSections.map(cleanSec => (
                                            <option key={cleanSec} value={cleanSec}>Section {cleanSec}</option>
                                          ))}
                                        </select>
                                      </td>
                                    </tr>
                                  );
                                });
                              })()}
                              {displayedStudents.length === 0 && (
                                <tr>
                                  <td colSpan={5} className="p-8 text-center text-slate-400 italic">
                                    No students found for this class.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>

                        {/* Pagination Toolbar */}
                        {totalStudents > 0 && (
                          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
                            <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400 font-bold flex-wrap">
                              <span>
                                Showing <strong className="text-slate-800 dark:text-slate-200">{totalStudents === 0 ? 0 : startIndex + 1}</strong> to{' '}
                                <strong className="text-slate-800 dark:text-slate-200">{endIndex}</strong> of{' '}
                                <strong className="text-slate-800 dark:text-slate-200">{totalStudents}</strong> students
                              </span>
                              <div className="flex items-center gap-1.5 ml-2">
                                <span>Rows per page:</span>
                                <select
                                  value={allocPageSize}
                                  onChange={e => {
                                    setAllocPageSize(Number(e.target.value));
                                    setAllocPage(1);
                                  }}
                                  className="p-1 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
                                >
                                  <option value={10}>10</option>
                                  <option value={25}>25</option>
                                  <option value={50}>50</option>
                                  <option value={100}>100</option>
                                </select>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setAllocPage(prev => Math.max(1, prev - 1))}
                                disabled={currentPage <= 1}
                                className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1 border transition-all text-xs ${
                                  currentPage <= 1
                                    ? 'bg-slate-50 dark:bg-slate-900 text-slate-300 dark:text-slate-700 border-slate-200/50 dark:border-slate-800 cursor-not-allowed'
                                    : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 shadow-2xs cursor-pointer'
                                }`}
                              >
                                <ChevronLeft className="w-3.5 h-3.5" /> Previous
                              </button>

                              <div className="flex items-center gap-1">
                                {Array.from({ length: totalPages }, (_, i) => i + 1)
                                  .filter(p => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
                                  .map((p, idx, arr) => {
                                    const prevVal = arr[idx - 1];
                                    const showEllipsis = prevVal && p - prevVal > 1;
                                    return (
                                      <React.Fragment key={p}>
                                        {showEllipsis && <span className="px-1 text-slate-400">...</span>}
                                        <button
                                          type="button"
                                          onClick={() => setAllocPage(p)}
                                          className={`w-7 h-7 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center ${
                                            currentPage === p
                                              ? 'bg-sky-600 text-white shadow-xs'
                                              : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                                          }`}
                                        >
                                          {p}
                                        </button>
                                      </React.Fragment>
                                    );
                                  })}
                              </div>

                              <button
                                type="button"
                                onClick={() => setAllocPage(prev => Math.min(totalPages, prev + 1))}
                                disabled={currentPage >= totalPages}
                                className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1 border transition-all text-xs ${
                                  currentPage >= totalPages
                                    ? 'bg-slate-50 dark:bg-slate-900 text-slate-300 dark:text-slate-700 border-slate-200/50 dark:border-slate-800 cursor-not-allowed'
                                    : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 shadow-2xs cursor-pointer'
                                }`}
                              >
                                Next <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}


              </div>

            </div>
          ) : (
            // Class list setups directory view (Setup Directory)
            <div className="space-y-6 animate-in fade-in">
              
              {/* Top Header card */}
              <div className="glass-card py-3.5 px-5 rounded-2xl border border-brand-400 dark:border-brand-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shadow-xs">
                <div className="space-y-1">
                  <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Presentation className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
                    Class Management
                  </h2>
                </div>
              </div>

              {/* Dashboard summary KPIs - 5 cards with left-side icon, reduced size, and hover animation */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                <div className="group p-3.5 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-900/50 group-hover:scale-110 transition-transform duration-300 shrink-0">
                    <Presentation className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block leading-tight">Total Classes</span>
                    <span className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">{classKPIs.total}</span>
                  </div>
                </div>

                <div className="group p-3.5 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/50 group-hover:scale-110 transition-transform duration-300 shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block leading-tight">Active Classes</span>
                    <span className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">{classKPIs.active}</span>
                  </div>
                </div>

                <div className="group p-3.5 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/50 group-hover:scale-110 transition-transform duration-300 shrink-0">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block leading-tight">Total Seats</span>
                    <span className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">{classKPIs.totalCapacity}</span>
                  </div>
                </div>

                <div className="group p-3.5 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 border border-purple-100 dark:border-purple-900/50 group-hover:scale-110 transition-transform duration-300 shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block leading-tight">Occupied Seats</span>
                    <span className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">{classKPIs.occupiedSeats}</span>
                  </div>
                </div>

                <div className="group p-3.5 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs hover:border-brand-500 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900/50 group-hover:scale-110 transition-transform duration-300 shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block leading-tight">Remaining Seats</span>
                    <span className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">{classKPIs.remainingSeats}</span>
                  </div>
                </div>
              </div>

              {/* Search & Filter settings panel container */}
              <div className="p-4 bg-white dark:bg-slate-900 border border-brand-400 dark:border-brand-800 rounded-2xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs w-full">
                {/* Search bar on the left */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search by Class Name..."
                    value={searchClassName}
                    onChange={e => setSearchClassName(e.target.value)}
                    className="pl-9 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none text-xs text-slate-900 dark:text-white w-48 sm:w-60 focus:w-72 transition-all font-semibold"
                  />
                </div>

                {/* Filter and Add button on the right */}
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <select
                      value={filterStatus}
                      onChange={e => setFilterStatus(e.target.value)}
                      className="appearance-none pl-3 pr-8 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none font-bold text-xs cursor-pointer text-slate-700 dark:text-slate-200"
                    >
                      <option value="">All Statuses</option>
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  {canCreateClass && (
                    <button
                      onClick={handleOpenAddClass}
                      className="px-4 py-2.5 bg-sky-600 hover:bg-sky-505 text-white font-extrabold text-xs rounded-xl shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      <Plus className="w-4 h-4" /> Add Class
                    </button>
                  )}
                </div>
              </div>

              {/* Class setup cards grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {filteredClasses.map(cl => {
                  const count = students.filter(s => s.className === cl.name).length;
                  const status = (cl as any).status || 'Active';
                  const campus = (cl as any).campus || (cl as any).branch || defaultCampus;
                  const ay = (cl as any).academicYear || defaultAcademicYear || '';
                  const remarks = (cl as any).remarks || '';

                  const validSecs = (cl.sections || []).filter(isValidSection);
                  const details = (cl as any).sectionDetails || {};
                  let cap = 0;
                  validSecs.forEach(s => {
                    const cleanS = normalizeSectionLetter(s);
                    cap += (details[s]?.capacity ?? details[cleanS]?.capacity ?? 40);
                  });
                  if (cap === 0 && validSecs.length > 0) cap = validSecs.length * 40;

                  const seatsLeft = Math.max(0, cap - count);
                  
                  // Setup progression metrics
                  const cp = classesProgress.find(c => c.class.id === cl.id);
                  const pct = cp ? cp.score : 0;

                  return (
                    <div 
                      key={cl.id} 
                      onClick={() => {
                        if (status !== 'Archived') {
                          setSelectedClassId(cl.id);
                          setClassWorkspaceTab('overview');
                          window.scrollTo({ top: 0, behavior: 'instant' });
                          document.documentElement.scrollTop = 0;
                          document.body.scrollTop = 0;
                        }
                      }}
                      className={`p-5 rounded-2xl border shadow-sm transition-all duration-300 space-y-4 hover:-translate-y-1 hover:shadow-md relative text-left bg-white dark:bg-slate-900 ${
                        status === 'Archived' 
                          ? 'border-brand-400 dark:border-brand-800 opacity-60' 
                          : 'border-brand-400 dark:border-brand-800 hover:border-sky-500 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-808 pb-2.5">
                        <div>
                          <span className="text-base font-black text-slate-855 dark:text-white">
                            {cl.name}
                          </span>
                        </div>
                        <Badge variant={status === 'Active' ? 'success' : status === 'Archived' ? 'danger' : 'warning'}>
                          {status}
                        </Badge>
                      </div>

                      <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-355 font-bold">
                        <div className="flex justify-between"><span className="text-slate-455">Campus Location:</span> <span className="font-extrabold text-slate-900 dark:text-white">{campus}</span></div>
                        <div className="flex justify-between"><span className="text-slate-455">Session Cycle:</span> <span className="font-bold">{ay}</span></div>
                        <div className="flex justify-between"><span className="text-slate-455">Total Sections:</span> <span className="font-mono">{validSecs.length} ({validSecs.map(normalizeSectionLetter).join(', ') || 'None'})</span></div>
                        <div className="flex justify-between"><span className="text-slate-455">Capacity Status:</span> <span className="font-bold">{count} / {cap} Seats</span></div>
                        <div className="flex justify-between"><span className="text-slate-455">Seats Remaining:</span> <span className="font-extrabold text-sky-655">{seatsLeft} Seats</span></div>
                        {remarks && (
                          <div className="flex justify-between gap-2"><span className="text-slate-455 shrink-0">Remarks:</span> <span className="font-bold text-slate-800 dark:text-slate-200 truncate text-right" title={remarks}>{remarks}</span></div>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex justify-between text-[10px] text-slate-400 font-bold uppercase">
                          <span>Setup progress</span>
                          <span className="text-sky-600 font-bold">{pct}%</span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden p-0.2">
                          <div className="h-full bg-sky-600 rounded-full transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        {status !== 'Archived' ? (
                          <>
                            {canEditClass && (
                              <button 
                                onClick={(e) => { e.stopPropagation(); handleOpenEditClass(cl); }} 
                                className="p-1.5 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-950/40 text-slate-400 hover:text-sky-600 transition-colors"
                                title="Edit Class"
                              >
                                <Edit className="w-4 h-4" />
                              </button>
                            )}
                            {canDeleteClass && (
                              <button 
                                onClick={(e) => { e.stopPropagation(); triggerDeleteCheck(cl); }} 
                                className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-600 transition-colors"
                                title="Delete Class Setup"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        ) : (
                          canArchiveClass && (
                            <button 
                              onClick={(e) => { e.stopPropagation(); handleRestoreClass(cl); }} 
                              className="text-[11px] text-emerald-600 font-bold hover:underline"
                            >
                              Restore Active
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
                {filteredClasses.length === 0 && (
                  <div className="md:col-span-3 p-12 border border-dashed border-slate-300 dark:border-slate-808 rounded-3xl text-center py-20">
                    <Presentation className="w-10 h-10 mx-auto text-slate-350" />
                    <p className="font-extrabold mt-2">No class setup profiles found.</p>
                  </div>
                )}
              </div>

            </div>
          )}
        </div>

      </div>

      {/* -------------------------------------------------------------
          MODALS & OVERLAY COMPONENTS
          ------------------------------------------------------------- */}

      {/* DEPENDENCY BLOCKER MODAL */}
      {dependencyModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in text-left">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-808 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-rose-655">
              <AlertCircle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-black text-slate-905 dark:text-white">{dependencyModalData.title}</h3>
            </div>
            <p className="text-xs text-slate-500 font-bold">You cannot delete this configuration because active dependencies exist:</p>
            <ul className="list-disc list-inside space-y-1.5 text-xs text-slate-700 dark:text-slate-300 font-semibold pl-1.5">
              {dependencyModalData.reasons.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
            <div className="flex justify-end pt-2 border-t border-slate-101 dark:border-slate-800">
              <button onClick={() => setDependencyModalData(null)} className="px-5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-805 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl">Close Blocker</button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE MODAL (CLASS) */}
      <ConfirmModal
        isOpen={!!classToDelete}
        title="Delete Class Setup"
        message={`Are you sure you want to delete Class ${classToDelete?.name}? This action cannot be undone.`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setClassToDelete(null)}
      />

      {/* CONFIRM DELETE MODAL (SECTION) */}
      <ConfirmModal
        isOpen={!!sectionToDelete}
        title="Delete Section Setup"
        message={`Are you sure you want to delete Section ${sectionToDelete}?`}
        onConfirm={handleConfirmDeleteSection}
        onCancel={() => setSectionToDelete(null)}
      />

      {/* ADD / EDIT CLASS DIALOG */}
      {isClassModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-222 dark:border-slate-808 rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl text-left">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {editingClass ? 'Edit Class' : 'Add Class'}
              </h3>
            </div>

            {classFormErrors.length > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs space-y-1 font-bold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-500 mt-0.5" />
                <div className="space-y-0.5">
                  {classFormErrors.map((err, i) => <p key={i}>{err}</p>)}
                </div>
              </div>
            )}
            
            <form onSubmit={editingClass ? handleUpdateClass : handleSaveClass} className="space-y-4 text-xs font-bold">
              {!editingClass ? (
                <>
                  <div>
                    <label className="block text-slate-750 dark:text-slate-350 mb-1">Select Class <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setIsClassDropdownOpen(!isClassDropdownOpen)}
                        className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none font-bold text-left cursor-pointer"
                      >
                        <span className={!classForm.name ? 'text-slate-400 dark:text-slate-500 font-medium' : 'text-slate-800 dark:text-slate-100'}>
                          {classForm.name === 'Other' ? (customClassName || 'Other (Custom...)') : (classForm.name || 'Select Class...')}
                        </span>
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>

                      {isClassDropdownOpen && (
                        <>
                          <div 
                            className="fixed inset-0 z-10" 
                            onClick={() => setIsClassDropdownOpen(false)}
                          />
                          <div className="absolute left-0 right-0 mt-1.5 max-h-48 overflow-y-auto rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl z-20 p-1">
                            {CLASS_NAMES.map(c => {
                              const isSelected = classForm.name === c;
                              return (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() => {
                                    setClassForm({ ...classForm, name: c });
                                    if (c !== 'Other') {
                                      setCustomClassName('');
                                    }
                                    setIsClassDropdownOpen(false);
                                  }}
                                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                                    isSelected 
                                      ? 'bg-sky-500 text-white font-bold' 
                                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                                  }`}
                                >
                                  {c}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {classForm.name === 'Other' && (
                    <div className="animate-in fade-in slide-in-from-top-1 duration-200">
                      <label className="block text-slate-750 dark:text-slate-350 mb-1">Custom Class Name <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                      <input
                        type="text"
                        placeholder="e.g. Class 11 - Science"
                        value={customClassName}
                        onChange={e => setCustomClassName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none font-bold"
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-808 space-y-1.5">
                  <p><span className="text-slate-455">Campus:</span> {classForm.campus || '-'}</p>
                  <p><span className="text-slate-455">Session Year:</span> {classForm.academicYear}</p>
                  <p><span className="text-slate-455">Class Name:</span> {classForm.name === 'Other' ? customClassName : classForm.name}</p>
                </div>
              )}


              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Display Order (Optional)</label>
                  <input
                    type="number"
                    placeholder="e.g. 5"
                    value={classForm.displayOrder}
                    onChange={e => setClassForm({ ...classForm, displayOrder: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-707 mb-1">Status</label>
                  <div className="relative">
                    <select
                      value={classForm.status}
                      onChange={e => setClassForm({ ...classForm, status: e.target.value as any })}
                      className={`w-full appearance-none px-3.5 pr-10 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 outline-none cursor-pointer ${
                        !classForm.status ? 'text-slate-400 dark:text-slate-500 font-medium' : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <option value="" disabled hidden>Select Status...</option>
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
              </div>


              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1">Remarks / Comments</label>
                <textarea
                  placeholder="Additional remarks..."
                  value={classForm.remarks}
                  onChange={e => setClassForm({ ...classForm, remarks: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button 
                  type="button" 
                  disabled={isSubmitting} 
                  onClick={handleCloseClassModal} 
                  className="px-4 py-2 text-slate-655 bg-slate-100 rounded-xl hover:bg-slate-200 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  disabled={isSubmitting} 
                  className="px-5 py-2 text-white bg-sky-600 hover:bg-sky-505 rounded-xl shadow flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin inline-block" />
                      {editingClass ? 'Saving...' : 'Creating...'}
                    </>
                  ) : (
                    editingClass ? 'Save' : 'Create'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BULK ADD SECTIONS MODAL */}
      {showBulkAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm text-left text-xs font-bold">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-extrabold text-base text-slate-900 dark:text-white">Bulk Configure Sections</h3>
                {activeClass && (
                  <p className="text-slate-500 text-[11px] font-medium mt-0.5">
                    Target Class: <span className="font-bold text-sky-600 dark:text-sky-400">{activeClass.name}</span>
                    {(activeClass.sections || []).filter(isValidSection).length > 0 && (
                      <span className="ml-2">(Current: {(activeClass.sections || []).filter(isValidSection).map(s => `Section ${normalizeSectionLetter(s)}`).join(', ')})</span>
                    )}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowBulkAddModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold">
                Section Names <span className="text-rose-500 ml-0.5">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g. B, C, D or B-E"
                value={bulkAddSectionsList}
                onChange={e => setBulkAddSectionsList(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none text-slate-900 dark:text-white font-mono focus:border-sky-500"
              />
              <p className="text-[11px] text-slate-500 font-normal mt-1">
                Enter comma-separated letters or ranges (e.g. <code className="text-sky-600 dark:text-sky-400 font-bold">B, C, D</code> or <code className="text-sky-600 dark:text-sky-400 font-bold">B-E</code>).
              </p>
            </div>

            {/* Quick Available Section chips */}
            {activeClass && (
              <div>
                <label className="block text-slate-500 dark:text-slate-400 text-[11px] font-semibold mb-1.5">
                  Click to quickly toggle available section letters:
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
                  {ALPHABET.filter(l => !(activeClass.sections || []).filter(isValidSection).map(normalizeSectionLetter).includes(l)).slice(0, 12).map(l => {
                    const currentTokens = bulkAddSectionsList
                      .split(/[,;\s]+/)
                      .map(t => t.trim().toUpperCase().replace(/^SECTION\s*/i, ''))
                      .filter(Boolean);
                    const isSelected = currentTokens.includes(l);
                    return (
                      <button
                        key={l}
                        type="button"
                        onClick={() => {
                          const tokens = bulkAddSectionsList
                            .split(',')
                            .map(s => s.trim().toUpperCase().replace(/^SECTION\s*/i, ''))
                            .filter(Boolean);
                          if (tokens.includes(l)) {
                            setBulkAddSectionsList(tokens.filter(t => t !== l).join(', '));
                          } else {
                            tokens.push(l);
                            setBulkAddSectionsList(tokens.join(', '));
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                          isSelected
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600 hover:border-sky-400'
                        }`}
                      >
                        {isSelected ? `✓ Section ${l}` : `+ ${l}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Default Seat Capacity</label>
              <input
                type="text"
                inputMode="numeric"
                placeholder="40"
                value={bulkAddCapacity}
                onChange={e => {
                  const val = e.target.value.replace(/[^0-9]/g, '');
                  setBulkAddCapacity(val);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none font-bold text-xs text-slate-900 dark:text-white focus:border-sky-500"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowBulkAddModal(false)}
                className="px-4 py-2 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleBulkAddSections}
                className="px-5 py-2 text-white bg-sky-600 hover:bg-sky-500 rounded-xl shadow-md disabled:opacity-50 flex items-center gap-1.5"
              >
                {isSubmitting ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin inline-block" />
                    <span>Configuring...</span>
                  </>
                ) : (
                  'Configure Bulk'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT SECTION DIALOG */}
      {isSectionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm text-left">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl text-slate-900 dark:text-slate-100 font-bold">
            <div className="flex items-center justify-between pb-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{editingSectionName ? 'Configure Section Details' : 'Add Section'}</h3>
            </div>
            
            <form onSubmit={handleSaveSection} className="space-y-4 text-xs font-bold">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Section Name (A-Z) <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <select
                  disabled={!!editingSectionName && students.filter(s => s.className === activeClass?.name && s.section === editingSectionName).length > 0}
                  value={sectionForm.name}
                  onChange={e => setSectionForm({ ...sectionForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none font-bold text-xs text-slate-900 dark:text-white"
                >
                  {ALPHABET.map(l => (
                    <option key={l} value={l} disabled={!editingSectionName && (activeClass?.sections || []).filter(isValidSection).map(normalizeSectionLetter).includes(l)}>Section {l}</option>
                  ))}
                </select>
              </div>
 
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Seat Capacity <span className="text-rose-500 font-bold ml-0.5">*</span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Enter seat capacity"
                  value={sectionForm.capacity}
                  onChange={e => {
                    const val = e.target.value.replace(/[^0-9]/g, '');
                    setSectionForm({ ...sectionForm, capacity: val });
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none font-bold text-xs text-slate-900 dark:text-white focus:border-sky-500"
                />
                {editingSectionName && Number(sectionForm.capacity) > 0 && Number(sectionForm.capacity) < students.filter(s => s.className === activeClass?.name && s.section === editingSectionName).length && (
                  <span className="text-[10px] text-rose-500 mt-1 block">Capacity cannot be less than assigned students.</span>
                )}
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Room Number (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Room 101 or 101"
                  value={sectionForm.roomNo || ''}
                  onChange={e => setSectionForm({ ...sectionForm, roomNo: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none font-bold text-xs text-slate-900 dark:text-white focus:border-sky-500"
                />
              </div>



              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Status <span className="text-rose-500 font-bold ml-0.5">*</span>
                </label>
                <div className="relative">
                  <select
                    required
                    value={sectionForm.status}
                    onChange={e => setSectionForm({ ...sectionForm, status: e.target.value as any })}
                    className={`w-full appearance-none px-3.5 pr-10 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none font-bold text-xs cursor-pointer focus:border-sky-500 transition-colors ${
                      !sectionForm.status ? 'text-slate-400 dark:text-slate-500 font-medium' : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    <option value="" disabled className="text-slate-400">Select Status</option>
                    <option value="Active" className="text-slate-900 dark:text-white">Active</option>
                    <option value="Inactive" className="text-slate-900 dark:text-white">Inactive</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button type="button" onClick={() => setIsSectionModalOpen(false)} className="px-4 py-2 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">Cancel</button>
                <button type="submit" className="btn-glass-primary px-5 py-2 text-white rounded-xl shadow-md transition-colors">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
