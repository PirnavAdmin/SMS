// @ts-nocheck
import React, { useState, useEffect, useMemo } from 'react';
import { formatCurrency } from '../../../utils/currency';
import * as XLSX from 'xlsx';
import {
  UserCheck, Search, Filter, Edit, Trash2, ArrowUpRight, ArrowRightLeft,
  Eye, Building2, ChevronLeft, ChevronRight, User, Users, ArrowLeft,
  Clock, Calendar, BookOpen, BookMarked, MessageSquare, Mail, Phone,
  HeartPulse, FileText, CheckCircle2, ShieldAlert, Award, Check, GraduationCap, School,
  UserPlus, Sparkles, RotateCcw, Plus, ChevronDown, UserX, Upload, Download, FileSpreadsheet, Home, Layers, X, AlertCircle
} from 'lucide-react';
import { validateSearchQuery } from '../../../utils/validation';
import { Student } from '../../../types';
import { useData } from '../../../context/DataContext';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { Badge } from '../../common/Badge';
import { ExportButton } from '../../common/ExportButton';
import { ConfirmModal } from '../../common/ConfirmModal';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { SchoolPrintHeader } from '../../common/SchoolPrintHeader';
import { StudentFormModal } from './StudentFormModal';
import { StudentProfileDrawer } from './StudentProfileDrawer';
import { PromoteStudentModal } from './PromoteStudentModal';
import { TransferStudentModal } from './TransferStudentModal';
import { AcademicHistoryImportModal } from './AcademicHistoryImportModal';
import { fetchAdmissionsApi } from '../../../api/admission';
import { getAllocations, getHostelBlocks, getWardens, formatRoomNumber, BedAllocation } from '../../../api/hostel';
import { Pagination } from '../../common/Pagination';
import { hasModuleAccess } from '../../../utils/rbac';
import { formatConfiguredStudentAdmissionNo } from '../../../utils/idGenerator';

export const StudentList: React.FC<{ onNavigate?: (module: string) => void }> = ({ onNavigate }) => {
  const { students = [], updateStudent, deleteStudent, academicClasses = [], staff = [], fetchStudents, admissions = [], applications = [], teacherAssignments = [], timetable = [], branches = [] } = useData();
  const [apiStudents, setApiStudents] = useState<Student[]>([]);
  const [allocations, setAllocations] = useState<BedAllocation[]>([]);
  const [hostelBlocks, setHostelBlocks] = useState<any[]>([]);
  const [wardens, setWardens] = useState<any[]>([]);
  const [wardenSelectedBlockId, setWardenSelectedBlockId] = useState<string>('All');
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(false);
    }, 250);
    return () => clearTimeout(timer);
  }, []);
  const { addToast } = useToast();
  const { user, role, selectedBranch, selectedAcademicYear, hasPermission } = useAuth();

  const isTeacherRole = (role as any) === 'Teacher' || (role as any) === 'Class Teacher';
  const isWardenRole = ((user?.role || role || '') as string).toLowerCase().includes('warden');
  const canAddStudent = hasPermission('students.directory.student_list.create') || hasPermission('admissions.applications.application_list.create');
  const canEditStudent = hasPermission('students.directory.student_list.edit');
  const canDeleteStudent = hasPermission('students.directory.student_list.delete');
  const canExportStudents = hasPermission('students.directory.student_list.export');
  const canImportStudents = hasPermission('students.directory.student_list.import');

  // Filter staff to teaching staff ONLY (exclude drivers, peons, conductors)
  const teachingStaff = useMemo(() => {
    return (staff || []).filter(s => {
      const desig = (s.designation || '').toLowerCase();
      const dept = (s.department || '').toLowerCase();
      return !desig.includes('driver') && !desig.includes('conductor') && !desig.includes('peon') && !dept.includes('transport');
    });
  }, [staff]);

  // Match current logged in teacher staff record
  const teacher = useMemo(() => {
    const userEmail = (user?.email || '').toLowerCase().trim();
    const userName = (user?.name || '').toLowerCase().trim();

    if (userEmail) {
      const byEmail = teachingStaff.find(s => s.email && s.email.toLowerCase().trim() === userEmail);
      if (byEmail) return byEmail;
    }

    if (userName && !userName.includes('admin') && !userName.includes('driver')) {
      const byName = teachingStaff.find(s => {
        const sFullName = `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase().trim();
        const sName = (s.name || '').toLowerCase().trim();
        return (sFullName && sFullName === userName) || (sName && sName === userName);
      });
      if (byName) return byName;
    }

    if (user?.id) {
      const byId = teachingStaff.find(s => s.id === user.id);
      if (byId) return byId;
    }

    // Dynamic fallback matching logged-in user context
    const rawName = user?.name || '';
    const nameParts = rawName.trim() ? rawName.trim().split(' ') : [];
    return {
      id: user?.id || (user as any)?.empId || '',
      empId: (user as any)?.empId || user?.id || '',
      firstName: nameParts[0] || (user as any)?.firstName || '',
      lastName: nameParts.slice(1).join(' ') || (user as any)?.lastName || '',
      assignedClasses: (user as any)?.assignedClasses || [],
      assignedSubjects: (user as any)?.assignedSubjects || [],
      department: (user as any)?.department || '',
      designation: (user as any)?.designation || 'Class Teacher'
    };
  }, [user, teachingStaff]);

  const teacherFullName = `${teacher.firstName} ${teacher.lastName}`;


  useEffect(() => {
    let isMounted = true;

    const loadStudents = async () => {
      try {
        if ((students?.length ?? 0) === 0) {
          setLoading(true);
        }
        await fetchStudents();
      } catch (err: any) {
        console.error('Failed to fetch students:', err);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };
    loadStudents();

    const loadAllocationsData = async () => {
      try {
        const [data, blocksData, wardensData] = await Promise.all([
          getAllocations().catch(() => []),
          getHostelBlocks().catch(() => []),
          getWardens().catch(() => [])
        ]);
        if (isMounted) {
          if (Array.isArray(data)) setAllocations(data);
          if (Array.isArray(blocksData)) setHostelBlocks(blocksData);
          if (Array.isArray(wardensData)) setWardens(wardensData);
        }
      } catch (e) {
        console.warn('Failed to load hostel allocations:', e);
      }
    };
    loadAllocationsData();

    const handleSync = () => {
      loadAllocationsData();
      fetchStudents();
    };
    window.addEventListener('hostel_outpasses_updated', handleSync);
    window.addEventListener('hostel_allocations_updated', handleSync);
    window.addEventListener('hostel_students_updated', handleSync);
    window.addEventListener('hostel_wardens_updated', handleSync);
    window.addEventListener('residential_students_updated', handleSync);
    window.addEventListener('students_updated', handleSync);
    return () => {
      isMounted = false;
      window.removeEventListener('hostel_outpasses_updated', handleSync);
      window.removeEventListener('hostel_allocations_updated', handleSync);
      window.removeEventListener('hostel_students_updated', handleSync);
      window.removeEventListener('hostel_wardens_updated', handleSync);
      window.removeEventListener('residential_students_updated', handleSync);
      window.removeEventListener('students_updated', handleSync);
    };
  }, []);

  useEffect(() => {
    setApiStudents(students);
    if (students.length > 0) {
      setLoading(false);
    }
  }, [students]);

  // Helper to calculate natural ascending order rank for classes
  const getClassOrderRank = (name: string): number => {
    const normalized = name.trim().toLowerCase();
    if (normalized.includes('nursery') || normalized.includes('play')) return 1;
    if (normalized.includes('lkg') || normalized.includes('pp1') || normalized.includes('pre-kg')) return 2;
    if (normalized.includes('ukg') || normalized.includes('pp2') || normalized.includes('kg')) return 3;

    const match = normalized.match(/\d+/);
    if (match) {
      return 10 + parseInt(match[0], 10);
    }
    return 999;
  };

  // Helper to resolve institutional Student ID (e.g. STU-2026-0943) over numeric database/roll call ID
  const getDisplayStudentId = (student: any): string => {
    if (!student) return '';
    const candidates = [
      student.studentId,
      student.rollNo,
      student.rollNumber,
      student.admissionNo,
      student.admissionNumber,
      student.registrationNo,
      student.registrationNumber,
      student.id,
    ];
    // 1. Prioritize official formatted Student ID starting with STU-
    for (const c of candidates) {
      if (typeof c === 'string' && c.toUpperCase().startsWith('STU-')) {
        return c;
      }
    }
    // 2. Formatted ID with ADM-, REG-, APP-
    for (const c of candidates) {
      if (typeof c === 'string' && /^(ADM|REG|APP)-/i.test(c)) {
        return c;
      }
    }
    // 3. Any non-numeric string (e.g. alphanumeric code)
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim() && isNaN(Number(c.trim()))) {
        return c.trim();
      }
    }
    // 4. Fallback to rollNo or studentId or admissionNo if non-empty
    const fallback = student.rollNo || student.studentId || student.admissionNo || student.registrationNo;
    if (fallback && String(fallback).trim()) {
      return String(fallback).trim();
    }
    // 5. Final fallback to numeric id
    return String(student.id || '');
  };

  // Dynamically map student record overlay for selected Academic Year without mutating master profile
  const displayStudents = useMemo(() => {
    const normalizeKey = (val: any): string => String(val ?? '').trim().toLowerCase();
    const isFormattedStudentCode = (val: string): boolean => Boolean(val) && !/^\d+$/.test(val);

    // Merge admissions applications from main admin panel into student directory
    const sourceApps = (admissions && admissions.length > 0 ? admissions : applications) || [];
    const admittedFromApps: (Student & { _hasExplicitCode?: boolean })[] = sourceApps
      .filter(app => {
        const st = (app.status || '').toLowerCase().trim();
        if (st !== 'admitted' && st !== 'enrolled' && st !== 'active') return false;

        if (!selectedBranch || !selectedBranch.trim()) return false;

        if (selectedBranch !== 'All' && selectedBranch !== 'All Branches') {
          const appBranch = normalizeKey(app.branch || (app as any).branchName);
          const selBranch = normalizeKey(selectedBranch);
          if (
            appBranch &&
            appBranch !== 'all' &&
            appBranch !== 'all branches' &&
            appBranch !== selBranch &&
            !appBranch.includes(selBranch) &&
            !selBranch.includes(appBranch)
          ) {
            return false;
          }
        }

        const appAy = String((app as any).academicYear || '').trim();
        if (selectedAcademicYear && selectedAcademicYear !== 'All' && appAy && appAy !== 'All') {
          const selClean = selectedAcademicYear.replace(/[^0-9]/g, '');
          const appClean = appAy.replace(/[^0-9]/g, '');
          const ayMatched = selClean && appClean
            ? selClean === appClean || selClean.slice(0, 4) === appClean.slice(0, 4) || appAy === selectedAcademicYear
            : appAy === selectedAcademicYear;
          if (!ayMatched) return false;
        }

        return true;
      })
      .map(app => {
        const fullName = (app.applicantName || (app as any).studentName || `${app.firstName || ''} ${app.lastName || ''}`).trim();
        const nameParts = fullName ? fullName.split(' ') : [];
        const rawAppId = String(app.id || '').trim();
        const explicitCode =
          (app as any).admissionNo ||
          (app as any).admissionNumber ||
          app.applicationNo ||
          (app as any).registrationNo ||
          (app as any).registrationNumber ||
          (app as any).applicationNumber ||
          (app as any).studentId ||
          '';
        const regNo = explicitCode || (app.id ? formatConfiguredStudentAdmissionNo(undefined, app.id) : '');
        const resolvedStudentCode =
          (app as any).studentId ||
          (app as any).registrationNo ||
          (app as any).registrationNumber ||
          (app as any).rollNo ||
          '';
        const resolvedAdmNo =
          (app as any).admissionNo ||
          (app as any).admissionNumber ||
          regNo;
        const syntheticId = rawAppId
          ? (rawAppId.startsWith('adm-') ? rawAppId : `adm-${rawAppId}`)
          : `adm-${resolvedAdmNo || fullName}`;
        return {
          id: syntheticId,
          studentId: resolvedStudentCode || resolvedAdmNo,
          registrationNo: (app as any).registrationNo || (app as any).registrationNumber || '',
          registrationNumber: (app as any).registrationNumber || (app as any).registrationNo || '',
          firstName: app.firstName || nameParts[0] || '',
          lastName: app.lastName || nameParts.slice(1).join(' ') || '',
          className: app.appliedClass || (app as any).applyingForClass || (app as any).className || '',
          section: (app as any).section || (app as any).sectionLetter || 'A',
          rollNo: resolvedStudentCode || (regNo ? regNo.replace(/\D/g, '').slice(-3) : ''),
          admissionNo: resolvedAdmNo,
          academicYear: (app as any).academicYear || '',
          fatherName: app.parentName || (app as any).fatherName || '',
          fatherPhone: app.phone || (app as any).fatherMobile || (app as any).parentPhone || '',
          motherName: app.motherName || '',
          motherPhone: app.motherPhone || '',
          email: app.email || '',
          phone: app.phone || '',
          address: [app.addressHouseNo, app.addressStreet, app.addressArea, app.addressCity].filter(Boolean).join(', ') || app.address || '',
          joiningDate: app.joiningDate || app.admissionDate || (app as any).submissionDate || (app as any).applicationDate || '',
          status: 'Active',
          dueFee: 0,
          totalFee: 0,
          paidFee: 0,
          attendancePct: 100,
          gpa: 4.0,
          branch: app.branch || '',
          gender: (app.gender as any) || '',
          dob: app.dob || '',
          bloodGroup: app.bloodGroup || '',
          religion: app.religion || '',
          casteCategory: app.casteCategory || (app as any).category || '',
          category: app.casteCategory || (app as any).category || 'General',
          studentType: app.studentType || '',
          transportRequired: !!app.transportRequired,
          busRoute: app.transportRequired ? (app.busRoute || '') : '',
          pickupPoint: app.transportRequired ? (app.pickupPoint || '') : '',
          dropPoint: app.transportRequired ? (app.dropPoint || '') : '',
          hostelBlock: app.studentType === 'Hosteller' || app.studentType === 'Residential' ? (app.hostelBlock || '') : '',
          hostelRoom: app.studentType === 'Hosteller' || app.studentType === 'Residential' ? (app.hostelRoom || '') : '',
          hostelBed: app.studentType === 'Hosteller' || app.studentType === 'Residential' ? (app.hostelBed || '') : '',
          _hasExplicitCode: Boolean(explicitCode),
        };
      });

    // Match by formatted business codes (ADM/STU/REG) and name+phone/class — never raw DB table PKs
    const existingBusinessCodes = new Set<string>();
    const existingNamePhoneKeys = new Set<string>();
    const existingNameClassKeys = new Set<string>();

    (students || []).forEach((s: any) => {
      [
        s.admissionNo,
        s.admissionNumber,
        s.registrationNo,
        s.registrationNumber,
        s.applicationNo,
        s.studentId,
        s.rollNo,
        s.rollNumber,
      ].forEach(code => {
        const clean = normalizeKey(code);
        if (isFormattedStudentCode(clean)) {
          existingBusinessCodes.add(clean);
        }
      });

      const full =
        `${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase() ||
        normalizeKey(s.studentName || s.name);
      const phone = normalizeKey(s.fatherPhone || s.parentPhone || s.phone);
      const cls = normalizeKey(s.className);
      if (full && phone) existingNamePhoneKeys.add(`${full}|${phone}`);
      if (full && cls) existingNameClassKeys.add(`${full}|${cls}`);
    });

    const seenAdmittedKeys = new Set<string>();
    const newAdmissions = admittedFromApps.filter(s => {
      const codes = [
        (s as any).admissionNo,
        (s as any).registrationNo,
        (s as any).registrationNumber,
        (s as any).studentId,
        (s as any).rollNo,
      ]
        .map(normalizeKey)
        .filter(isFormattedStudentCode);

      if (codes.some(c => existingBusinessCodes.has(c))) return false;

      const full = `${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase();
      const phone = normalizeKey(s.fatherPhone || s.phone);
      const cls = normalizeKey(s.className);
      if (full && phone && existingNamePhoneKeys.has(`${full}|${phone}`)) return false;
      if (!s._hasExplicitCode && full && cls && existingNameClassKeys.has(`${full}|${cls}`)) return false;

      const dedupKey = codes[0] || (full && cls ? `${full}|${cls}` : s.id);
      if (dedupKey && seenAdmittedKeys.has(dedupKey)) return false;
      if (dedupKey) seenAdmittedKeys.add(dedupKey);
      return true;
    });
    const allCombined = [...(students || []), ...newAdmissions];

    const mapped = allCombined.map((s) => {
      const matchedApp = sourceApps.find((a) =>
        (a.admissionNo && a.admissionNo === s.admissionNo) ||
        (a.applicationNo && (a.applicationNo === s.admissionNo || (s as any).applicationNo === a.applicationNo || (s as any).registrationNumber === a.applicationNo)) ||
        ((a as any).registrationNo && ((a as any).registrationNo === s.admissionNo || (s as any).registrationNumber === (a as any).registrationNo)) ||
        (a.applicantName && `${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase() === a.applicantName.trim().toLowerCase())
      );
      const enriched: Student = {
        ...s,
        religion: s.religion || matchedApp?.religion || '',
        casteCategory: s.casteCategory || matchedApp?.casteCategory || (matchedApp as any)?.caste || (matchedApp as any)?.category || (s.category && s.category !== 'General' ? s.category : '') || s.category || 'General',
        category: s.casteCategory || matchedApp?.casteCategory || (matchedApp as any)?.caste || (matchedApp as any)?.category || s.category || 'General',
        bloodGroup: s.bloodGroup || matchedApp?.bloodGroup || 'O+',
      };
      if (!selectedAcademicYear || selectedAcademicYear === 'All') return enriched;
      const historyItem = enriched.academicHistory?.find((h) => h.academicYear === selectedAcademicYear);
      if (historyItem) {
        return {
          ...enriched,
          className: historyItem.className,
          section: historyItem.section,
          rollNo: historyItem.rollNo || enriched.rollNo,
          status: historyItem.status as any,
        };
      }
      return enriched;
    });

    if (isWardenRole) {
      return mapped.filter(s =>
        (s as any).studentType === 'Hosteller' ||
        (s as any).studentType === 'Residential' ||
        (s as any).isHosteller ||
        (s as any).studentType !== 'Day Scholar'
      );
    }

    return mapped;
  }, [students, admissions, applications, selectedBranch, selectedAcademicYear, isWardenRole]);

  // Overall Class Overview dataset dynamically computed from Class Management module & sorted in ascending order
  const classOverviewList = useMemo(() => {
    const activeApiStudents = displayStudents.filter(s => s.status !== 'Completed' && s.status !== 'Alumni');
    const branchFilteredStudents = (selectedBranch && selectedBranch !== 'All Branches')
      ? activeApiStudents.filter(s => !s.branch || s.branch === selectedBranch)
      : activeApiStudents;

    // Map of class name -> list of sections
    const classMap = new Map<string, { className: string; sections: string[] }>();

    if (academicClasses && academicClasses.length > 0) {
      academicClasses.forEach(ac => {
        classMap.set(ac.name, {
          className: ac.name,
          sections: (ac.sections && ac.sections.length > 0) ? [...ac.sections] : ['A', 'B']
        });
      });
    }

    // Dynamically update section and class lists from student records
    branchFilteredStudents.forEach(s => {
      if (s.className) {
        if (!classMap.has(s.className)) {
          classMap.set(s.className, {
            className: s.className,
            sections: s.section ? [s.section] : ['A']
          });
        } else if (s.section) {
          const entry = classMap.get(s.className);
          if (entry && !entry.sections.includes(s.section)) {
            entry.sections.push(s.section);
          }
        }
      }
    });

    const classList = Array.from(classMap.values());

    const overviewItems = classList.map(clsObj => {
      const realClassStudents = branchFilteredStudents.filter(
        s => (s.className || '').toLowerCase() === (clsObj.className || '').toLowerCase()
      );

      // Combine configured sections with any sections present in student records
      const existingStudentSections = Array.from(new Set(realClassStudents.map(s => s.section))).filter(Boolean);
      const allSections = Array.from(new Set([...clsObj.sections, ...existingStudentSections])).sort();

      const sectionDetails = allSections.map(secName => {
        const cleanSec = secName.replace(/^section\s+/i, '').trim().toLowerCase();
        const realSecStudents = realClassStudents.filter(s => {
          const sClean = (s.section || '').replace(/^section\s+/i, '').trim().toLowerCase();
          return sClean === cleanSec || (s.section || '').trim().toLowerCase() === secName.trim().toLowerCase();
        });

        return {
          sectionName: secName,
          count: realSecStudents.length
        };
      });

      const totalClassStudents = sectionDetails.reduce((sum, s) => sum + s.count, 0);

      return {
        className: clsObj.className,
        totalSections: sectionDetails.length,
        totalClassStudents,
        sections: sectionDetails
      };
    });

    // Sort classes in natural ascending order: Nursery -> LKG -> UKG -> Class 1 -> Class 2 ... Class 12
    return overviewItems.sort((a, b) => getClassOrderRank(a.className) - getClassOrderRank(b.className));
  }, [academicClasses, displayStudents, selectedBranch]);

  // Global Summary Cards Metrics
  const summaryMetrics = useMemo(() => {
    const totalClasses = classOverviewList.length;
    const totalSections = classOverviewList.reduce((acc, c) => acc + c.totalSections, 0);
    const activeApiStudents = displayStudents.filter(s => s.status !== 'Completed' && s.status !== 'Alumni');

    const isFilteredBranch = selectedBranch && selectedBranch !== 'All Branches';
    const totalActiveStudents = isFilteredBranch 
      ? activeApiStudents.length 
      : classOverviewList.reduce((acc, c) => acc + c.totalClassStudents, 0);

    const inactiveStudentsCount = displayStudents.filter(s => s.status === 'Inactive').length;
    const newAdmissions = (admissions || []).filter(a => {
      if (!a || a.status === 'Deleted' || (a as any).isDeleted) return false;
      const isBranchMatch = !selectedBranch || selectedBranch === 'All' || selectedBranch === 'All Branches' || 
        (a.branch || (a as any).branchName || '').toLowerCase() === selectedBranch.toLowerCase();
      const st = (a.status || '').toLowerCase().trim();
      return isBranchMatch && (st === 'enrolled' || st === 'admitted' || st === 'active');
    }).length;

    return {
      totalClasses,
      totalSections,
      totalActiveStudents,
      inactiveStudentsCount,
      newAdmissions
    };
  }, [classOverviewList, displayStudents, selectedBranch, admissions]);

  // Landing Page Filter States
  const [searchClassQuery, setSearchClassQuery] = useState('');
  const [searchSectionQuery, setSearchSectionQuery] = useState('');

  // Selected Class & Section Navigation State
  const [selectedClass, setSelectedClass] = useState<string | null>(null);
  const [selectedSection, setSelectedSection] = useState<string | null>(null);

  // Teacher Portal Filter States - STRICTLY assigned classes from Admin Staff Database, Assignments & Timetable
  const teacherAssignedClasses = useMemo(() => {
    const tName = `${teacher.firstName || ''} ${teacher.lastName || ''}`.toLowerCase().trim();

    // Admin Academic Assignments (Class-Teacher or Subject-Teacher mappings)
    const fromAssignments = (teacherAssignments || [])
      .filter((ta: any) => {
        const nameMatch = ta.teacherName && (ta.teacherName.toLowerCase().includes(tName) || tName.includes(ta.teacherName.toLowerCase()));
        const idMatch = ta.teacherId && (String(ta.teacherId) === String(teacher.id) || String(ta.teacherId) === String((teacher as any).empId));
        return nameMatch || idMatch;
      })
      .map((ta: any) => {
        const cls = (ta.className || '').trim();
        const sec = (ta.section || '').trim();
        return sec ? `${cls}-${sec}` : cls;
      });

    // Admin Timetable slots assigned to this teacher
    const fromTimetable = (timetable || [])
      .filter((t: any) => t.teacherName && (t.teacherName.toLowerCase().includes(tName) || tName.includes(t.teacherName.toLowerCase())))
      .map((t: any) => {
        const cls = (t.className || '').trim();
        const sec = (t.section || '').trim();
        return sec ? `${cls}-${sec}` : cls;
      });

    let raw = (teacher as any).assignedClasses || (teacher as any).classes || (teacher as any).assignedClass || [];
    if (typeof raw === 'string') raw = [raw];

    const merged = Array.from(new Set([...raw, ...fromAssignments, ...fromTimetable])).filter(Boolean);

    const cleaned = merged.map((c: any) => {
      let str = String(c || '').trim();
      if (!str.toLowerCase().startsWith('class')) str = `Class ${str}`;
      return str;
    }).filter((c: string) => !c.toLowerCase().includes('nursery') && !c.toLowerCase().includes('lkg') && !c.toLowerCase().includes('ukg'));

    return cleaned.length > 0 ? Array.from(new Set(cleaned)) : [];
  }, [teacher, teacherAssignments, timetable]);

  const [teacherSelectedClass, setTeacherSelectedClass] = useState('All Assigned Classes');
  const [teacherSelectedSection, setTeacherSelectedSection] = useState('All');
  const [teacherHasSearched, setTeacherHasSearched] = useState(false);
  const [teacherCurrentPage, setTeacherCurrentPage] = useState(1);
  const [teacherPageSize, setTeacherPageSize] = useState(10);

  // Dynamic Class options for Teacher Filter - PURE Class names ONLY for assigned workload
  const teacherClassOptions = useMemo(() => {
    const set = new Set<string>();
    (teacherAssignedClasses || []).forEach(ac => {
      let mainCls = ac.split('-')[0].trim();
      if (mainCls) {
        if (!mainCls.toLowerCase().startsWith('class')) {
          mainCls = `Class ${mainCls}`;
        }
        if (!mainCls.toLowerCase().includes('nursery') && !mainCls.toLowerCase().includes('lkg') && !mainCls.toLowerCase().includes('ukg')) {
          set.add(mainCls);
        }
      }
    });
    const list = Array.from(set).sort((a, b) => getClassOrderRank(a) - getClassOrderRank(b));
    return list.length > 0 ? list : [];
  }, [teacherAssignedClasses]);

  // Dynamic Section options for Teacher Filter - STRICTLY assigned sections for selected class
  const rawAssignedSections = useMemo(() => {
    const sections = new Set<string>();
    (teacherAssignedClasses || []).forEach(ac => {
      const parts = ac.split('-');
      let clsName = parts[0].trim();
      if (!clsName.toLowerCase().startsWith('class')) clsName = `Class ${clsName}`;
      const sec = parts[1] ? parts[1].trim() : 'A';

      const selectedClsNum = teacherSelectedClass.replace(/^class\s*/i, '').trim().toLowerCase();
      const clsNum = clsName.replace(/^class\s*/i, '').trim().toLowerCase();

      if (teacherSelectedClass === 'All Assigned Classes' || selectedClsNum === clsNum) {
        sections.add(sec);
      }
    });

    return Array.from(sections).sort();
  }, [teacherAssignedClasses, teacherSelectedClass]);

  const teacherSectionOptions = useMemo(() => {
    if (rawAssignedSections.length >= 2) {
      return ['All', ...rawAssignedSections];
    }
    return rawAssignedSections.length > 0 ? rawAssignedSections : ['A'];
  }, [rawAssignedSections]);

  // Auto-sync section selection: if 2 or more sections show 'All', if only 1 section set to that default teaching section
  useEffect(() => {
    if (rawAssignedSections.length >= 2) {
      setTeacherSelectedSection('All');
    } else if (rawAssignedSections.length === 1) {
      setTeacherSelectedSection(rawAssignedSections[0]);
    } else {
      setTeacherSelectedSection('A');
    }
  }, [teacherSelectedClass, rawAssignedSections]);

  // Roster View Filters
  const [searchName, setSearchName] = useState('');
  const [searchError, setSearchError] = useState<string | undefined>(undefined);
  const [searchAdmNo, setSearchAdmNo] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const handleSearchNameChange = (val: string) => {
    const clamped = val.slice(0, 30);
    setSearchName(clamped);
    setCurrentPage(1);
    if (!clamped.trim()) {
      setSearchError(undefined);
    } else {
      const res = validateSearchQuery(clamped, 30);
      setSearchError(res.isValid ? undefined : res.error);
    }
  };

  const handleClearSearch = () => {
    setSearchName('');
    setSearchError(undefined);
    setCurrentPage(1);
  };

  // Modals state
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [studentToEdit, setStudentToEdit] = useState<Student | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [studentToPromote, setStudentToPromote] = useState<Student | null>(null);
  const [studentToTransfer, setStudentToTransfer] = useState<Student | null>(null);

  // Excel Template Downloader for Student Imports
  const handleDownloadStudentTemplate = () => {
    const data = [
      {
        'Admission No': 'ADM2026-001',
        'First Name': 'Aarav',
        'Last Name': 'Sharma',
        'Class': 'Class 10',
        'Section': 'A',
        'Roll No': '101',
        'Gender': 'Male',
        'Date of Birth': '2012-05-15',
        'Father Name': 'Rajesh Sharma',
        'Father Mobile': '9876543210',
        'Mother Name': 'Sunita Sharma',
        'Email': 'aarav.sharma@gmail.com',
        'Branch': (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || (branches?.[0]?.name || branches?.[0]?.branchName || ''),
        'Student Type': 'Day Scholar',
        'Status': 'Active'
      },
      {
        'Admission No': 'ADM2026-002',
        'First Name': 'Ananya',
        'Last Name': 'Patel',
        'Class': 'Class 10',
        'Section': 'B',
        'Roll No': '102',
        'Gender': 'Female',
        'Date of Birth': '2012-08-20',
        'Father Name': 'Sanjay Patel',
        'Father Mobile': '9876543211',
        'Mother Name': 'Meena Patel',
        'Email': 'ananya.patel@gmail.com',
        'Branch': (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || (branches?.[0]?.name || branches?.[0]?.branchName || ''),
        'Student Type': 'Residential',
        'Status': 'Active'
      }
    ];

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Students_Import_Template');
    XLSX.writeFile(workbook, 'Student_Import_Template.xlsx');
    addToast('info', 'Template Downloaded', 'Sample Excel template downloaded successfully.');
  };
  const [studentToDelete, setStudentToDelete] = useState<Student | null>(null);
  const [activeProfileTab, setActiveProfileTab] = useState<'personal' | 'parents' | 'attendance' | 'academics' | 'behaviour' | 'medical' | 'docs'>('personal');
  const [messageStudent, setMessageStudent] = useState<Student | null>(null);
  const [messageText, setMessageText] = useState('');

  // Filtered Class Overview Grid Items
  const filteredClassOverview = useMemo(() => {
    return classOverviewList.filter(cls => {
      const matchesClassName = !searchClassQuery || cls.className.toLowerCase().includes(searchClassQuery.toLowerCase());
      const matchesSectionName = !searchSectionQuery || cls.sections.some(s => s.sectionName.toLowerCase().includes(searchSectionQuery.toLowerCase()));
      return matchesClassName && matchesSectionName;
    });
  }, [classOverviewList, searchClassQuery, searchSectionQuery]);

  // Handle Section Click interaction
  const handleSelectSectionChip = (className: string, sectionName: string) => {
    setSelectedClass(className);
    setSelectedSection(sectionName);
    setSearchName('');
    setSearchError(undefined);
    setSearchAdmNo('');
    setFilterStatus('All');
    setCurrentPage(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleViewInactiveStudents = () => {
    setSelectedClass('All');
    setSelectedSection('All');
    setFilterStatus('Inactive');
    setSearchName('');
    setSearchError(undefined);
    setSearchAdmNo('');
    setCurrentPage(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackToOverview = () => {
    setSelectedClass(null);
    setSelectedSection(null);
    setSearchName('');
    setSearchError(undefined);
    setSearchAdmNo('');
    setFilterStatus('All');
    setCurrentPage(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Dynamic Roster for selected Class and Section
  const currentSectionRoster = useMemo(() => {
    if (!selectedClass || !selectedSection) return [];

    let activeList = displayStudents.filter(s => s.status !== 'Completed' && s.status !== 'Alumni');

    if (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches') {
      const cleanB = selectedBranch.trim().toLowerCase();
      activeList = activeList.filter(s => !s.branch || s.branch.trim().toLowerCase() === cleanB || cleanB.includes(s.branch.trim().toLowerCase()));
    }

    if (selectedClass === 'All') {
      if (isWardenRole) {
        return activeList.filter(s =>
          (s as any).studentType === 'Hosteller' ||
          (s as any).studentType === 'Residential' ||
          (s as any).isHosteller ||
          (s as any).studentType !== 'Day Scholar'
        );
      }
      return activeList;
    }

    const cleanTargetClass = selectedClass.trim().toLowerCase();
    const cleanTargetSection = selectedSection.replace(/^section\s+/i, '').trim().toLowerCase();

    return activeList.filter(s => {
      const sCls = (s.className || '').trim().toLowerCase();
      const sSec = (s.section || '').replace(/^section\s+/i, '').trim().toLowerCase();
      const matchesClass = sCls === cleanTargetClass;
      const matchesSection = selectedSection === 'All' || sSec === cleanTargetSection || (s.section || '').trim().toLowerCase() === selectedSection.trim().toLowerCase();
      return matchesClass && matchesSection;
    });
  }, [displayStudents, selectedClass, selectedSection, isWardenRole, selectedBranch]);

  // Filtered Roster for Selected Section View
  const filteredRoster = useMemo(() => {
    if (searchError) return [];
    const q = searchName.toLowerCase().trim();
    return currentSectionRoster.filter(s => {
      const fullName = `${s.firstName} ${s.lastName}`.toLowerCase();
      const matchesSearch = !q ||
        fullName.includes(q) ||
        (s.rollNo || '').toLowerCase().includes(q) ||
        (s.admissionNo || '').toLowerCase().includes(q) ||
        (s.fatherPhone || '').toLowerCase().includes(q);
      const matchesAdm = !searchAdmNo || s.admissionNo.toLowerCase().includes(searchAdmNo.toLowerCase()) || s.rollNo.toLowerCase().includes(searchAdmNo.toLowerCase());
      const matchesStatus = filterStatus === 'All' || s.status.toLowerCase() === filterStatus.toLowerCase();
      return matchesSearch && matchesAdm && matchesStatus;
    });
  }, [currentSectionRoster, searchName, searchAdmNo, filterStatus, searchError]);

  const totalPages = Math.ceil(filteredRoster.length / pageSize) || 1;
  const paginatedRoster = filteredRoster.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Teacher portal view (full interactive student directory)
  let teacherView: React.ReactNode = null;
  if (isTeacherRole) {
    // Filter students for teacher
    const myStudents = (displayStudents || []).filter(s => {
      const q = searchName.toLowerCase().trim();
      const matchesQuery = !q || 
        `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) || 
        (s.admissionNo || '').toLowerCase().includes(q) || 
        (s.rollNo || '').toLowerCase().includes(q);

      // STRICT RULE: Student MUST belong to one of the teacher's assigned classes
      const isAssigned = teacherAssignedClasses.some(ac => {
        const cleanAcClass = ac.split('-')[0].replace(/^class\s*/i, '').trim().toLowerCase();
        const sCls = (s.className || '').replace(/^class\s*/i, '').trim().toLowerCase();
        return cleanAcClass === sCls;
      });

      if (!isAssigned) return false;

      // Filter by selected pure class
      let matchesClass = false;
      if (teacherSelectedClass === 'All Assigned Classes') {
        matchesClass = true;
      } else {
        const selectedClsNum = teacherSelectedClass.replace(/^class\s*/i, '').trim().toLowerCase();
        const sClsNum = (s.className || '').replace(/^class\s*/i, '').trim().toLowerCase();
        matchesClass = selectedClsNum === sClsNum;
      }

      // Filter by selected section
      const cleanStudentSection = (s.section || '').replace(/^Section\s+/i, '').trim().toLowerCase();
      const cleanFilterSection = teacherSelectedSection.replace(/^Section\s+/i, '').trim().toLowerCase();

      const matchesSection = teacherSelectedSection === 'All' || 
        cleanStudentSection === cleanFilterSection;

      return matchesQuery && matchesClass && matchesSection;
    });

    const teacherTotalPages = Math.ceil(myStudents.length / teacherPageSize) || 1;
    const paginatedTeacherStudents = myStudents.slice(
      (teacherCurrentPage - 1) * teacherPageSize,
      teacherCurrentPage * teacherPageSize
    );

    teacherView = (
      <div className="space-y-6 animate-in fade-in duration-300 text-xs pb-12">
        {/* Header Cockpit Card */}
        <div className="glass-card py-4 px-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <UserCheck className="w-6 h-6 text-sky-600 shrink-0" />
              Student Directory
            </h2>
            <span className="px-3 py-1 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-extrabold text-xs border border-sky-200 dark:border-sky-800">
              Total: {myStudents.length} Students
            </span>
          </div>

          {/* Quick Filters - Single Line Row */}
          <div className="flex items-center gap-3 flex-wrap md:flex-nowrap">
            <div className="relative w-full sm:w-56">
              <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
                searchError ? 'text-rose-500' : 'text-slate-400'
              }`} />
              <input
                type="text"
                maxLength={30}
                placeholder="Search student or roll no..."
                value={searchName}
                onChange={(e) => {
                  handleSearchNameChange(e.target.value);
                  setTeacherCurrentPage(1);
                }}
                className={`w-full pl-9 pr-3.5 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border ${
                  searchError
                    ? 'border-rose-500 focus:border-rose-500 ring-1 ring-rose-500/20'
                    : 'border-slate-200 dark:border-slate-700 focus:border-sky-500'
                } text-xs font-bold text-slate-900 dark:text-white outline-none`}
              />
            </div>

            {/* Select Class Filter */}
            <div className="relative shrink-0">
              <select
                value={teacherSelectedClass}
                onChange={(e) => {
                  setTeacherSelectedClass(e.target.value);
                  setTeacherCurrentPage(1);
                }}
                className="px-4 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer focus:border-sky-500"
              >
                <option value="All Assigned Classes">All Assigned Classes</option>
                {teacherClassOptions.map((cls) => (
                  <option key={cls} value={cls}>{cls}</option>
                ))}
              </select>
            </div>

            {/* Select Section Filter */}
            <div className="relative shrink-0">
              <select
                value={teacherSelectedSection}
                onChange={(e) => {
                  setTeacherSelectedSection(e.target.value);
                  setTeacherCurrentPage(1);
                }}
                className="px-4 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer focus:border-sky-500"
              >
                {teacherSectionOptions.map((sec) => (
                  <option key={sec} value={sec}>{sec === 'All' ? 'All Sections' : sec.toLowerCase() === 'unassigned' ? 'Unassigned' : `Section ${sec}`}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Table List View for Bulk Students */}
        <div className="glass-card rounded-3xl border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
          {paginatedTeacherStudents.length === 0 ? (
            <div className="text-center py-16 space-y-3">
              <Users className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-sm font-extrabold text-slate-700 dark:text-slate-300">No Students Found</p>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">No student records match your current search query or class filter.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse">
                <thead>
                  <tr className="bg-slate-50/70 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800 text-[10px] uppercase tracking-wider font-extrabold text-slate-400">
                    <th className="py-2 px-3 font-black text-center w-12">S.NO</th>
                    <th className="py-2 px-3 font-black text-center">ADMISSION NO</th>
                    <th className="py-2 px-3 font-black text-center">STUDENT NAME</th>
                    <th className="py-2 px-3 font-black text-center">CLASS & SECTION</th>
                    <th className="py-2 px-3 font-black text-center whitespace-nowrap min-w-[5.5rem]">ROLL NO</th>
                    <th className="py-2 px-3 font-black text-center">PARENT CONTACT</th>
                    <th className="py-2 px-3 font-black text-center">STATUS</th>
                    <th className="py-2 px-3 font-black text-center">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                  {paginatedTeacherStudents.map((st, index) => {
                    const serialNo = (teacherCurrentPage - 1) * teacherPageSize + index + 1;
                    const fullName = `${st.firstName || ''} ${st.lastName || ''}`.trim() || 'Student Record';
                    const parentContactPhone = (st as any).fatherPhone || (st as any).parentPhone || st.phone || (st as any).guardianPhone || (st as any).motherPhone || 'N/A';
                    const rollNumber = st.rollNo || st.admissionNo || 'N/A';
                    const admNo = st.admissionNo || st.rollNo || 'N/A';
                    const displayClass = st.className?.replace(/^Class\s*/i, '') || '10';
                    const displaySection = st.section || 'A';

                    return (
                      <tr key={st.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors group">
                        <td className="py-3 px-4 text-center font-mono font-bold text-slate-500">
                          {serialNo}
                        </td>
                        <td className="py-3 px-4 text-center font-mono font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap min-w-[5.5rem]">
                          {admNo}
                        </td>
                        <td className="py-3 px-4 text-center font-bold text-slate-900 dark:text-white">
                          {fullName}
                        </td>
                        <td className="py-3 px-4 text-center font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-black text-[11px]">
                            Class {displayClass}-{displaySection}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center font-mono font-extrabold text-slate-700 dark:text-slate-300 whitespace-nowrap min-w-[5.5rem]">
                          #{rollNumber}
                        </td>
                        <td className="py-3 px-4 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                          {parentContactPhone}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-black text-[9.5px] border border-emerald-200 dark:border-emerald-800 inline-block">
                            ACTIVE
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            onClick={() => setSelectedStudent(st)}
                            className="p-2 rounded-xl bg-sky-50 hover:bg-sky-600 text-sky-600 hover:text-white dark:bg-sky-950/50 dark:text-sky-400 dark:hover:bg-sky-600 dark:hover:text-white transition-all cursor-pointer inline-flex items-center justify-center border border-sky-200/80 dark:border-sky-800 shadow-2xs"
                            title="View Student Profile"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Footer Pagination matching Admin Admissions Style */}
          {myStudents.length > 0 && (
            <div className="px-4 pb-3">
              <Pagination
                currentPage={teacherCurrentPage}
                totalItems={myStudents.length}
                itemsPerPage={teacherPageSize}
                onPageChange={setTeacherCurrentPage}
                onItemsPerPageChange={(n) => { setTeacherPageSize(n); setTeacherCurrentPage(1); }}
                label="students"
              />
            </div>
          )}
        </div>

        {/* Student Profile Drawer */}
        {selectedStudent && (
          <StudentProfileDrawer
            student={selectedStudent}
            isOpen={!!selectedStudent}
            onClose={() => setSelectedStudent(null)}
            onEdit={() => {
              setStudentToEdit(selectedStudent);
              setIsEditOpen(true);
            }}
            onPromote={() => setStudentToPromote(selectedStudent)}
            onTransfer={() => setStudentToTransfer(selectedStudent)}
            onDelete={() => setStudentToDelete(selectedStudent)}
          />
        )}
      </div>
    );
  }

  // Warden Portal View (Hostel Resident Student Directory)
  const [wardenSelectedFloor, setWardenSelectedFloor] = useState<string>('All Floors');
  const [wardenSelectedRoom, setWardenSelectedRoom] = useState<string>('All Rooms');
  const [wardenSelectedClass, setWardenSelectedClass] = useState<string>('All Classes');
  const [wardenSearchQuery, setWardenSearchQuery] = useState<string>('');
  const [wardenCurrentPage, setWardenCurrentPage] = useState<number>(1);
  const [wardenPageSize, setWardenPageSize] = useState<number>(10);

  const wardenTargetBlocks = useMemo(() => {
    if (!isWardenRole) return hostelBlocks;
    if (!hostelBlocks || hostelBlocks.length === 0) return [];

    const uName = (user?.name || '').toLowerCase().trim();
    const uFirst = uName ? uName.split(' ')[0] : '';
    const uEmail = (user?.email || '').toLowerCase().trim();
    const uEmpId = ((user as any)?.empId || (user as any)?.employeeId || '').toLowerCase().trim();

    // 1. Check wardens allocation records first
    const myWardenAllocations = (wardens || []).filter(w => {
      const wEmail = (w.emailAddress || w.email || '').toLowerCase().trim();
      const wEmpId = (w.employeeId || w.empId || '').toLowerCase().trim();
      const wName = (w.wardenName || w.name || '').toLowerCase().trim();
      if (uEmpId && wEmpId && uEmpId === wEmpId) return true;
      if (uEmail && wEmail && uEmail === wEmail) return true;
      if (uName && wName && (uName === wName || wName.includes(uName) || uName.includes(wName))) return true;
      return false;
    });

    if (myWardenAllocations.length > 0) {
      const assignedHostelIds = new Set(myWardenAllocations.map(w => String(w.hostelId)));
      const assignedHostelNames = new Set(myWardenAllocations.map(w => (w.hostelName || '').toLowerCase().trim()));
      const matched = hostelBlocks.filter(b =>
        assignedHostelIds.has(String(b.hostelId || b.id)) ||
        assignedHostelNames.has((b.hostelName || b.name || '').toLowerCase().trim())
      );
      if (matched.length > 0) return matched;
      return myWardenAllocations.map(w => ({
        id: w.hostelId,
        hostelId: w.hostelId,
        name: w.hostelName,
        hostelName: w.hostelName
      }));
    }

    // 2. Direct match on block's warden field
    const directlyAssigned = hostelBlocks.filter(b => {
      const wName = (b.wardenName || (b as any).warden || '').toLowerCase().trim();
      const wEmail = (b.email || (b as any).wardenEmail || '').toLowerCase().trim();
      if (!wName || wName.includes('unassigned')) return false;
      if (uEmail && wEmail && uEmail === wEmail) return true;
      if (uName && wName && (wName === uName || (uFirst && wName.includes(uFirst)))) return true;
      return false;
    });

    if (directlyAssigned.length > 0) return directlyAssigned;

    // Strict: If not assigned, return empty array. DO NOT default to any block!
    return [];
  }, [hostelBlocks, wardens, isWardenRole, user]);

  const wardenAssignedBlock = useMemo(() => {
    return wardenTargetBlocks.length > 0 ? wardenTargetBlocks[0] : null;
  }, [wardenTargetBlocks]);

  useEffect(() => {
    if (isWardenRole) {
      if (wardenTargetBlocks.length > 0) {
        const firstId = String(wardenTargetBlocks[0]?.hostelId || wardenTargetBlocks[0]?.id || '');
        if (firstId && (wardenSelectedBlockId === 'All' || !wardenSelectedBlockId || !wardenTargetBlocks.some(b => String(b.hostelId || b.id) === wardenSelectedBlockId))) {
          setWardenSelectedBlockId(firstId);
        }
      } else {
        setWardenSelectedBlockId('');
      }
    }
  }, [isWardenRole, wardenTargetBlocks, wardenSelectedBlockId]);

  const wardenAssignedBlockName = useMemo(() => {
    if (wardenAssignedBlock) {
      return wardenAssignedBlock.hostelName || wardenAssignedBlock.name || 'Assigned Block';
    }
    return 'No Block Assigned';
  }, [wardenAssignedBlock]);

  const wardenHostelStudents = useMemo(() => {
    // If user is a warden with no assigned blocks, they have 0 resident students
    if (isWardenRole && wardenTargetBlocks.length === 0) {
      return [];
    }

    const activeBlockId = (wardenSelectedBlockId && wardenSelectedBlockId !== 'All')
      ? wardenSelectedBlockId
      : (wardenTargetBlocks?.[0] ? String(wardenTargetBlocks[0]?.hostelId || wardenTargetBlocks[0]?.id || '') : '');

    if (!activeBlockId && isWardenRole) {
      return [];
    }

    const selectedBlockObj = hostelBlocks.find(b => String(b.hostelId || b.id) === activeBlockId) || wardenAssignedBlock;
    if (!selectedBlockObj && isWardenRole) {
      return [];
    }

    const targetBlockName = (selectedBlockObj?.hostelName || selectedBlockObj?.name || '').toLowerCase().trim();

    const matchesBlockName = (nameA?: string, nameB?: string) => {
      if (!nameA || !nameB) return false;
      const a = nameA.toLowerCase().trim();
      const b = nameB.toLowerCase().trim();
      if (a === b || a.includes(b) || b.includes(a)) return true;
      const aClean = a.replace(/\s*(block|hostel|bhawan|bhavan|residence)\s*/gi, ' ').trim();
      const bClean = b.replace(/\s*(block|hostel|bhawan|bhavan|residence)\s*/gi, ' ').trim();
      if (aClean && bClean && (aClean === bClean || aClean.includes(bClean) || bClean.includes(aClean))) return true;
      return false;
    };

    // Get active allocations for target block
    const targetAllocations = allocations.filter(a => {
      if (!a || a.status === 'Vacated' || a.status === 'Inactive') return false;
      if (!activeBlockId || activeBlockId === 'All') return !isWardenRole;
      if (a.hostelId && String(a.hostelId) === String(activeBlockId)) return true;
      if (targetBlockName && matchesBlockName(a.hostelName, targetBlockName)) return true;
      return false;
    });

    const allocatedStudentKeys = new Set<string>();
    targetAllocations.forEach(a => {
      if (a.studentId) allocatedStudentKeys.add(String(a.studentId).toLowerCase().trim());
      if (a.admissionNo) allocatedStudentKeys.add(String(a.admissionNo).toLowerCase().trim());
      if (a.studentName) allocatedStudentKeys.add(String(a.studentName).toLowerCase().trim());
    });

    const rosterStudents: any[] = [];
    const seenStudentKeys = new Set<string>();

    // 1. Direct matched students from apiStudents
    apiStudents.forEach(s => {
      if (s.status === 'Completed' || s.status === 'Alumni') return;

      const sId = String(s.id || '').toLowerCase().trim();
      const sAdm = String(s.admissionNo || '').toLowerCase().trim();
      const sRoll = String(s.rollNo || '').toLowerCase().trim();
      const sStuId = String((s as any).studentId || '').toLowerCase().trim();
      const sName = `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase().trim();
      const hBlock = String((s as any).hostelBlock || (s as any).blockName || (s as any).hostelName || '').toLowerCase().trim();

      const hasDirectAllocation = allocatedStudentKeys.has(sId) || allocatedStudentKeys.has(sAdm) || allocatedStudentKeys.has(sName) || allocatedStudentKeys.has(sRoll) || allocatedStudentKeys.has(sStuId);
      const isTargetBlockExplicit = targetBlockName && matchesBlockName(hBlock, targetBlockName);

      const isMatch = hasDirectAllocation || isTargetBlockExplicit;

      if (isMatch) {
        const isAlreadyAdded = (sAdm && seenStudentKeys.has(sAdm)) ||
                               (sId && seenStudentKeys.has(sId)) ||
                               (sRoll && seenStudentKeys.has(sRoll)) ||
                               (sStuId && seenStudentKeys.has(sStuId)) ||
                               (sName && seenStudentKeys.has(sName));
        if (!isAlreadyAdded) {
          if (sAdm) seenStudentKeys.add(sAdm);
          if (sId) seenStudentKeys.add(sId);
          if (sRoll) seenStudentKeys.add(sRoll);
          if (sStuId) seenStudentKeys.add(sStuId);
          if (sName) seenStudentKeys.add(sName);
          rosterStudents.push(s);
        }
      }
    });

    // 2. Synthesize active allocations not found in apiStudents
    targetAllocations.forEach((alloc, idx) => {
      const sAdm = String(alloc.admissionNo || '').toLowerCase().trim();
      const sId = String(alloc.studentId || '').toLowerCase().trim();
      const sName = String(alloc.studentName || '').toLowerCase().trim();

      if ((sAdm && seenStudentKeys.has(sAdm)) || (sId && seenStudentKeys.has(sId)) || (sName && seenStudentKeys.has(sName))) {
        return;
      }

      // Check if matches any existing student in apiStudents
      const matchedApiStudent = apiStudents.find(st => {
        const stId = String(st.id || '').toLowerCase().trim();
        const stAdm = String(st.admissionNo || '').toLowerCase().trim();
        const stRoll = String(st.rollNo || '').toLowerCase().trim();
        const stStuId = String((st as any).studentId || '').toLowerCase().trim();
        const stName = `${st.firstName || ''} ${st.lastName || ''}`.toLowerCase().trim();
        return (sId && (stId === sId || stAdm === sId || stRoll === sId || stStuId === sId)) ||
               (sAdm && (stId === sAdm || stAdm === sAdm || stRoll === sAdm || stStuId === sAdm)) ||
               (sName && stName === sName);
      });

      if (matchedApiStudent) {
        const mId = String(matchedApiStudent.id || '').toLowerCase().trim();
        const mAdm = String(matchedApiStudent.admissionNo || '').toLowerCase().trim();
        const mRoll = String(matchedApiStudent.rollNo || '').toLowerCase().trim();
        const mStuId = String((matchedApiStudent as any).studentId || '').toLowerCase().trim();
        const mName = `${matchedApiStudent.firstName || ''} ${matchedApiStudent.lastName || ''}`.toLowerCase().trim();
        if ((mId && seenStudentKeys.has(mId)) || (mAdm && seenStudentKeys.has(mAdm)) || (mRoll && seenStudentKeys.has(mRoll)) || (mStuId && seenStudentKeys.has(mStuId)) || (mName && seenStudentKeys.has(mName))) {
          return;
        }
        if (mId) seenStudentKeys.add(mId);
        if (mAdm) seenStudentKeys.add(mAdm);
        if (mRoll) seenStudentKeys.add(mRoll);
        if (mStuId) seenStudentKeys.add(mStuId);
        if (mName) seenStudentKeys.add(mName);
        rosterStudents.push(matchedApiStudent);
        return;
      }

      if (sAdm) seenStudentKeys.add(sAdm);
      if (sId) seenStudentKeys.add(sId);
      if (sName) seenStudentKeys.add(sName);

      const nameParts = (alloc.studentName || 'Hostel Student').split(' ');
      const fallbackStuId = alloc.admissionNo || (alloc as any).studentCode || (alloc as any).rollNo || (alloc.studentId && !String(alloc.studentId).startsWith('hst_') ? `STU-2026-${String(alloc.studentId).padStart(4, '0')}` : `STU-HST-${String(idx + 1).padStart(4, '0')}`);
      rosterStudents.push({
        id: String(alloc.studentId || `hst_${idx + 1}`),
        studentId: fallbackStuId,
        admissionNo: fallbackStuId,
        rollNo: fallbackStuId,
        firstName: nameParts[0] || 'Hostel',
        lastName: nameParts.slice(1).join(' ') || 'Student',
        className: (alloc as any).className || 'Class 1',
        section: (alloc as any).section || 'A',
        studentType: 'Hosteller',
        status: 'Active',
        hostelBlock: alloc.hostelName || selectedBlockObj?.hostelName || '',
        roomNumber: alloc.roomNumber || '101',
        bedNumber: alloc.bedNumber || 'BED-1',
        joiningDate: alloc.joiningDate,
        parentPhone: (alloc as any).contactNumber || (alloc as any).parentPhone || '9876543210',
        fatherName: (alloc as any).parentName || 'Parent / Guardian',
      } as any);
    });

    return rosterStudents.filter(s => {
      const matchesClass = wardenSelectedClass === 'All Classes' || s.className.toLowerCase() === wardenSelectedClass.toLowerCase();

      const sId = String(s.id || '').toLowerCase().trim();
      const sAdm = String(s.admissionNo || '').toLowerCase().trim();
      const sRoll = String(s.rollNo || '').toLowerCase().trim();
      const sStuId = String((s as any).studentId || '').toLowerCase().trim();
      const sFullName = `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase().trim();
      const alloc = targetAllocations.find(a => {
        const aId = String(a.studentId || '').toLowerCase().trim();
        const aAdm = String(a.admissionNo || '').toLowerCase().trim();
        const aName = String(a.studentName || '').toLowerCase().trim();
        return (aId && (aId === sId || aId === sAdm || aId === sRoll || aId === sStuId)) ||
               (aAdm && (aAdm === sAdm || aAdm === sId || aAdm === sRoll || aAdm === sStuId)) ||
               (aName && aName === sFullName);
      });

      const rawRoom = String((alloc?.roomNumber || (s as any).roomNumber || (s as any).roomNo || (s as any).room || '')).trim().replace(/^Room\s*#/i, '');
      const rawFloor = String(alloc?.floorLevel || (s as any).floorLevel || (s as any).floor || '').trim();
      let sFloor = rawFloor;
      if (!sFloor && rawRoom) {
        if (rawRoom.startsWith('0')) sFloor = 'Ground Floor';
        else if (rawRoom.startsWith('1')) sFloor = '1st Floor';
        else if (rawRoom.startsWith('2')) sFloor = '2nd Floor';
        else if (rawRoom.startsWith('3')) sFloor = '3rd Floor';
      }

      let matchesFloor = wardenSelectedFloor === 'All Floors';
      if (!matchesFloor) {
        const targetFl = wardenSelectedFloor.toLowerCase();
        const currentFl = sFloor.toLowerCase();
        if (currentFl && currentFl.includes(targetFl)) {
          matchesFloor = true;
        } else if (targetFl.includes('1st') && (currentFl.includes('1st') || rawRoom.startsWith('1') || rawRoom.startsWith('0'))) {
          matchesFloor = true;
        } else if (targetFl.includes('2nd') && (currentFl.includes('2nd') || rawRoom.startsWith('2'))) {
          matchesFloor = true;
        } else if (targetFl.includes('3rd') && (currentFl.includes('3rd') || rawRoom.startsWith('3'))) {
          matchesFloor = true;
        } else if (targetFl.includes('ground') && (currentFl.includes('ground') || rawRoom.startsWith('0'))) {
          matchesFloor = true;
        }
      }

      let matchesRoom = wardenSelectedRoom === 'All Rooms';
      if (!matchesRoom) {
        const cleanRoomFilter = wardenSelectedRoom.replace(/^Room\s*(?:No\s*-\s*|#)/i, '').trim().toLowerCase();
        const cleanStudentRoom = rawRoom.toLowerCase();
        if (cleanStudentRoom && (cleanStudentRoom === cleanRoomFilter || cleanStudentRoom.includes(cleanRoomFilter) || cleanRoomFilter.includes(cleanStudentRoom))) {
          matchesRoom = true;
        }
      }

      const fullName = `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase();
      const q = wardenSearchQuery.trim().toLowerCase();
      const dispId = getDisplayStudentId(s).toLowerCase();
      const matchesSearch = !q || fullName.includes(q) || dispId.includes(q) || (s.admissionNo || '').toLowerCase().includes(q) || (s.rollNo || '').toLowerCase().includes(q) || String(s.id || '').toLowerCase().includes(q);

      return matchesClass && matchesFloor && matchesRoom && matchesSearch;
    });
  }, [apiStudents, allocations, hostelBlocks, wardenTargetBlocks, wardenAssignedBlock, wardenSelectedBlockId, wardenSelectedClass, wardenSelectedFloor, wardenSelectedRoom, wardenSearchQuery]);

  const wardenTotalPages = Math.ceil(wardenHostelStudents.length / wardenPageSize) || 1;
  const wardenPaginatedStudents = wardenHostelStudents.slice((wardenCurrentPage - 1) * wardenPageSize, wardenCurrentPage * wardenPageSize);

  // Available Floor Options
  const wardenFloorOptions = useMemo(() => {
    if (isWardenRole && wardenTargetBlocks.length === 0) return ['All Floors'];
    const floorsSet = new Set<string>();
    wardenHostelStudents.forEach(s => {
      const sId = String(s.id || '').toLowerCase().trim();
      const sAdm = String(s.admissionNo || '').toLowerCase().trim();
      const alloc = allocations.find(a =>
        (a.studentId && String(a.studentId).toLowerCase().trim() === sId) ||
        (a.admissionNo && String(a.admissionNo).toLowerCase().trim() === sAdm)
      );
      const rawRoom = String((alloc?.roomNumber || (s as any).roomNumber || (s as any).roomNo || (s as any).room || '')).trim().replace(/^Room\s*#/i, '');
      const rawFloor = String(alloc?.floorLevel || (s as any).floorLevel || (s as any).floor || '').trim();
      let fl = (rawFloor && rawFloor.toUpperCase() !== 'N/A') ? rawFloor : '';
      if (!fl && rawRoom && rawRoom.toUpperCase() !== 'N/A') {
        if (rawRoom.startsWith('0')) fl = 'Ground Floor';
        else if (rawRoom.startsWith('1')) fl = '1st Floor';
        else if (rawRoom.startsWith('2')) fl = '2nd Floor';
        else if (rawRoom.startsWith('3')) fl = '3rd Floor';
      }
      if (fl && fl.toUpperCase() !== 'N/A' && fl.toLowerCase() !== 'undefined' && fl.toLowerCase() !== 'null') {
        floorsSet.add(fl);
      }
    });
    const list = Array.from(floorsSet).filter(f => f && f.toUpperCase() !== 'N/A').sort();
    return ['All Floors', ...list];
  }, [isWardenRole, wardenTargetBlocks, wardenHostelStudents, allocations]);

  // Available Room Options
  const wardenRoomOptions = useMemo(() => {
    if (isWardenRole && wardenTargetBlocks.length === 0) return ['All Rooms'];
    const roomsSet = new Set<string>();
    wardenHostelStudents.forEach(s => {
      const sId = String(s.id || '').toLowerCase().trim();
      const sAdm = String(s.admissionNo || '').toLowerCase().trim();
      const alloc = allocations.find(a =>
        (a.studentId && String(a.studentId).toLowerCase().trim() === sId) ||
        (a.admissionNo && String(a.admissionNo).toLowerCase().trim() === sAdm)
      );
      const rm = String((alloc?.roomNumber || (s as any).roomNumber || (s as any).roomNo || (s as any).room || '')).trim().replace(/^Room\s*(?:No\s*-\s*|#)/i, '');
      if (rm && rm.toUpperCase() !== 'N/A' && rm.toLowerCase() !== 'undefined' && rm.toLowerCase() !== 'null') {
        roomsSet.add(formatRoomNumber(rm));
      }
    });
    const list = Array.from(roomsSet).filter(r => r && !r.toUpperCase().includes('N/A')).sort();
    return ['All Rooms', ...list];
  }, [isWardenRole, wardenTargetBlocks, wardenHostelStudents, allocations]);

  // Available Classes
  const wardenClassOptions = useMemo(() => {
    const classesSet = new Set<string>();
    apiStudents.forEach(s => {
      if (s.className) classesSet.add(s.className);
    });
    const list = Array.from(classesSet).sort((a, b) => getClassOrderRank(a) - getClassOrderRank(b));
    return ['All Classes', ...list];
  }, [apiStudents]);

  if (isTeacherRole) return teacherView;

  if (isWardenRole) {
    return (
      <div className="space-y-3.5 animate-in fade-in duration-200 pb-6">
        {/* Warden Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Home className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              Hostel Students
            </h1>
          </div>
          <ExportButton
            disabled={isWardenRole && (wardenTargetBlocks.length === 0 || wardenHostelStudents.length === 0)}
            data={wardenHostelStudents.map(s => ({
              'Student ID': getDisplayStudentId(s),
              'Student Name': `${s.firstName || ''} ${s.lastName || ''}`.trim(),
              'Class & Section': `${s.className || ''} - ${s.section || ''}`,
              'Hostel Block': (s as any).hostelBlock || (s as any).hostelName || wardenAssignedBlockName || '-',
              'Room & Bed': `Room: ${(s as any).roomNumber || (s as any).roomNo || '101'} • Bed: ${(s as any).bedNumber || (s as any).bedNo || 'BED-1'}`,
              'Guardian Contact': s.fatherPhone || s.guardianPhone || s.contactPhone || '9876543210',
              'Status': s.status || 'Active'
            }))}
            filename="hostel_students"
          />
        </div>

        {/* Warden Filters Bar */}
        <div className="glass-card p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
          <div className="flex flex-col md:flex-row items-center justify-between gap-3">
            {/* Search Input on Left */}
            <div className="relative w-full md:w-72 lg:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search..."
                disabled={isWardenRole && wardenTargetBlocks.length === 0}
                value={wardenSearchQuery}
                onChange={e => { setWardenSearchQuery(e.target.value); setWardenCurrentPage(1); }}
                className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 transition-all h-[34px] disabled:opacity-50 disabled:cursor-not-allowed"
              />
            </div>

            {/* Neat Filter Group on Right Side */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 w-full md:w-auto">
              {wardenTargetBlocks.length > 0 ? (
                <select
                  value={wardenSelectedBlockId || (wardenTargetBlocks?.[0] ? String(wardenTargetBlocks[0]?.hostelId || wardenTargetBlocks[0]?.id || '') : '')}
                  onChange={e => { setWardenSelectedBlockId(e.target.value); setWardenCurrentPage(1); }}
                  className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none cursor-pointer h-[34px] hover:border-sky-400 focus:border-sky-500 transition-colors"
                >
                  {!isWardenRole && <option value="All">All Hostel Blocks</option>}
                  {wardenTargetBlocks.map(b => (
                    <option key={b.hostelId || b.id} value={String(b.hostelId || b.id)}>
                      {b.hostelName || b.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900/40 text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5 h-[34px] truncate">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                  No Block Assigned
                </div>
              )}

              {/* Floor Filter */}
              <select
                disabled={isWardenRole && wardenTargetBlocks.length === 0}
                value={wardenSelectedFloor}
                onChange={e => { setWardenSelectedFloor(e.target.value); setWardenCurrentPage(1); }}
                className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none cursor-pointer h-[34px] hover:border-sky-400 focus:border-sky-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {wardenFloorOptions.map(f => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>

              {/* Room Filter */}
              <select
                disabled={isWardenRole && wardenTargetBlocks.length === 0}
                value={wardenSelectedRoom}
                onChange={e => { setWardenSelectedRoom(e.target.value); setWardenCurrentPage(1); }}
                className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none cursor-pointer h-[34px] hover:border-sky-400 focus:border-sky-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {wardenRoomOptions.map(r => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>

              {(wardenSelectedFloor !== 'All Floors' || wardenSelectedRoom !== 'All Rooms' || wardenSearchQuery) && (
                <button
                  onClick={() => {
                    setWardenSelectedFloor('All Floors');
                    setWardenSelectedRoom('All Rooms');
                    setWardenSearchQuery('');
                    setWardenCurrentPage(1);
                  }}
                  className="px-3 py-2 rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400 font-bold hover:bg-rose-100 transition-colors text-xs cursor-pointer h-[34px]"
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>

          {/* Active Filter Status */}
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-500 border-t border-slate-100 dark:border-slate-800 pt-2.5">
            <span>
              Showing <strong className="text-slate-900 dark:text-white">{wardenHostelStudents.length}</strong> Resident Hostel Students
              {isWardenRole && wardenTargetBlocks.length === 0 && (
                <span className="ml-2 text-amber-600 dark:text-amber-400 font-bold">(No Block Assigned)</span>
              )}
            </span>
          </div>
        </div>

        {/* Hostel Students Roster Table */}
        <div className="glass-card rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-center border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 font-extrabold uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">
                  <th className="py-2.5 px-3 text-center">Student ID</th>
                  <th className="py-2.5 px-3 text-center">Student Name</th>
                  <th className="py-2.5 px-3 text-center">Class & Sec</th>
                  <th className="py-2.5 px-3 text-center">Hostel Block & Room</th>
                  <th className="py-2.5 px-3 text-center">Guardian Contact</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                {wardenPaginatedStudents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-slate-400 font-bold">
                      {isWardenRole && wardenTargetBlocks.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-2 py-6 text-slate-400">
                          <AlertCircle className="w-8 h-8 text-amber-500" />
                          <p className="text-sm font-black text-slate-700 dark:text-slate-200">No Hostel Block Assigned</p>
                          <p className="text-xs text-slate-500 font-normal max-w-md">No hostel block is currently assigned to your account. Please contact an administrator to assign a hostel block to view resident students.</p>
                        </div>
                      ) : (
                        "No hostel resident students match the selected block and class filters."
                      )}
                    </td>
                  </tr>
                ) : (
                  wardenPaginatedStudents.map(s => {
                    const matchingAlloc = allocations.find(a =>
                      a && (
                        String(a.studentId).toLowerCase().trim() === String(s.id).toLowerCase().trim() ||
                        String(a.admissionNo).toLowerCase().trim() === String(s.admissionNo).toLowerCase().trim() ||
                        String(a.studentName).toLowerCase().trim() === `${s.firstName} ${s.lastName}`.toLowerCase().trim()
                      )
                    );
                    const displayBlock = matchingAlloc?.hostelName || (s as any).hostelBlock || (s as any).blockName || wardenAssignedBlockName || 'Hostel Block';
                    const displayRoom = matchingAlloc?.roomNumber || (s as any).roomNo || (s as any).roomNumber || '101';
                    const displayBed = matchingAlloc?.bedNumber || (s as any).bedNo || (s as any).bedNumber || 'BED-1';

                    return (
                      <tr key={s.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-2.5 px-3 font-mono font-bold text-brand-600 dark:text-brand-400 text-center whitespace-nowrap">
                          {getDisplayStudentId(s)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="font-bold text-slate-900 dark:text-white block">{s.firstName} {s.lastName}</span>
                          <span className="text-[10px] text-sky-600 dark:text-sky-400 font-semibold block">Residential / Hosteller</span>
                        </td>
                        <td className="py-2.5 px-3 font-extrabold text-slate-800 dark:text-slate-200 text-center">
                          {s.className} - {s.section}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="flex flex-col items-center justify-center">
                            <span className="font-extrabold text-slate-900 dark:text-white">
                              {displayBlock}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              Room: {displayRoom} • Bed: {displayBed}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 font-mono text-center">
                          {s.fatherPhone || s.guardianPhone || s.contactPhone || '9876543210'}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 font-extrabold text-[10px] border border-emerald-200 dark:border-emerald-900/40">
                            {s.status || 'Active'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            onClick={() => setSelectedStudent(s)}
                            title="View Profile"
                            className="p-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-bold hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors text-xs cursor-pointer inline-flex items-center justify-center hover:scale-105 active:scale-95"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Table Pagination */}
          {wardenHostelStudents.length > 0 && (
            <div className="px-4 pb-3">
              <Pagination
                currentPage={wardenCurrentPage}
                totalItems={wardenHostelStudents.length}
                itemsPerPage={wardenPageSize}
                onPageChange={setWardenCurrentPage}
                onItemsPerPageChange={(n) => { setWardenPageSize(n); setWardenCurrentPage(1); }}
                label="Hostel Students"
              />
            </div>
          )}
        </div>

        {/* Student Profile Drawer */}
        {selectedStudent && (
          <StudentProfileDrawer
            student={selectedStudent}
            isOpen={!!selectedStudent}
            onClose={() => setSelectedStudent(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200 pb-12">
      
      {/* ---------------------------------------------------- */}
      {/* LANDING PAGE VIEW: CLASS & SECTION OVERVIEW GRID     */}
      {/* (DISPLAYED WHEN NO SECTION IS SELECTED)               */}
      {/* ---------------------------------------------------- */}
      {!selectedClass && !selectedSection ? (
        <div className="space-y-6">

          {/* PAGE TITLE HEADER */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200/60 dark:border-slate-800 bg-gradient-to-r from-sky-50/70 to-white dark:from-slate-900 dark:to-slate-900 px-4 py-2.5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-sm">
                <School className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  Student Directory
                </h1>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canImportStudents && (
                <button
                  onClick={() => setIsImportModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[var(--primary-color)] hover:text-[var(--primary-color)] active:ring-2 active:ring-[var(--primary-color)]/20 text-slate-700 dark:text-slate-200 px-3.5 py-2 text-xs font-semibold shadow-xs cursor-pointer transition"
                  title="Upload Excel / Import Records"
                >
                  <Upload className="h-4 w-4 text-[var(--primary-color)]" /> Upload Excel / Import
                </button>
              )}
              {onNavigate && canAddStudent && (
                <button
                  onClick={() => onNavigate('admissions')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary-color)] hover:brightness-110 active:scale-[0.98] text-white px-4 py-2 text-xs font-semibold shadow-sm cursor-pointer transition"
                >
                  <Plus className="h-4 w-4" /> Add Student
                </button>
              )}
            </div>
          </div>

          {/* SUMMARY METRIC CARDS */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {/* Total Classes */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-sky-100/80 dark:border-slate-800 bg-gradient-to-br from-sky-50/95 via-sky-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-sky-300 dark:hover:border-[var(--primary-color)] hover:shadow-md">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Total Classes</p>
                <p className="mt-0.5 text-lg font-extrabold text-[#172334] dark:text-white leading-tight">{summaryMetrics.totalClasses}</p>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#087bae] text-white shadow-md shadow-sky-500/20">
                <School className="h-4 w-4" />
              </div>
            </div>

            {/* Total Sections */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-indigo-100/80 dark:border-slate-800 bg-gradient-to-br from-indigo-50/95 via-indigo-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-300 dark:hover:border-[var(--primary-color)] hover:shadow-md">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Total Sections</p>
                <p className="mt-0.5 text-lg font-extrabold text-[#172334] dark:text-white leading-tight">{summaryMetrics.totalSections}</p>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500 text-white shadow-md shadow-indigo-500/20">
                <BookOpen className="h-4 w-4" />
              </div>
            </div>

            {/* Total Active Students */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-emerald-100/80 dark:border-slate-800 bg-gradient-to-br from-emerald-50/95 via-emerald-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-emerald-300 dark:hover:border-[var(--primary-color)] hover:shadow-md">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Active Students</p>
                <p className="mt-0.5 text-lg font-extrabold text-[#172334] dark:text-white leading-tight">{summaryMetrics.totalActiveStudents.toLocaleString()}</p>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-md shadow-emerald-500/20">
                <Users className="h-4 w-4" />
              </div>
            </div>

            {/* Inactive Students (Clickable to view inactive roster) */}
            <button
              type="button"
              onClick={handleViewInactiveStudents}
              className="flex items-center justify-between gap-4 rounded-xl border border-rose-100/80 dark:border-slate-800 bg-gradient-to-br from-rose-50/95 via-rose-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-rose-300 dark:hover:border-[var(--primary-color)] hover:shadow-md active:ring-2 active:ring-rose-500/20 cursor-pointer"
              title="Click to view all inactive students"
            >
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Inactive Students</p>
                <p className="mt-0.5 text-lg font-extrabold text-[#172334] dark:text-white leading-tight">{summaryMetrics.inactiveStudentsCount}</p>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-500 text-white shadow-md shadow-rose-500/20">
                <UserX className="h-4 w-4" />
              </div>
            </button>

            {/* New Admissions */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-amber-100/80 dark:border-slate-800 bg-gradient-to-br from-amber-50/95 via-amber-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-amber-300 dark:hover:border-[var(--primary-color)] hover:shadow-md">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">New Admissions</p>
                <p className="mt-0.5 text-lg font-extrabold text-[#172334] dark:text-white leading-tight">{summaryMetrics.newAdmissions}</p>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-white shadow-md shadow-amber-500/20">
                <Sparkles className="h-4 w-4" />
              </div>
            </div>
          </div>

          {/* CLASS & SECTION OVERVIEW CARD GRID */}
          <div className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  Classes & Sections Overview
                </h2>
              </div>
              <div className="relative w-full md:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-2rem)/3)] xl:w-[calc((100%-3rem)/4)] shrink-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={30}
                  placeholder="Search classes..."
                  value={searchClassQuery}
                  onChange={e => setSearchClassQuery(e.target.value.slice(0, 30))}
                  className={`w-full pl-10 ${searchClassQuery ? 'pr-9' : 'pr-4'} py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white shadow-xs outline-none focus:border-[var(--primary-color)] focus:ring-2 focus:ring-[var(--primary-color)]/20 transition-all`}
                />
                {searchClassQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchClassQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Responsive Grid: Desktop 3-4 per row, Tablet 2 per row, Mobile 1 per row */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredClassOverview.map(cls => (
                <div
                  key={cls.className}
                  className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs hover:border-[var(--primary-color)] hover:shadow-md transition flex flex-col justify-between"
                >
                  {/* Compact Card Header */}
                  <div>
                    <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 dark:bg-sky-950/60 text-[var(--primary-color)] border border-sky-200/70 dark:border-sky-800 shrink-0">
                          <GraduationCap className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {cls.className}
                          </h3>
                          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {cls.totalSections} Sections
                          </p>
                        </div>
                      </div>

                      <span className="px-2.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800 text-[11px] font-semibold text-sky-700 dark:text-sky-300 shrink-0">
                        {cls.totalClassStudents} Total
                      </span>
                    </div>

                    {/* Compact Section Chips (Auto-wrapping) */}
                    <div className="pt-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">Sections</p>
                      <div className="flex flex-wrap gap-2">
                        {cls.sections.map(sec => (
                          <button
                            key={sec.sectionName}
                            onClick={() => handleSelectSectionChip(cls.className, sec.sectionName)}
                            className="group/chip inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-sky-50 hover:border-[var(--primary-color)] hover:text-[var(--primary-color)] active:bg-[var(--primary-color)] active:text-white active:border-[var(--primary-color)] transition cursor-pointer"
                            title={`View students in ${cls.className} - ${sec.sectionName.toLowerCase() === 'unassigned' ? 'Unassigned' : `Section ${sec.sectionName}`}`}
                          >
                            <span className="text-xs font-semibold">{sec.sectionName.toLowerCase() === 'unassigned' ? 'Unassigned' : `Section ${sec.sectionName}`}</span>
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                              <Users className="h-3 w-3 text-[var(--primary-color)]" /> {sec.count}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (

        /* ---------------------------------------------------- */
        /* STUDENT ROSTER TABLE VIEW                           */
        /* (DISPLAYED WHEN A SECTION CHIP IS CLICKED)          */
        /* ---------------------------------------------------- */
        <div className="space-y-6">

          {/* HEADER ROW (Hidden in Print) */}
          <div className="flex items-center gap-3 no-print">
            <button
              onClick={handleBackToOverview}
              className="w-9 h-9 rounded-2xl btn-glass-secondary text-slate-600 dark:text-slate-300 shadow-xs shrink-0 flex items-center justify-center cursor-pointer active:scale-90"
              title="Back to Overview"
            >
              <ArrowLeft className="w-4.5 h-4.5" />
            </button>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              {filterStatus === 'Inactive' ? (
                <>
                  <UserX className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>Inactive Students</span>
                  {selectedClass !== 'All' && (
                    <span className="text-xs font-normal text-slate-400">({selectedClass} - Sec {selectedSection})</span>
                  )}
                </>
              ) : (
                <>
                  <UserCheck className="w-5 h-5 text-brand-600 dark:text-brand-400 shrink-0" />
                  <span>{selectedClass === 'All' ? 'All Student Roster' : `${selectedClass} - Section ${selectedSection}`}</span>
                </>
              )}
            </h2>
          </div>

          {/* ROSTER TABLE FILTERS BAR (Hidden in Print) */}
          <div className="glass-card p-3 rounded-2xl no-print">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              {/* Search Name */}
              <div className="flex flex-col w-full sm:w-72 md:w-80">
                <div className="relative w-full">
                  <Search className={`w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
                    searchError ? 'text-rose-500' : 'text-slate-400'
                  }`} />
                  <input
                    type="text"
                    maxLength={30}
                    placeholder="Search by student name..."
                    value={searchName}
                    onChange={e => handleSearchNameChange(e.target.value)}
                    className={`w-full pl-9 ${searchName ? 'pr-8' : 'pr-3'} py-2 rounded-2xl glass-input ${
                      searchError
                        ? 'border-rose-500! ring-1 ring-rose-500/20'
                        : ''
                    } text-xs font-bold text-slate-900 dark:text-white outline-none transition`}
                  />
                  {searchName && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      title="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {searchError && (
                  <p className="text-[11px] font-bold text-rose-500 flex items-center gap-1 mt-1 pl-0.5 animate-in fade-in duration-150">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{searchError}</span>
                  </p>
                )}
              </div>

              {/* Download Button */}
              {canExportStudents && (
                <div className="shrink-0 flex items-center justify-end">
                  <ExportButton
                    data={filteredRoster.map(s => ({
                      'Roll Number': s.rollNo || '-',
                      'Student ID': s.id || '-',
                      'Student Name': `${s.firstName} ${s.lastName}`.trim(),
                      'Gender': s.gender || '-',
                      'Father Name': s.fatherName || '-',
                      'Mobile Number': s.fatherPhone || '-',
                      'Status': s.status || 'Active'
                    }))}
                    filename={`${selectedClass}_Section_${selectedSection}_Students`}
                    filteredCount={filteredRoster.length}
                  />
                </div>
              )}
            </div>
          </div>

          {/* STUDENT ROSTER TABLE (EXACT COLUMNS REQUESTED) */}
          <div id="printable-content" className="glass-card rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs p-4 print:p-0 print:border-none">
            <SchoolPrintHeader
              title={`Student Roster - ${selectedClass === 'All' ? 'All Classes' : selectedClass}${selectedSection ? ` (Section ${selectedSection})` : ''}`}
              subtitle={`Total Filtered Students: ${filteredRoster.length}`}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/70 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                    <th className="py-3 px-4 text-center whitespace-nowrap min-w-[5.5rem]">Roll Number</th>
                    <th className="py-3 px-4 text-center">Student ID</th>
                    <th className="py-3 px-4 text-center">Photo</th>
                    <th className="py-3 px-4">Student Name</th>
                    <th className="py-3 px-4 text-center">Gender</th>
                    <th className="py-3 px-4">Father Name</th>
                    <th className="py-3 px-4 text-center">Mobile Number</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="text-center py-12">
                        <LoadingSpinner text="Loading..." />
                      </td>
                    </tr>
                  ) : searchError ? (
                    <tr>
                      <td colSpan={9} className="text-center py-8">
                        <div className="flex flex-col items-center justify-center gap-1.5 text-rose-500 dark:text-rose-400">
                          <AlertCircle className="w-5 h-5 text-rose-500" />
                          <p className="font-bold text-xs">{searchError}</p>
                          <p className="text-[11px] text-slate-400 font-normal">Please enter a valid search criteria.</p>
                        </div>
                      </td>
                    </tr>
                  ) : paginatedRoster.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-8 text-slate-400 italic">
                        No matching student records found for {selectedClass} - Section {selectedSection}.
                      </td>
                    </tr>
                  ) : (
                    paginatedRoster.map(st => (
                      <tr key={st.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 text-slate-900 dark:text-slate-100">
                        {/* 1. Roll Number */}
                        <td className="py-3 px-4 text-center font-mono font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap min-w-[5.5rem]">
                          {st.rollNo}
                        </td>

                        {/* 2. Admission Number */}
                        <td className="py-3 px-4 text-center font-mono font-bold text-brand-600 dark:text-brand-400">
                          {st.id}
                        </td>

                        {/* 3. Photo */}
                        <td className="py-3 px-4 text-center">
                          <div className="flex justify-center">
                            {st.avatar ? (
                              <img src={st.avatar} alt="" className="w-9 h-9 rounded-xl object-cover border border-slate-200 dark:border-slate-700" />
                            ) : (
                              <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 border border-slate-200 dark:border-slate-700">
                                <User className="w-4 h-4" />
                              </div>
                            )}
                          </div>
                        </td>

                        {/* 4. Student Name */}
                        <td className="py-3 px-4 font-black text-slate-900 dark:text-white">
                          {st.firstName} {st.lastName}
                        </td>

                        {/* 5. Gender */}
                        <td className="py-3 px-4 text-center">
                          <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold ${
                            st.gender === 'Female' ? 'bg-pink-100 text-pink-700 dark:bg-pink-950/40 dark:text-pink-400' : 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400'
                          }`}>
                            {st.gender}
                          </span>
                        </td>

                        {/* 6. Father Name */}
                        <td className="py-3 px-4 text-slate-800 dark:text-slate-200 font-bold">
                          {st.fatherName}
                        </td>

                        {/* 7. Mobile Number */}
                        <td className="py-3 px-4 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                          {st.fatherPhone}
                        </td>

                        {/* 8. Status */}
                        <td className="py-3 px-4 text-center">
                          <Badge
                            variant={st.status === 'Active' ? 'success' : 'danger'}
                            size="sm"
                          >
                            {st.status}
                          </Badge>
                        </td>

                        {/* 9. Actions */}
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => setSelectedStudent(st)}
                              className="w-8 h-8 rounded-xl btn-glass-secondary flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 active:scale-90 transition-transform cursor-pointer"
                              title="View Profile"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {canEditStudent && (
                              <button
                                onClick={() => { setStudentToEdit(st); setIsEditOpen(true); }}
                                className="w-8 h-8 rounded-xl btn-glass-secondary flex items-center justify-center text-sky-600 dark:text-sky-400 hover:text-sky-500 active:scale-90 transition-transform cursor-pointer"
                                title="Edit Details"
                              >
                                <Edit className="w-4 h-4" />
                              </button>
                            )}
                            {canDeleteStudent && (
                              <button
                                onClick={() => setStudentToDelete(st)}
                                className="w-8 h-8 rounded-xl btn-glass-secondary flex items-center justify-center text-rose-500 hover:text-rose-600 active:scale-90 transition-transform cursor-pointer"
                                title="Delete Record"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Roster Pagination Footer */}
            {filteredRoster.length > 0 && (
              <div className="px-4 pb-3">
                <Pagination
                  currentPage={currentPage}
                  totalItems={filteredRoster.length}
                  itemsPerPage={pageSize}
                  onPageChange={setCurrentPage}
                  onItemsPerPageChange={(n) => { setPageSize(n); setCurrentPage(1); }}
                  label="students"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Drawers & Modals */}
      {isEditOpen && (
        <StudentFormModal
          isOpen={isEditOpen}
          onClose={() => { setIsEditOpen(false); setStudentToEdit(null); }}
          studentToEdit={studentToEdit}
        />
      )}

      {selectedStudent && (
        <StudentProfileDrawer
          student={selectedStudent}
          isOpen={!!selectedStudent}
          onClose={() => setSelectedStudent(null)}
        />
      )}

      {studentToPromote && (
        <PromoteStudentModal
          student={studentToPromote}
          isOpen={!!studentToPromote}
          onClose={() => setStudentToPromote(null)}
        />
      )}

      {studentToTransfer && (
        <TransferStudentModal
          student={studentToTransfer}
          isOpen={!!studentToTransfer}
          onClose={() => setStudentToTransfer(null)}
        />
      )}

      {isImportModalOpen && (
        <AcademicHistoryImportModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
        />
      )}

      {studentToDelete && (
        <ConfirmModal
          isOpen={!!studentToDelete}
          title="Delete Student Record"
          message={`Are you sure you want to delete student record for ${studentToDelete?.firstName} ${studentToDelete?.lastName}?`}
          onConfirm={() => {
            if (studentToDelete) {
              deleteStudent(studentToDelete.id);
              addToast('success', 'Student Record Deleted');
              setStudentToDelete(null);
            }
          }}
          onCancel={() => setStudentToDelete(null)}
        />
      )}
    </div>
  );
};
