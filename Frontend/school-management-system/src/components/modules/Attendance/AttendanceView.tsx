// @ts-nocheck
import React, { useState, useEffect, useMemo } from 'react';
import {
  Check, X, AlertCircle, Save, FileSpreadsheet,
  Search, Filter, ChevronDown, Clock, CalendarCheck, User, Plus, Edit2, FileText, Loader2, Lock, Unlock, CheckCircle2
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useData } from '../../../context/DataContext';
import { useToast } from '../../../context/ToastContext';
import { exportToExcel } from '../../../utils/excelExport';
import { formatToDDMMYYYY, formatToISO, checkSundayOrHoliday } from '../../../utils/dateValidation';
import { Pagination } from '../../common/Pagination';
import { SchoolPrintHeader } from '../../common/SchoolPrintHeader';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { matchesClassName, compareClassesAscending, formatDisplayClassName } from '../../../utils/classSorter';

// Types
type AttendanceStatus = 'Present' | 'Absent' | 'HalfDay' | 'Late' | null;

interface Student {
  id: string;
  rollNo: string;
  firstName: string;
  lastName: string;
  avatar?: string;
  className: string;
  section: string;
  admissionNo: string;
}

interface AttendanceState {
  [studentId: string]: AttendanceStatus;
}

interface RemarksState {
  [key: string]: string;
}

const getLocalDateString = (d: Date) => {
  const year = d.getFullYear();
  const monthVal = String(d.getMonth() + 1).padStart(2, '0');
  const dayVal = String(d.getDate()).padStart(2, '0');
  return `${year}-${monthVal}-${dayVal}`;
};

const normalizeClass = (c: string) => (c || '').replace(/^class\s*/i, '').trim().toLowerCase();
const normalizeSec = (s: string) => (s || '').replace(/^section\s*/i, '').trim().toUpperCase();

const getRegisterKey = (cls: string, sec: string, d: string) => {
  const cleanCls = normalizeClass(cls);
  const cleanSec = normalizeSec(sec);
  return `${cleanCls}_${cleanSec}_${d}`;
};

export const AttendanceView = () => {
  const { user, role, hasPermission } = useAuth();
  const canCreateAttendance = hasPermission('attendance.student.daily_register.create');
  const canEditAttendance = hasPermission('attendance.student.daily_register.edit');
  const canUnlockAttendance = hasPermission('attendance.student.daily_register.unlock');
  const canExportAttendance = hasPermission('attendance.student.daily_register.export');
  const { staff = [], students: allStudents = [], academicClasses = [], studentAttendance = [], holidays = [], saveStudentAttendance, saveBulkStudentAttendance, teacherAssignments = [], timetable = [], periodSettings = [], fetchStudents, fetchStudentAttendanceData } = useData();
  const { addToast } = useToast();

  const isTeacher = useMemo(() => {
    const normRole = (user?.role || role || '').toLowerCase().replace(/[_\s-]+/g, '');
    const empCat = ((user as any)?.employeeCategory || '').toLowerCase();
    const isTeacherRole = normRole === 'teacher' || normRole === 'classteacher' || normRole === 'faculty' || empCat.includes('teach');
    const isAdminOrPrincipal = normRole.includes('admin') || normRole.includes('principal');
    return isTeacherRole && !isAdminOrPrincipal;
  }, [user, role]);

  // Real students mapped from DataContext
  const realStudents: Student[] = useMemo(() => {
    return (allStudents || []).map((s: any) => {
      const nameParts = (s.name || '').trim().split(' ');
      const firstName = s.firstName || nameParts[0] || 'Student';
      const lastName = s.lastName || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : '');
      const studentClass = s.className ? formatDisplayClassName(s.className) : '';
      return {
        id: String(s.id),
        rollNo: s.rollNo || s.admissionNo || s.admissionNumber || String(s.id),
        firstName,
        lastName,
        className: studentClass || s.className || '',
        section: s.section || 'A',
        admissionNo: s.admissionNo || s.admissionNumber || s.rollNo || `ADM-${s.id}`,
        avatar: s.avatar || s.profilePhotoUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(`${firstName} ${lastName}`)}&background=random`
      };
    });
  }, [allStudents]);

  // Find logged in teacher record from DataContext staff
  const dbTeacher = useMemo(() => {
    const userEmail = (user?.email || '').toLowerCase().trim();
    const userName = (user?.name || '').toLowerCase().trim();
    const userId = String(user?.id || (user as any)?.empId || (user as any)?.staffId || '').toLowerCase().trim();

    let matchedStaff: any = null;

    if (userId) {
      matchedStaff = staff.find(s => {
        const sId = String(s.id || '').toLowerCase().trim();
        const sEmpId = String(s.empId || (s as any)?.employeeId || '').toLowerCase().trim();
        return (sId && sId === userId) || (sEmpId && sEmpId === userId);
      });
    }

    if (!matchedStaff && userEmail) {
      matchedStaff = staff.find(s => {
        if (!s.email) return false;
        const sEmail = s.email.toLowerCase().trim();
        return sEmail === userEmail;
      });
    }

    if (!matchedStaff && userName) {
      matchedStaff = staff.find(s => {
        const sFullName = `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase().trim();
        const sName = (s.name || '').toLowerCase().trim();
        return (
          sFullName === userName ||
          sName === userName ||
          (userName.length > 3 && (sFullName.includes(userName) || userName.includes(sFullName))) ||
          (userName.length > 3 && sName && (sName.includes(userName) || userName.includes(sName)))
        );
      });
    }

    const rawName = (user?.name || '').trim();
    const nameParts = rawName ? rawName.split(' ') : ['Teacher'];
    const fallback = matchedStaff || {
      id: user?.id || 'STF-TEACHER',
      empId: (user as any)?.empId || user?.id || 'STF-TEACHER',
      firstName: nameParts[0] || 'Teacher',
      lastName: nameParts.slice(1).join(' ') || '',
      assignedClasses: (user as any)?.assignedClasses || [],
      assignedSubjects: (user as any)?.assignedSubjects || []
    };

    return {
      ...fallback,
      firstName: fallback.firstName || nameParts[0] || 'Teacher',
      lastName: fallback.lastName || nameParts.slice(1).join(' ') || '',
      assignedClasses: fallback.assignedClasses || (user as any)?.assignedClasses || [],
      assignedSubjects: fallback.assignedSubjects || (user as any)?.assignedSubjects || []
    };
  }, [user, staff]);

  // Extract assigned classes & sections for teacher dynamically from all assignment sources
  const teacherClasses = useMemo(() => {
    const tFullName = `${dbTeacher.firstName || ''} ${dbTeacher.lastName || ''}`.toLowerCase().trim();
    const uFullName = (user?.name || '').toLowerCase().trim();
    const tSingleName = (dbTeacher?.name || '').toLowerCase().trim();
    const tFirstName = (dbTeacher?.firstName || (user?.name || '').split(' ')[0] || '').toLowerCase().trim();
    const tLastName = (dbTeacher?.lastName || (user?.name || '').split(' ').slice(1).join(' ') || '').toLowerCase().trim();
    const tId = String(dbTeacher.id || (dbTeacher as any).empId || user?.id || (user as any)?.empId || '').toLowerCase().trim();

    const namesToMatch = Array.from(new Set([tFullName, uFullName, tSingleName])).filter(Boolean);

    const isTeacherMatch = (targetName?: string, targetId?: any) => {
      if (targetId && tId) {
        const cleanTId = String(targetId).toLowerCase().trim();
        if (cleanTId === tId || cleanTId === String(dbTeacher.id).toLowerCase() || cleanTId === String((dbTeacher as any).empId).toLowerCase()) {
          return true;
        }
      }
      if (!targetName) return false;
      const tn = String(targetName).toLowerCase().trim();
      if (namesToMatch.some(nm => nm === tn || (nm.length > 2 && (tn.includes(nm) || nm.includes(tn))))) {
        return true;
      }
      if (tFirstName && tFirstName.length > 2 && tLastName && tLastName.length > 2) {
        if (tn.includes(tFirstName) && tn.includes(tLastName)) return true;
      }
      if (tFirstName && tFirstName.length > 3 && tn.includes(tFirstName)) return true;
      return false;
    };

    const pairs: Array<{ className: string; section: string }> = [];
    const addPair = (rawClass?: string, rawSec?: string) => {
      if (!rawClass) return;
      let str = String(rawClass).trim();
      let sec = (rawSec || '').trim().replace(/^section\s*/i, '');
      if (str.includes('-')) {
        const parts = str.split('-');
        str = parts[0].trim();
        if (!sec && parts[1]) {
          sec = parts[1].trim().replace(/^section\s*/i, '');
        }
      }
      const cName = formatDisplayClassName(str);
      if (!cName) return;
      pairs.push({ className: cName, section: sec || 'A' });
    };

    // 1. Check academicClasses
    (academicClasses || []).forEach((ac: any) => {
      const cName = ac.name || ac.className || '';
      // a. sectionTeachers map
      const secTeachers = (ac as any).sectionTeachers || {};
      Object.entries(secTeachers).forEach(([sec, teacherVal]: [string, any]) => {
        if (isTeacherMatch(teacherVal)) {
          addPair(cName, sec);
        }
      });

      // b. sections array
      (ac.sections || []).forEach((secObj: any) => {
        const sName = typeof secObj === 'string' ? secObj : (secObj.sectionName || secObj.name || 'A');
        const ctName = typeof secObj === 'object' ? (secObj.classTeacherName || secObj.classTeacher || secObj.teacherName || secObj.teacher || '') : '';
        const ctId = typeof secObj === 'object' ? (secObj.classTeacherId || secObj.teacherId || '') : '';
        if (isTeacherMatch(ctName, ctId)) {
          addPair(cName, sName);
        }
      });

      // c. class level classTeacher
      const singleCT = ac.classTeacher || ac.classTeacherName || '';
      const singleCTId = ac.classTeacherId || '';
      if (isTeacherMatch(singleCT, singleCTId)) {
        if (Array.isArray(ac.sections) && ac.sections.length > 0) {
          ac.sections.forEach((s: any) => {
            const sName = typeof s === 'string' ? s : (s.sectionName || s.name || 'A');
            addPair(cName, sName);
          });
        } else {
          addPair(cName, 'A');
        }
      }

      // d. subjects array
      (ac.subjects || []).forEach((sub: any) => {
        const subTeacher = typeof sub === 'object' ? (sub.teacherName || sub.teacher || '') : '';
        const subTeacherId = typeof sub === 'object' ? (sub.teacherId || '') : '';
        if (isTeacherMatch(subTeacher, subTeacherId)) {
          const sSec = typeof sub === 'object' ? (sub.section || 'A') : 'A';
          addPair(cName, sSec);
        }
      });
    });

    // 2. Check teacherAssignments
    (teacherAssignments || []).forEach((ta: any) => {
      if (isTeacherMatch(ta.teacherName, ta.teacherId)) {
        addPair(ta.className, ta.section);
      }
    });

    // 3. Check timetable
    (timetable || []).forEach((t: any) => {
      if (isTeacherMatch(t.teacherName, t.teacherId)) {
        addPair(t.className, t.section);
      }
    });

    // 4. Check dbTeacher.assignedClasses or user.assignedClasses
    let rawAssigned = (dbTeacher as any)?.assignedClasses || (user as any)?.assignedClasses || (dbTeacher as any)?.classes || [];
    if (typeof rawAssigned === 'string') rawAssigned = [rawAssigned];
    if (Array.isArray(rawAssigned)) {
      rawAssigned.forEach((item: any) => {
        if (typeof item === 'string') {
          addPair(item);
        } else if (item && typeof item === 'object') {
          addPair(item.className || item.name, item.section);
        }
      });
    }

    // Deduplicate
    const uniqueMap = new Map<string, { className: string; section: string }>();
    pairs.forEach(p => {
      const key = `${p.className.toLowerCase()}_${p.section.toLowerCase()}`;
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, p);
      }
    });

    return Array.from(uniqueMap.values());
  }, [dbTeacher, user, teacherAssignments, academicClasses, timetable]);

  const teacherFullName = `${dbTeacher.firstName || user?.name || 'Teacher'} ${dbTeacher.lastName || ''}`.trim();

  // Dynamic list of class names from Academic Management & Students
  const classOptions = useMemo(() => {
    if (isTeacher) {
      if (teacherClasses.length > 0) {
        const teacherCls = Array.from(new Set(teacherClasses.map(c => formatDisplayClassName(c.className))));
        return ['Select Class', ...teacherCls.sort(compareClassesAscending)];
      }
      return ['Select Class'];
    }
    const fromAcademic = (academicClasses || []).map(ac => ac.name ? formatDisplayClassName(ac.name) : null).filter(Boolean) as string[];
    const fromStudents = (allStudents || []).map(s => s.className ? formatDisplayClassName(s.className) : null).filter(Boolean) as string[];
    const merged = Array.from(new Set([...fromAcademic, ...fromStudents])).filter(Boolean);

    merged.sort(compareClassesAscending);

    return ['Select Class', ...merged];
  }, [isTeacher, teacherClasses, academicClasses, allStudents]);

  // Global View State
  const todayStr = React.useMemo(() => getLocalDateString(new Date()), []);
  const currentMonthStr = React.useMemo(() => todayStr.slice(0, 7), [todayStr]);

  const [dateMode, setDateMode] = useState<'Select' | 'Daily' | 'Monthly' | 'Custom Range'>('Monthly');
  const [date, setDate] = useState<string>(todayStr);
  const [month, setMonth] = useState<string>(currentMonthStr);
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [endDate, setEndDate] = useState<string>(() => getLocalDateString(new Date()));

  // Context Selection State
  const [selectedClass, setSelectedClass] = useState<string>('Select Class');
  const [selectedSection, setSelectedSection] = useState<string>('All Sections');

  // Auto-select first available class when class options load
  useEffect(() => {
    if (selectedClass === 'Select Class' && classOptions.length > 1) {
      const firstValidClass = classOptions.find(c => c !== 'Select Class');
      if (firstValidClass) {
        setSelectedClass(firstValidClass);
        setSelectedSection('All Sections');
      }
    }
  }, [classOptions, selectedClass]);

  // Check if current user has Class Teacher authority to take/modify student attendance for selected Class & Section
  const isAuthorizedClassTeacher = useMemo(() => {
    if (!isTeacher) return true; // Admins, principals, and super-staff have system-wide authority
    if (!selectedClass || selectedClass === 'Select Class' || selectedClass === 'All Classes') return false;
    return teacherClasses.some(tc =>
      matchesClassName(tc.className, selectedClass) &&
      (selectedSection === 'Select Section' || selectedSection === 'All Sections' || tc.section.toLowerCase() === selectedSection.toLowerCase())
    );
  }, [isTeacher, teacherClasses, selectedClass, selectedSection]);

  // Dynamic list of section options for selected class
  const sectionOptions = useMemo(() => {
    if (!selectedClass || selectedClass === 'Select Class' || selectedClass === 'All Classes') {
      const allSecs = new Set<string>();
      (academicClasses || []).forEach(ac => {
        (ac.sections || []).forEach((s: any) => {
          const raw = typeof s === 'string' ? s : s.name || s.sectionName || 'A';
          const clean = raw.replace(/^section\s*/i, '').trim();
          if (clean) allSecs.add(clean);
        });
      });
      (allStudents || []).forEach(s => {
        const clean = (s.section || '').replace(/^section\s*/i, '').trim();
        if (clean) allSecs.add(clean);
      });
      const validSections = Array.from(allSecs).sort();
      return ['Select Section', 'All Sections', ...(validSections.length > 0 ? validSections : ['A', 'B', 'C', 'D'])];
    }

    if (isTeacher && teacherClasses.length > 0) {
      const matched = teacherClasses.filter(c => matchesClassName(c.className, selectedClass));
      if (matched.length > 0) {
        const secs = Array.from(new Set(matched.map(c => (c.section || 'A').replace(/^section\s*/i, '').trim()))).filter(Boolean).sort();
        return ['Select Section', ...(secs.length > 0 ? secs : ['A'])];
      }
    }

    const fromAcademic = (academicClasses || [])
      .find(ac => matchesClassName(ac.name, selectedClass));
    const academicSections = (fromAcademic?.sections || []).map((s: any) => {
      const raw = typeof s === 'string' ? s : s.name || s.sectionName || 'A';
      return raw.replace(/^section\s*/i, '').trim() || 'A';
    });
    const fromStudents = (allStudents || [])
      .filter(s => matchesClassName(s.className, selectedClass))
      .map(s => (s.section || '').replace(/^section\s*/i, '').trim())
      .filter(Boolean);
    const merged = Array.from(new Set([...academicSections, ...fromStudents])).filter(Boolean).sort();
    const validSections = merged.length > 0 ? merged : ['A'];

    if (!isTeacher) {
      return ['Select Section', 'All Sections', ...validSections];
    }
    return ['Select Section', ...validSections];
  }, [isTeacher, teacherClasses, selectedClass, academicClasses, allStudents]);

  const currentClassSectionValue = useMemo(() => {
    if (!selectedClass || selectedClass === 'Select Class' || selectedClass === 'All Classes') return 'Select Class';
    return `${selectedClass} - Section ${selectedSection}`;
  }, [selectedClass, selectedSection]);

  // Validate teacher classes if updated, maintaining Select Class and Select Section initially
  useEffect(() => {
    if (isTeacher && teacherClasses.length > 0) {
      if (selectedClass === 'Select Class') {
        return;
      }
      const isCurrentClassValid = teacherClasses.some(c => matchesClassName(c.className, selectedClass));
      if (!isCurrentClassValid) {
        setSelectedClass('Select Class');
        setSelectedSection('Select Section');
      } else {
        const matchingClassEntries = teacherClasses.filter(c => matchesClassName(c.className, selectedClass));
        const isCurrentSecValid = matchingClassEntries.some(c => c.section.toLowerCase() === selectedSection.toLowerCase());
        if (!isCurrentSecValid && selectedSection !== 'Select Section' && matchingClassEntries.length > 0) {
          setSelectedSection('Select Section');
        }
      }
    }
  }, [isTeacher, teacherClasses, selectedClass, selectedSection]);

  // Dynamic list of period options matching selected Class, Section, Teacher & Day from Timetable
  const dynamicPeriodsList = useMemo(() => {
    if (
      !selectedClass ||
      selectedClass === 'Select Class' ||
      selectedClass === 'All Classes' ||
      !selectedSection ||
      selectedSection === 'Select Section' ||
      selectedSection === 'All Sections'
    ) {
      return [];
    }

    const norm = (str?: string) => (str || '').toLowerCase().replace(/\s+/g, '').replace(/class/gi, '').replace(/section/gi, '');
    const normCls = norm(selectedClass);
    const normSec = norm(selectedSection);

    // Day of week from selected date if in daily mode
    let selectedDay = '';
    if (dateMode === 'Daily' && date) {
      const dObj = new Date(date);
      if (!isNaN(dObj.getTime())) {
        selectedDay = dObj.toLocaleDateString('en-US', { weekday: 'long' });
      }
    }

    const tFirstName = (dbTeacher?.firstName || '').toLowerCase().trim();
    const tLastName = (dbTeacher?.lastName || '').toLowerCase().trim();
    const tFullName = `${dbTeacher?.firstName || ''} ${dbTeacher?.lastName || ''}`.toLowerCase().trim();

    // 1. Filter timetable slots for selected Class & Section
    let classSlots = (timetable || []).filter((t: any) => {
      if (!t) return false;
      const slotCls = norm(t.className);
      const slotSec = norm(t.section);
      return slotCls === normCls && (slotSec === normSec || !slotSec);
    });

    // 2. If logged in as Teacher, filter slots belonging to this teacher
    if (isTeacher && classSlots.length > 0) {
      const teacherSlots = classSlots.filter((t: any) => {
        const mappedTa = (teacherAssignments || []).find((ta: any) =>
          norm(ta.className) === normCls &&
          norm(ta.section) === normSec &&
          norm(ta.subject) === norm(t.subject)
        );
        const effectiveTeacher = (mappedTa?.teacherName || t.teacherName || '').toLowerCase().trim();

        const matchesTeacherName = (tFullName && effectiveTeacher === tFullName) ||
          (tFirstName.length > 2 && effectiveTeacher.includes(tFirstName)) ||
          (tLastName.length > 2 && effectiveTeacher.includes(tLastName));

        const matchesTeacherId = t.teacherId && (
          String(t.teacherId) === String(dbTeacher?.id) ||
          String(t.teacherId) === String((dbTeacher as any)?.empId) ||
          String(t.teacherId) === String(user?.id)
        );

        const matchesSubject = (dbTeacher?.assignedSubjects || []).some(
          (sub: string) => sub.toLowerCase().trim() === (t.subject || '').toLowerCase().trim()
        );

        return matchesTeacherName || matchesTeacherId || matchesSubject;
      });

      if (teacherSlots.length > 0) {
        classSlots = teacherSlots;
      }
    }

    // 3. Filter by selected day if day-specific slots exist for that day
    if (selectedDay) {
      const daySpecific = classSlots.filter((t: any) => t.day && t.day.toLowerCase() === selectedDay.toLowerCase());
      if (daySpecific.length > 0) {
        classSlots = daySpecific;
      }
    }

    // 4. Map timetable slots to period options
    if (classSlots.length > 0) {
      const sorted = [...classSlots].sort((a: any, b: any) => {
        const numA = a.periodNumber || parseInt((a.period || a.periodName || '').match(/\d+/)?.[0] || '99', 10);
        const numB = b.periodNumber || parseInt((b.period || b.periodName || '').match(/\d+/)?.[0] || '99', 10);
        return numA - numB;
      });

      const uniquePeriods: Array<{
        periodLabel: string;
        periodName: string;
        timeSlot: string;
        subject: string;
      }> = [];

      const seenKeys = new Set<string>();

      sorted.forEach((slot: any) => {
        const pNum = slot.periodNumber || (slot.period || slot.periodName || '').match(/\d+/)?.[0] || '';
        const pName = slot.period || slot.periodName || (pNum ? `Period ${pNum}` : 'Period');
        const timeSlotStr = slot.timeSlot || (slot.startTime && slot.endTime ? `${slot.startTime} - ${slot.endTime}` : '');
        const subjectStr = slot.subject || (dbTeacher?.assignedSubjects && dbTeacher.assignedSubjects[0]) || '';

        const key = `${pName}_${timeSlotStr}_${subjectStr}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);

          let label = pName;
          if (timeSlotStr && !label.includes(timeSlotStr)) {
            label += ` (${timeSlotStr})`;
          }
          if (subjectStr) {
            label += ` - ${subjectStr}`;
          }

          uniquePeriods.push({
            periodLabel: label,
            periodName: pName,
            timeSlot: timeSlotStr,
            subject: subjectStr
          });
        }
      });

      return uniquePeriods;
    }

    // 5. Fallback to active periodSettings for selected class/section
    const activeSettings = (periodSettings || []).filter((p: any) =>
      p.status === 'Active' &&
      !p.isBreak &&
      matchesClassName(p.className || '', selectedClass) &&
      (!p.section || p.section === selectedSection)
    );

    if (activeSettings.length > 0) {
      return activeSettings.map((p: any) => {
        const pName = p.periodName?.startsWith('Period') ? p.periodName : `Period ${p.periodName || ''}`;
        const timeSlotStr = p.startTime && p.endTime ? `${p.startTime} - ${p.endTime}` : '';
        const subjectStr = (dbTeacher?.assignedSubjects && dbTeacher.assignedSubjects[0]) || '';

        let label = pName;
        if (timeSlotStr) label += ` (${timeSlotStr})`;
        if (subjectStr) label += ` - ${subjectStr}`;

        return {
          periodLabel: label,
          periodName: pName,
          timeSlot: timeSlotStr,
          subject: subjectStr
        };
      });
    }

    return [];
  }, [selectedClass, selectedSection, dateMode, date, isTeacher, dbTeacher, timetable, teacherAssignments, periodSettings, user?.id]);

  const periodOptions = useMemo(() => {
    if (dynamicPeriodsList.length === 0) {
      return ['Select Period'];
    }
    return dynamicPeriodsList.map(p => p.periodLabel);
  }, [dynamicPeriodsList]);

  // Auto-sync section when options change
  useEffect(() => {
    if (
      selectedSection !== 'Select Section' &&
      !sectionOptions.includes(selectedSection)
    ) {
      setSelectedSection('Select Section');
    }
  }, [sectionOptions, selectedSection]);

  useEffect(() => {
    if (isTeacher && teacherClasses.length > 0) {
      const match = teacherClasses.find(c => matchesClassName(c.className, selectedClass));
      if (match && selectedSection === 'All Sections') {
        setSelectedSection(match.section);
      }
    }
  }, [isTeacher, teacherClasses, selectedClass]);

  const [selectedPeriod, setSelectedPeriod] = useState<string>('Select Period');

  // Derive selected subject dynamically from selected period option or timetable slot
  const selectedSubject = useMemo(() => {
    if (selectedPeriod && selectedPeriod !== 'Select Period') {
      const matched = dynamicPeriodsList.find(p => p.periodLabel === selectedPeriod);
      if (matched && matched.subject) {
        return matched.subject;
      }
    }
    if (dynamicPeriodsList.length > 0 && dynamicPeriodsList[0].subject) {
      return dynamicPeriodsList[0].subject;
    }
    if (isTeacher && dbTeacher?.assignedSubjects && dbTeacher.assignedSubjects.length > 0) {
      return dbTeacher.assignedSubjects[0];
    }
    return 'General';
  }, [selectedPeriod, dynamicPeriodsList, isTeacher, dbTeacher]);

  // Auto-sync selectedPeriod when dynamicPeriodsList changes
  useEffect(() => {
    if (dynamicPeriodsList.length > 0) {
      const labels = dynamicPeriodsList.map(p => p.periodLabel);
      if (!labels.includes(selectedPeriod)) {
        setSelectedPeriod(labels[0]);
      }
    } else {
      setSelectedPeriod('Morning 1st Period');
    }
  }, [dynamicPeriodsList]);

  const [filterStatus, setFilterStatus] = useState<'All' | AttendanceStatus>('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [isSearching, setIsSearching] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [isSaved, setIsSaved] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const isAggregatedView = selectedClass === 'All Classes';
  
  const displayClassSummary = useMemo(() => {
    const isClassSelected = selectedClass && selectedClass !== 'Select Class';
    const isSecSelected = selectedSection && selectedSection !== 'Select Section';

    if (selectedClass === 'All Classes') return 'All Classes';
    if (isClassSelected && isSecSelected) return `${selectedClass} - Section ${selectedSection}`;
    if (isClassSelected) return selectedClass;
    return 'Not Selected';
  }, [selectedClass, selectedSection]);

  const isFilterSelected = Boolean(
    dateMode !== 'Select' &&
    ((dateMode === 'Daily' && date !== '') || (dateMode === 'Monthly' && month !== '') || (dateMode === 'Custom Range' && startDate !== '' && endDate !== '')) &&
    selectedClass &&
    selectedClass !== 'Select Class'
  );

  // View & edit mode: locked by default until user clicks Unlock Editing
  const [isEditable, setIsEditable] = useState<boolean>(false);
  const [expandedRemarks, setExpandedRemarks] = useState<Record<string, boolean>>({});
  const [isDownloading, setIsDownloading] = useState(false);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(() => {
      setLoading(false);
    }, 250);
    return () => clearTimeout(timer);
  }, [selectedClass, selectedSection, date]);
 
  useEffect(() => {
    if (fetchStudents && (!allStudents || allStudents.length === 0)) {
      fetchStudents();
    }
    if (fetchStudentAttendanceData) {
      fetchStudentAttendanceData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setIsEditable(false);
    setCurrentPage(1);
    setHasUnsavedChanges(false);
    setIsSaved(false);
  }, [selectedClass, selectedSection, isAggregatedView, isTeacher, isAuthorizedClassTeacher, filterStatus, dateMode, date, month, startDate, endDate, selectedSubject, selectedPeriod]);

  // Synchronize dynamic student attendance from backend database whenever context filters change
  useEffect(() => {
    if (!fetchStudentAttendanceData) return;
    const query: any = {};
    if (selectedClass && selectedClass !== 'Select Class' && selectedClass !== 'All Classes') {
      query.className = selectedClass;
    }
    if (selectedSection && selectedSection !== 'Select Section' && selectedSection !== 'All Sections') {
      query.section = selectedSection;
    }
    if (dateMode === 'Daily' && date) {
      query.date = date;
    } else if (dateMode === 'Monthly' && month) {
      const [yr, mo] = month.split('-');
      if (yr && mo) {
        query.year = parseInt(yr, 10);
        query.month = parseInt(mo, 10);
      }
    } else if (dateMode === 'Custom Range' && startDate && endDate) {
      query.startDate = startDate;
      query.endDate = endDate;
    }
    fetchStudentAttendanceData(query);
  }, [selectedClass, selectedSection, dateMode, date, month, startDate, endDate, fetchStudentAttendanceData]);
 
  const [remarkModalStudent, setRemarkModalStudent] = useState<Student | null>(null);
  const [tempRemark, setTempRemark] = useState('');
 
  const [profileStudent, setProfileStudent] = useState<Student | null>(null);
 
  // In-memory Remarks state
  const [remarksState, setRemarksState] = useState<RemarksState>({});
 
  // Helper to get student remark from state or database record
  const getStudentRemark = (studentId: string, targetDate: string) => {
    const key = `${targetDate}_${studentId}`;
    if (remarksState[key] !== undefined) {
      return remarksState[key];
    }
    if (Array.isArray(studentAttendance) && studentAttendance.length > 0) {
      const match = studentAttendance.find(
        (record: any) =>
          String(record.date || '').split('T')[0] === targetDate &&
          String(record.studentId) === String(studentId) &&
          record.remarks
      );
      if (match?.remarks) {
        return match.remarks;
      }
    }
    return '';
  };
 
  // In-memory Attendance registry
  const [attendanceRegistry, setAttendanceRegistry] = useState<Record<string, AttendanceState>>({});

  const classStudents = React.useMemo(() => {
    const targetSec = normalizeSec(selectedSection);
    return realStudents.filter(s => {
      const classMatch = selectedClass === 'All Classes' || matchesClassName(s.className, selectedClass);
      const studentSec = normalizeSec(s.section);
      const sectionMatch = 
        selectedSection === 'All Sections' || 
        selectedSection === 'Select Section' || 
        !targetSec ||
        studentSec === targetSec ||
        (!s.section && targetSec === 'A');
      return classMatch && sectionMatch;
    });
  }, [realStudents, selectedClass, selectedSection]);

  // Unique key for the current register
  const registerKey = getRegisterKey(selectedClass === 'All Classes' ? 'All' : selectedClass, selectedSection === 'All Sections' ? 'All' : selectedSection, date);
  const legacyRegisterKey = `${selectedClass === 'All Classes' ? 'All' : selectedClass}_${selectedSection === 'All Sections' ? 'All' : selectedSection}_${selectedSubject}_${date}`;

  const currentAttendance: AttendanceState = attendanceRegistry[registerKey] || attendanceRegistry[legacyRegisterKey] || {};

  // Key builder helper for period & subject attendance
  const buildAttendanceKeys = (cls: string, sec: string, subj: string, prd: string, d: string) => {
    const cleanCls = normalizeClass(cls);
    const cleanSec = normalizeSec(sec);
    const cleanSubj = (subj || '').trim().toLowerCase();
    const cleanPrd = (prd || '').trim().toLowerCase();

    return {
      periodKey: `${cls}_${sec}_${subj}_${prd}_${d}`,
      normPeriodKey: `${cleanCls}_${cleanSec}_${cleanSubj}_${cleanPrd}_${d}`,
      subjectKey: `${cleanCls}_${cleanSec}_${cleanSubj}_${d}`,
      rawSubjectKey: `${cls}_${sec}_${subj}_${d}`,
      generalKey: getRegisterKey(cls, sec, d)
    };
  };

  // Unified status computation for UI rendering (Daily & Matrix View)
  const getAttendanceStatusForDate = (student: Student, targetDate: string): AttendanceStatus => {
    if (!student || !targetDate) return null;

    const sId = String(student.id);
    const sRoll = String(student.rollNo || '');
    const sName = `${student.firstName || ''} ${student.lastName || ''}`.trim().toLowerCase();

    const cleanCls = normalizeClass(student.className);
    const cleanSec = normalizeSec(student.section);
    const cleanSubj = (selectedSubject || '').trim().toLowerCase();
    const cleanPrd = (selectedPeriod || '').trim().toLowerCase();

    const keys = buildAttendanceKeys(student.className, student.section, selectedSubject, selectedPeriod, targetDate);

    // 1. Check exact period key with current selectedSubject and selectedPeriod in active registry
    if (attendanceRegistry[keys.periodKey]?.[sId] !== undefined) {
      return attendanceRegistry[keys.periodKey][sId];
    }
    if (attendanceRegistry[keys.normPeriodKey]?.[sId] !== undefined) {
      return attendanceRegistry[keys.normPeriodKey][sId];
    }

    // 2. Check subject-specific key for current selectedSubject
    if (attendanceRegistry[keys.subjectKey]?.[sId] !== undefined) {
      return attendanceRegistry[keys.subjectKey][sId];
    }
    if (attendanceRegistry[keys.rawSubjectKey]?.[sId] !== undefined) {
      return attendanceRegistry[keys.rawSubjectKey][sId];
    }

    // 3. Fallback to general daily register key in active registry
    if (attendanceRegistry[keys.generalKey]?.[sId] !== undefined) {
      return attendanceRegistry[keys.generalKey][sId];
    }
    const rawGeneralKey = `${student.className}_${student.section}_${targetDate}`;
    if (attendanceRegistry[rawGeneralKey]?.[sId] !== undefined) {
      return attendanceRegistry[rawGeneralKey][sId];
    }

    // 4. Scan attendanceRegistry for ANY key for this date & class that contains student ID
    for (const regKey of Object.keys(attendanceRegistry)) {
      if (regKey.endsWith(`_${targetDate}`) && (regKey.toLowerCase().includes(cleanCls) || regKey.includes(student.className))) {
        if (attendanceRegistry[regKey]?.[sId] !== undefined) {
          return attendanceRegistry[regKey][sId];
        }
      }
    }

    // 5. Check DataContext studentAttendance array for matching subject and/or period
    if (Array.isArray(studentAttendance) && studentAttendance.length > 0) {
      const match = studentAttendance.find(
        (record: any) =>
          String(record.date || '').split('T')[0] === targetDate &&
          (
            String(record.studentId) === sId ||
            (sRoll && (String(record.rollNo) === sRoll || String(record.studentId) === sRoll)) ||
            (sName && String(record.studentName || '').trim().toLowerCase() === sName)
          ) &&
          (
            !record.subject ||
            String(record.subject).trim().toLowerCase() === cleanSubj ||
            cleanSubj === 'all' || cleanSubj === 'all subjects'
          )
      );
      if (match?.status) {
        return match.status as AttendanceStatus;
      }

      // Check DataContext studentAttendance for ANY record for this student on targetDate
      const anyMatch = studentAttendance.find(
        (record: any) =>
          String(record.date || '').split('T')[0] === targetDate &&
          (
            String(record.studentId) === sId ||
            (sRoll && (String(record.rollNo) === sRoll || String(record.studentId) === sRoll)) ||
            (sName && String(record.studentName || '').trim().toLowerCase() === sName)
          )
      );
      if (anyMatch?.status) {
        return anyMatch.status as AttendanceStatus;
      }
    }

    // 6. Sunday / Declared Holiday fallback
    const holCheck = checkSundayOrHoliday(targetDate, holidays);
    if (holCheck.isHoliday) {
      return 'Holiday' as AttendanceStatus;
    }

    return null;
  };

  const getAttendanceStatus = (student: Student): AttendanceStatus => {
    return getAttendanceStatusForDate(student, date);
  };

  // Generate date array for Matrix View
  const matrixDates = React.useMemo(() => {
    if (dateMode === 'Daily') return [];
   
    let start = new Date();
    let end = new Date();
   
    if (dateMode === 'Monthly') {
      const [year, m] = month.split('-');
      start = new Date(parseInt(year), parseInt(m) - 1, 1);
      end = new Date(parseInt(year), parseInt(m), 0);
    } else {
      if (startDate) {
        const [y, m, d] = startDate.split('-').map(Number);
        start = new Date(y, m - 1, d);
      }
      if (endDate) {
        const [y, m, d] = endDate.split('-').map(Number);
        end = new Date(y, m - 1, d);
      }
    }
   
    start.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);
   
    const dates: string[] = [];
    let current = new Date(start);
    while (current <= end && dates.length < 31) { // Cap at 31 days
      dates.push(getLocalDateString(current));
      current.setDate(current.getDate() + 1);
    }
    return dates;
  }, [dateMode, month, startDate, endDate]);

  const getMatrixStatus = (student: Student, dateStr: string): AttendanceStatus => {
    return getAttendanceStatusForDate(student, dateStr);
  };
 
  const filteredStudents = React.useMemo(() => {
    let result = classStudents;
    if (filterStatus !== 'All') {
      result = result.filter(st => getAttendanceStatus(st) === filterStatus);
    }
    return [...result].sort((a, b) => {
      if (a.className !== b.className) return a.className.localeCompare(b.className);
      if (a.section !== b.section) return a.section.localeCompare(b.section);
      return a.firstName.localeCompare(b.firstName);
    });
  }, [classStudents, currentAttendance, filterStatus]);
 
  const totalPages = Math.ceil(filteredStudents.length / itemsPerPage);
  const paginatedStudents = React.useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredStudents.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredStudents, currentPage, itemsPerPage]);
 
  // Single mark handler
  const handleSingleMark = (studentId: string, status: AttendanceStatus) => {
    if (!isEditable) return;
    setHasUnsavedChanges(true);
    setIsSaved(false);
    const targetStudent = classStudents.find(s => String(s.id) === String(studentId));
    const targetClass = targetStudent ? targetStudent.className : selectedClass;
    const targetSec = targetStudent ? targetStudent.section : selectedSection;

    const cleanCls = normalizeClass(targetClass);
    const cleanSec = normalizeSec(targetSec);
    const cleanSubj = (selectedSubject || '').trim().toLowerCase();
    const cleanPrd = (selectedPeriod || '').trim().toLowerCase();

    const periodKey = `${targetClass}_${targetSec}_${selectedSubject}_${selectedPeriod}_${date}`;
    const normPeriodKey = `${cleanCls}_${cleanSec}_${cleanSubj}_${cleanPrd}_${date}`;
    const specKey = `${targetClass}_${targetSec}_${selectedSubject}_${date}`;
    const normSpecKey = `${cleanCls}_${cleanSec}_${cleanSubj}_${date}`;
    const normKey = getRegisterKey(targetClass, targetSec, date);
    const rawNormKey = `${targetClass}_${targetSec}_${date}`;
    const legacyKey = `${selectedClass === 'All Classes' ? 'All' : selectedClass}_${selectedSection === 'All Sections' ? 'All' : selectedSection}_${selectedSubject}_${date}`;

    let newStatus: AttendanceStatus = status;
    setAttendanceRegistry(prev => {
      const keysToUpdate = [periodKey, normPeriodKey, specKey, normSpecKey, normKey, rawNormKey, legacyKey];
      const isAlreadySame = prev[periodKey]?.[studentId] === status || prev[normKey]?.[studentId] === status;

      if (isAlreadySame) {
        newStatus = null;
      }
      const updated = { ...prev };
      for (const k of keysToUpdate) {
        updated[k] = { ...(updated[k] || {}), [studentId]: newStatus };
      }
      return updated;
    });

    if (targetStudent && saveStudentAttendance) {
      saveStudentAttendance({
        studentId: targetStudent.id,
        rollNo: targetStudent.rollNo,
        admissionNo: targetStudent.admissionNo,
        studentName: `${targetStudent.firstName} ${targetStudent.lastName}`.trim(),
        className: targetStudent.className,
        section: targetStudent.section,
        date: date,
        subject: selectedSubject,
        period: selectedPeriod,
        status: newStatus,
        remarks: getStudentRemark(targetStudent.id, date) || '',
        markedBy: isTeacher ? teacherFullName : (user?.name || 'Administrator')
      });
      try {
        window.dispatchEvent(new Event('attendance_updated'));
      } catch {}
    }
  };

  // Matrix cell click toggle handler
  const handleMatrixCellClick = (student: Student, dateStr: string) => {
    if (!isEditable) return;
    setHasUnsavedChanges(true);
    setIsSaved(false);
    const currentStatus = getMatrixStatus(student, dateStr);
   
    let nextStatus: AttendanceStatus = null;
    if (currentStatus === null) nextStatus = 'Present';
    else if (currentStatus === 'Present') nextStatus = 'HalfDay';
    else if (currentStatus === 'HalfDay') nextStatus = 'Late';
    else if (currentStatus === 'Late') nextStatus = 'Absent';
    else if (currentStatus === 'Absent') nextStatus = null;
    else nextStatus = 'Present';
   
    const cleanCls = normalizeClass(student.className);
    const cleanSec = normalizeSec(student.section);
    const cleanSubj = (selectedSubject || '').trim().toLowerCase();
    const cleanPrd = (selectedPeriod || '').trim().toLowerCase();

    const periodKey = `${student.className}_${student.section}_${selectedSubject}_${selectedPeriod}_${dateStr}`;
    const normPeriodKey = `${cleanCls}_${cleanSec}_${cleanSubj}_${cleanPrd}_${dateStr}`;
    const specKey = `${student.className}_${student.section}_${selectedSubject}_${dateStr}`;
    const normSpecKey = `${cleanCls}_${cleanSec}_${cleanSubj}_${dateStr}`;
    const normKey = getRegisterKey(student.className, student.section, dateStr);
    const rawNormKey = `${student.className}_${student.section}_${dateStr}`;
    const legacyKey = `${selectedClass === 'All Classes' ? 'All' : selectedClass}_${selectedSection === 'All Sections' ? 'All' : selectedSection}_${selectedSubject}_${dateStr}`;

    setAttendanceRegistry(prev => {
      const keysToUpdate = [periodKey, normPeriodKey, specKey, normSpecKey, normKey, rawNormKey, legacyKey];
      const updated = { ...prev };

      for (const k of keysToUpdate) {
        updated[k] = { ...(updated[k] || {}), [student.id]: nextStatus };
      }
      return updated;
    });

    if (saveStudentAttendance) {
      saveStudentAttendance({
        studentId: student.id,
        rollNo: student.rollNo,
        admissionNo: student.admissionNo,
        studentName: `${student.firstName} ${student.lastName}`.trim(),
        className: student.className,
        section: student.section,
        date: dateStr,
        subject: selectedSubject,
        period: selectedPeriod,
        status: nextStatus,
        remarks: getStudentRemark(student.id, dateStr) || '',
        markedBy: isTeacher ? teacherFullName : (user?.name || 'Administrator')
      });
      try {
        window.dispatchEvent(new Event('attendance_updated'));
      } catch {}
    }
  };

  // Mark entire class
  const markAllClass = (status: AttendanceStatus) => {
    if (!isEditable) return;
    setHasUnsavedChanges(true);
    setIsSaved(false);
    const isMatrixMode = dateMode !== 'Daily';
    const datesToMark = isMatrixMode 
      ? matrixDates.filter(d => !checkSundayOrHoliday(d, holidays).isHoliday)
      : [date];

    setAttendanceRegistry(prev => {
      const updated = { ...prev };
      datesToMark.forEach(targetDate => {
        classStudents.forEach(st => {
          const cleanCls = normalizeClass(st.className);
          const cleanSec = normalizeSec(st.section);
          const cleanSubj = (selectedSubject || '').trim().toLowerCase();
          const cleanPrd = (selectedPeriod || '').trim().toLowerCase();

          const periodKey = `${st.className}_${st.section}_${selectedSubject}_${selectedPeriod}_${targetDate}`;
          const normPeriodKey = `${cleanCls}_${cleanSec}_${cleanSubj}_${cleanPrd}_${targetDate}`;
          const specKey = `${st.className}_${st.section}_${selectedSubject}_${targetDate}`;
          const normSpecKey = `${cleanCls}_${cleanSec}_${cleanSubj}_${targetDate}`;
          const normKey = getRegisterKey(st.className, st.section, targetDate);
          const rawNormKey = `${st.className}_${st.section}_${targetDate}`;
          const legacyKey = `${selectedClass === 'All Classes' ? 'All' : selectedClass}_${selectedSection === 'All Sections' ? 'All' : selectedSection}_${selectedSubject}_${targetDate}`;

          const keysToUpdate = [periodKey, normPeriodKey, specKey, normSpecKey, normKey, rawNormKey, legacyKey];
          for (const k of keysToUpdate) {
            updated[k] = { ...(updated[k] || {}), [st.id]: status };
          }
        });
      });
      return updated;
    });

    const recordsToSave: any[] = [];
    datesToMark.forEach(targetDate => {
      classStudents.forEach(st => {
        recordsToSave.push({
          studentId: st.id,
          rollNo: st.rollNo,
          admissionNo: st.admissionNo,
          studentName: `${st.firstName} ${st.lastName}`.trim(),
          className: st.className,
          section: st.section,
          date: targetDate,
          subject: selectedSubject,
          period: selectedPeriod,
          status: status,
          remarks: getStudentRemark(st.id, targetDate) || '',
          markedBy: isTeacher ? teacherFullName : (user?.name || 'Administrator')
        });
      });
    });

    if (saveBulkStudentAttendance) {
      saveBulkStudentAttendance({
        date: isMatrixMode ? undefined : date,
        className: selectedClass,
        section: selectedSection,
        subject: selectedSubject,
        period: selectedPeriod,
        records: recordsToSave
      });
    } else if (saveStudentAttendance) {
      recordsToSave.forEach(rec => saveStudentAttendance(rec));
    }

    try {
      window.dispatchEvent(new Event('attendance_updated'));
    } catch {}
  };

  const handleRemarkChange = (studentId: string, remark: string) => {
    if (!isEditable) return;
    setRemarksState(prev => ({
      ...prev,
      [`${date}_${studentId}`]: remark
    }));
    setHasUnsavedChanges(true);
    setIsSaved(false);
  };

  // Metrics calculation
  const summaryMetrics = React.useMemo(() => {
    let present = 0, absent = 0, halfDay = 0, late = 0;
    filteredStudents.forEach(s => {
      const status = getAttendanceStatus(s);
      if (status === 'Present') present++;
      if (status === 'Absent') absent++;
      if (status === 'HalfDay') halfDay++;
      if (status === 'Late') late++;
    });
    const markedCount = present + absent + halfDay + late;
    const percentage = filteredStudents.length ? Math.round(((present + late + (halfDay * 0.5)) / filteredStudents.length) * 100) : 0;
   
    return {
      total: filteredStudents.length,
      marked: markedCount,
      present, absent, halfDay, late,
      percentage
    };
  }, [filteredStudents, currentAttendance, attendanceRegistry, date, selectedSubject]);

  const handleSearchData = async () => {
    setIsSearching(true);
    try {
      if (fetchStudents && (!allStudents || allStudents.length === 0)) {
        await fetchStudents();
      }
      const periodLabel = selectedPeriod && selectedPeriod !== 'Select Period' ? (selectedPeriod.includes('(') ? selectedPeriod.split('(')[0].trim() : selectedPeriod) : 'All Periods';
      addToast(
        'success',
        'Attendance Records Loaded',
        `Displaying ${classStudents.length} student${classStudents.length === 1 ? '' : 's'} for ${selectedClass} ${selectedSection !== 'All Sections' ? `(Section ${selectedSection})` : ''} • ${selectedSubject} • ${periodLabel}`
      );
    } catch (err) {
      console.warn("Search refresh failed", err);
    } finally {
      setTimeout(() => setIsSearching(false), 300);
    }
  };

  const handleSaveAttendance = async () => {
    if (isTeacher && !isAuthorizedClassTeacher) {
      addToast('warning', 'Class Teacher Only', 'Only the assigned Class Teacher is authorized to save attendance for this class and section.');
      return;
    }

    const isMatrixMode = dateMode !== 'Daily';
    const datesToSave = isMatrixMode ? matrixDates : [date];

    // Check if any attendance is marked across the active dates
    let hasAnyMarked = false;
    for (const d of datesToSave) {
      for (const st of classStudents) {
        const s = isMatrixMode ? getMatrixStatus(st, d) : getAttendanceStatus(st);
        if (s && s !== 'Holiday') {
          hasAnyMarked = true;
          break;
        }
      }
      if (hasAnyMarked) break;
    }

    if (!hasAnyMarked) {
      addToast('warning', 'No Attendance Marked', 'Please mark attendance status for at least one student before saving.');
      return;
    }

    setIsSaving(true);
    try {
      const recordsToSave: any[] = [];
      const registryUpdates: Array<{ key: string; studentId: string; status: AttendanceStatus }> = [];

      for (const d of datesToSave) {
        classStudents.forEach(st => {
          const status = isMatrixMode ? getMatrixStatus(st, d) : getAttendanceStatus(st);
          if (!status || status === 'Holiday') return;

          const cleanCls = normalizeClass(st.className);
          const cleanSec = normalizeSec(st.section);
          const cleanSubj = (selectedSubject || '').trim().toLowerCase();
          const cleanPrd = (selectedPeriod || '').trim().toLowerCase();

          const periodKey = `${st.className}_${st.section}_${selectedSubject}_${selectedPeriod}_${d}`;
          const normPeriodKey = `${cleanCls}_${cleanSec}_${cleanSubj}_${cleanPrd}_${d}`;
          const specKey = `${st.className}_${st.section}_${selectedSubject}_${d}`;
          const normSpecKey = `${cleanCls}_${cleanSec}_${cleanSubj}_${d}`;
          const normKey = getRegisterKey(st.className, st.section, d);
          const rawNormKey = `${st.className}_${st.section}_${d}`;
          const legacyKey = `${selectedClass === 'All Classes' ? 'All' : selectedClass}_${selectedSection === 'All Sections' ? 'All' : selectedSection}_${selectedSubject}_${d}`;

          const keysToUpdate = [periodKey, normPeriodKey, specKey, normSpecKey, normKey, rawNormKey, legacyKey];
          for (const k of keysToUpdate) {
            registryUpdates.push({ key: k, studentId: st.id, status });
          }

          recordsToSave.push({
            studentId: st.id,
            rollNo: st.rollNo,
            admissionNo: st.admissionNo,
            studentName: `${st.firstName} ${st.lastName}`.trim(),
            className: st.className,
            section: st.section,
            date: d,
            subject: selectedSubject,
            period: selectedPeriod,
            status: status,
            remarks: getStudentRemark(st.id, d) || '',
            markedBy: isTeacher ? teacherFullName : (user?.name || 'Administrator')
          });
        });
      }

      setAttendanceRegistry(prev => {
        const updated = { ...prev };
        for (const item of registryUpdates) {
          updated[item.key] = { ...(updated[item.key] || {}), [item.studentId]: item.status };
        }
        return updated;
      });

      if (saveBulkStudentAttendance && recordsToSave.length > 0) {
        await saveBulkStudentAttendance({
          date: isMatrixMode ? undefined : date,
          className: selectedClass,
          section: selectedSection,
          subject: selectedSubject,
          period: selectedPeriod,
          records: recordsToSave
        });
      } else if (saveStudentAttendance) {
        recordsToSave.forEach(rec => saveStudentAttendance(rec));
      }

      try {
        window.dispatchEvent(new Event('attendance_updated'));
      } catch {}

      if (fetchStudentAttendanceData) {
        fetchStudentAttendanceData();
      }

      addToast('success', 'Attendance Register Saved', `Saved attendance entries for ${recordsToSave.length} record${recordsToSave.length === 1 ? '' : 's'}.`);
      setHasUnsavedChanges(false);
      setIsSaved(true);
      setIsEditable(false);
    } catch (err: any) {
      console.error("Save attendance error:", err);
      addToast('error', 'Save Failed', err.message || 'Failed to save attendance.');
    } finally {
      setIsSaving(false);
    }
  };

  // Excel Exporter
  const handleExportCSV = () => {
    if (filteredStudents.length === 0) {
      addToast('warning', 'Download Blocked', 'Roster list is empty.');
      return;
    }
    setIsDownloading(true);
   
    setTimeout(() => {
      try {
        const rows: any[][] = [];
        let filename = "";
        let sheetName = "Attendance";

        if (dateMode === 'Daily') {
          rows.push(["Student ID", "Student Name", "Class", "Section", "Status", "Remarks"]);
          filteredStudents.forEach(s => {
            const status = getAttendanceStatus(s) || 'Unmarked';
            const remark = getStudentRemark(s.id, date) || "";
            rows.push([s.id, `${s.firstName} ${s.lastName}`, s.className, s.section, status, remark]);
          });
          filename = `Attendance_${selectedClass.replace(/\s+/g, '_')}_${selectedSection.replace(/\s+/g, '_')}_${date}`;
          sheetName = `Daily_${date}`;
        } else {
          const dateHeaders = matrixDates.map(d => {
            const dayNum = d.split('-')[2];
            const holCheck = checkSundayOrHoliday(d, holidays);
            return holCheck.isHoliday ? `${dayNum} (H)` : dayNum;
          });
          rows.push(["Student ID", "Student Name", "Class", "Section", ...dateHeaders, "Present (P)", "Half Day (HD)", "Late (L)", "Absent (A)", "Holiday (H)", "Attendance %"]);
         
          filteredStudents.forEach(s => {
            let pCount = 0;
            let aCount = 0;
            let hdCount = 0;
            let lCount = 0;
            let hCount = 0;
           
            const dateCells = matrixDates.map(d => {
              const status = getMatrixStatus(s, d);
              const holCheck = checkSundayOrHoliday(d, holidays);
              if (status === 'Present') { pCount++; return 'P'; }
              if (status === 'Absent') { aCount++; return 'A'; }
              if (status === 'HalfDay') { hdCount++; return 'HD'; }
              if (status === 'Late') { lCount++; return 'L'; }
              if (status === 'Holiday' || (holCheck.isHoliday && status !== 'Present' && status !== 'Absent' && status !== 'HalfDay' && status !== 'Late')) {
                hCount++; return 'H';
              }
              return '-';
            });
           
            const netWorkingDays = matrixDates.length - hCount;
            const pct = netWorkingDays > 0 ? Math.round(((pCount + lCount + (hdCount * 0.5)) / netWorkingDays) * 100) : 100;
            rows.push([s.id, `${s.firstName} ${s.lastName}`, s.className, s.section, ...dateCells, pCount, hdCount, lCount, aCount, hCount, `${pct}%`]);
          });
          filename = `Attendance_${selectedClass.replace(/\s+/g, '_')}_${selectedSection.replace(/\s+/g, '_')}_${dateMode === 'Monthly' ? month : `${startDate}_to_${endDate}`}`;
          sheetName = "Matrix Register";
        }
       
        exportToExcel(rows, filename, sheetName);
        addToast('success', 'Download Complete', 'Attendance Excel report has been downloaded.');
      } catch (err: any) {
        console.error("Attendance export error:", err);
        addToast('error', 'Export Failed', err.message || 'Failed to export attendance.');
      } finally {
        setIsDownloading(false);
      }
    }, 400);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 text-xs pb-12">
     
      {/* Header Cockpit Card - Vertically Compact */}
      <div className="glass-card py-3 px-5 rounded-2xl border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="space-y-1">
          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-brand-600 dark:text-brand-400 shrink-0" />
            Student Attendance
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500 font-bold">
            <span>🏫 Class: <strong className="text-slate-855 dark:text-slate-200">
              {displayClassSummary}
            </strong></span>
            {selectedClass !== 'Select Class' && selectedClass !== 'All Classes' && selectedSection !== 'Select Section' && selectedSection !== 'All Sections' && (
              <span>👤 Class Teacher: <strong className="text-slate-855 dark:text-slate-200">{teacherFullName}</strong></span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isAggregatedView && (canEditAttendance || canUnlockAttendance) && (
            <button
              type="button"
              onClick={() => setIsEditable(!isEditable)}
              className={`px-3.5 py-1.5 rounded-xl font-bold transition-all flex items-center gap-1.5 text-xs shadow-xs cursor-pointer ${
                isEditable
                  ? 'bg-amber-100 text-amber-900 hover:bg-amber-200 border border-amber-300 dark:bg-amber-955/60 dark:text-amber-300 dark:border-amber-800'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
              }`}
            >
              {isEditable ? (
                <>
                  <Unlock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Editing Enabled</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Unlock Editing</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Control Filters Row */}
      <div className="glass-card p-4 rounded-2xl border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900">
        <div className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 ${dateMode === 'Custom Range' ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-3 items-center`}>
          <div>
            <select
              aria-label="Date Mode"
              value={dateMode}
              onChange={e => {
                const mode = e.target.value as any;
                setDateMode(mode);
                if (mode === 'Daily' && !date) {
                  setDate(todayStr);
                }
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-brand-500 transition-colors cursor-pointer"
            >
              <option value="Select">Select Date Mode</option>
              <option value="Daily">Daily</option>
              <option value="Monthly">Monthly</option>
              <option value="Custom Range">Custom Range</option>
            </select>
          </div>

          <div className={dateMode === 'Custom Range' ? 'sm:col-span-2 lg:col-span-2' : ''}>
            {(dateMode === 'Daily' || dateMode === 'Select') && (
              <input
                aria-label="Date Selection"
                type="date"
                value={date}
                max={todayStr}
                onChange={e => {
                  const val = e.target.value;
                  if (val > todayStr) {
                    addToast('error', 'Future Date Not Allowed', 'Attendance cannot be marked or viewed for future dates.');
                    setDate(todayStr);
                    return;
                  }
                  setDate(val);
                }}
                onClick={e => e.currentTarget.showPicker?.()}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-brand-500 transition-colors"
              />
            )}
            {dateMode === 'Monthly' && (
              <input
                aria-label="Date Selection"
                type="month"
                value={month}
                max={currentMonthStr}
                onChange={e => {
                  const val = e.target.value;
                  if (val > currentMonthStr) {
                    addToast('error', 'Future Month Not Allowed', 'Attendance cannot be viewed for future months.');
                    setMonth(currentMonthStr);
                    return;
                  }
                  setMonth(val);
                }}
                onClick={e => e.currentTarget.showPicker?.()}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-brand-500 transition-colors"
              />
            )}
            {dateMode === 'Custom Range' && (
              <div className="flex items-center gap-2">
                <input
                  aria-label="Start Date"
                  type="date"
                  value={startDate}
                  max={todayStr}
                  onChange={e => {
                    const val = e.target.value;
                    if (val > todayStr) {
                      addToast('error', 'Future Date Not Allowed', 'Start date cannot be in the future.');
                      setStartDate(todayStr);
                      return;
                    }
                    setStartDate(val);
                  }}
                  onClick={e => e.currentTarget.showPicker?.()}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-brand-500 transition-colors"
                />
                <span className="text-slate-400 font-bold">-</span>
                <input
                  aria-label="End Date"
                  type="date"
                  value={endDate}
                  max={todayStr}
                  onChange={e => {
                    const val = e.target.value;
                    if (val > todayStr) {
                      addToast('error', 'Future Date Not Allowed', 'End date cannot be in the future.');
                      setEndDate(todayStr);
                      return;
                    }
                    setEndDate(val);
                  }}
                  onClick={e => e.currentTarget.showPicker?.()}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-brand-500 transition-colors"
                />
              </div>
            )}
          </div>

          <div>
            <select
              aria-label="Class"
              value={selectedClass}
              onChange={e => {
                const newClass = e.target.value;
                setSelectedClass(newClass);
                if (newClass === 'Select Class') {
                  setSelectedSection('Select Section');
                } else if (newClass === 'All Classes') {
                  setSelectedSection('All Sections');
                } else {
                  let availableSecs: string[] = [];
                  if (isTeacher && teacherClasses.length > 0) {
                    const matched = teacherClasses.filter(c => matchesClassName(c.className, newClass));
                    availableSecs = matched.map(c => (c.section || 'A').replace(/^section\s*/i, '').trim());
                  } else {
                    const fromAcademic = (academicClasses || []).find(ac => matchesClassName(ac.name, newClass));
                    const academicSections = (fromAcademic?.sections || []).map((s: any) => {
                      const raw = typeof s === 'string' ? s : s.name || s.sectionName || 'A';
                      return raw.replace(/^section\s*/i, '').trim() || 'A';
                    });
                    const fromStudents = (allStudents || [])
                      .filter(s => matchesClassName(s.className, newClass))
                      .map(s => (s.section || '').replace(/^section\s*/i, '').trim())
                      .filter(Boolean);
                    availableSecs = Array.from(new Set([...academicSections, ...fromStudents])).filter(Boolean);
                  }
                  const cleanSecs = Array.from(new Set(availableSecs)).filter(Boolean);
                  if (cleanSecs.length > 0 && selectedSection && selectedSection !== 'Select Section' && (cleanSecs.includes(selectedSection) || selectedSection === 'All Sections')) {
                    // keep current section if valid or if user chose All Sections
                  } else if (cleanSecs.length > 0) {
                    setSelectedSection(cleanSecs[0]);
                  } else {
                    setSelectedSection('All Sections');
                  }
                }
              }}
              disabled={isTeacher && teacherClasses.length === 0}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-brand-500 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isTeacher && teacherClasses.length === 0 ? (
                <option value="Select Class">No Assigned Classes</option>
              ) : (
                classOptions.map(cls => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <select
              aria-label="Section"
              value={selectedSection}
              onChange={e => setSelectedSection(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-brand-500 transition-colors cursor-pointer"
            >
              {sectionOptions.map(sec => {
                const displayLabel = sec === 'Select Section' || sec === 'All Sections' 
                  ? sec 
                  : (sec.toLowerCase() === 'unassigned' ? 'Unassigned' : (sec.toLowerCase().startsWith('section') ? sec : `Section ${sec}`));
                return (
                  <option key={sec} value={sec}>
                    {displayLabel}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <select
              aria-label="Status"
              value={filterStatus || 'All'}
              onChange={e => setFilterStatus(e.target.value as any)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-brand-500 transition-colors cursor-pointer"
            >
              <option value="All">All Statuses</option>
              <option value="Present">Present</option>
              <option value="Absent">Absent</option>
              <option value="HalfDay">Half Day</option>
              <option value="Late">Late</option>
            </select>
          </div>
        </div>
      </div>

      {!isFilterSelected ? (
        <div className="glass-card p-10 sm:p-16 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 text-center space-y-4 shadow-xs my-4">
          <div className="w-16 h-16 rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center mx-auto border border-brand-200/60 dark:border-brand-800/60 shadow-xs">
            <Filter className="w-8 h-8" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              {isTeacher && teacherClasses.length === 0 ? 'No Assigned Classes' : 'Select Filter Options'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
              {isTeacher && teacherClasses.length === 0
                ? 'You do not have any classes assigned to your profile yet. Please contact the administrator to assign classes.'
                : (
                  <>Please select a {dateMode === 'Select' && <><strong>Date Mode</strong> and </>}<strong>Class</strong> from the filter bar above to view attendance records and summary metrics.</>
                )}
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Horizontal Summary Strip */}
          <div className="glass-card rounded-2xl p-4 border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 shadow-sm flex items-center justify-between overflow-x-auto">
            <div className="flex items-center gap-8 lg:gap-16 pl-2">
              <div className="flex flex-col items-center">
                <span className="text-[10px] text-slate-400 font-bold uppercase">Total Students</span>
                <span className="text-lg font-black text-slate-855 dark:text-white">{summaryMetrics.total}</span>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase">Present</span>
                <span className="text-lg font-black text-emerald-700 dark:text-emerald-455">{summaryMetrics.present}</span>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-[10px] text-rose-600 dark:text-rose-455 font-bold uppercase">Absent</span>
                <span className="text-lg font-black text-rose-700 dark:text-rose-455">{summaryMetrics.absent}</span>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold uppercase">Half Day</span>
                <span className="text-lg font-black text-amber-700 dark:text-amber-400">{summaryMetrics.halfDay}</span>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-[10px] text-orange-600 dark:text-orange-400 font-bold uppercase">Late</span>
                <span className="text-lg font-black text-orange-700 dark:text-orange-400">{summaryMetrics.late}</span>
              </div>
            </div>
     
            <div className="flex items-center gap-3 pl-4 lg:border-l border-slate-200 dark:border-slate-800">
              <div className="text-right">
                <p className="text-[10px] text-slate-400 font-bold uppercase">Attendance Rate</p>
                <p className="text-xl font-black text-brand-600 dark:text-brand-400">{summaryMetrics.percentage}%</p>
              </div>
            </div>
          </div>
 
      {/* Attendance marking sheet table (Full Screen Width) */}
      <div className="w-full space-y-6">
        <div className="glass-card p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900 space-y-4 shadow-sm">
           
            {/* Sheet Actions Header */}
            <div className="flex flex-col gap-3 pb-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-sm text-slate-855 dark:text-slate-200">
                    Attendance ({classStudents.length} Students)
                  </span>
                  {!isAggregatedView && (
                    <span className="px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300 font-bold text-[10.5px] border border-brand-200/60 dark:border-brand-800 whitespace-nowrap">
                      {selectedSubject} &bull; {selectedPeriod}
                    </span>
                  )}
                  {hasUnsavedChanges ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-955/60 dark:text-amber-300 border border-amber-300/80 dark:border-amber-700/80">
                      Unsaved edits
                    </span>
                  ) : isSaved ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-955/60 dark:text-emerald-300 border border-emerald-300/80 dark:border-emerald-700/80 flex items-center gap-1">
                      <Check className="w-3 h-3 stroke-[2.5]" /> Saved
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap justify-start lg:justify-end ml-auto">
                  {(canCreateAttendance || canEditAttendance) && (
                    <button
                      onClick={() => markAllClass('Present')}
                      disabled={!isEditable}
                      className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-350 font-bold transition-colors disabled:opacity-50 cursor-pointer text-xs whitespace-nowrap"
                    >
                      Mark All Present
                    </button>
                  )}
                  {canExportAttendance && (
                    <button
                      onClick={handleExportCSV}
                      disabled={isDownloading}
                      className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 dark:bg-sky-955/40 dark:text-sky-350 font-bold transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer text-xs whitespace-nowrap"
                    >
                      {isDownloading ? (
                        <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400" />
                      ) : (
                        <FileSpreadsheet className="w-4 h-4" />
                      )}
                      {isDownloading ? 'Downloading...' : 'Download'}
                    </button>
                  )}
                  {(canCreateAttendance || canEditAttendance) && (isEditable ? (
                    <button
                      onClick={handleSaveAttendance}
                      disabled={isSaving}
                      className="bg-brand-600 hover:bg-brand-700 text-white rounded-xl shadow-md shadow-brand-500/25 transition-all py-1.5 px-4 flex items-center gap-1.5 text-xs font-black disabled:opacity-50 cursor-pointer whitespace-nowrap active:scale-95"
                    >
                      {isSaving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>{isSaving ? 'Saving...' : hasUnsavedChanges ? 'Save Attendance' : 'Save & Lock'}</span>
                    </button>
                  ) : (
                    <button
                      disabled
                      className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/60 rounded-xl py-1.5 px-4 flex items-center gap-1.5 text-xs font-black cursor-default whitespace-nowrap select-none"
                    >
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 stroke-[2.5]" />
                      <span>Saved & Locked</span>
                    </button>
                  ))}
                </div>
              </div>
 
              {isTeacher && !isAuthorizedClassTeacher ? (
                <div className="p-3 rounded-2xl border text-[11px] font-semibold flex items-start sm:items-center gap-2.5 transition-all bg-rose-50/80 dark:bg-rose-955/20 border-rose-200 dark:border-rose-900/40 text-rose-800 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5 sm:mt-0" />
                  <span>
                    <strong className="font-extrabold text-rose-900 dark:text-rose-200">Class Teacher Permission Only:</strong> Only the assigned Class Teacher is authorized to take and save student attendance for this class and section.
                  </span>
                </div>
              ) : isAggregatedView ? (
                <div className="p-3 rounded-2xl border text-[11px] font-semibold flex items-start sm:items-center gap-2.5 transition-all bg-indigo-50/50 dark:bg-indigo-955/10 border-indigo-200/50 dark:border-indigo-900/30 text-indigo-800 dark:text-indigo-300">
                  <AlertCircle className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5 sm:mt-0" />
                  <span>
                    <strong className="font-extrabold text-indigo-900 dark:text-indigo-200">Read-Only View:</strong> Marking attendance is disabled because you are viewing multiple classes/sections. To enable marking, please select a specific <strong>Class</strong> and <strong>Section</strong>.
                  </span>
                </div>
              ) : (
                <div className={`p-3 rounded-2xl border text-[11px] font-semibold flex items-start sm:items-center gap-2.5 transition-all ${
                  isEditable
                    ? 'bg-amber-50/50 dark:bg-amber-955/15 border-amber-250/70 dark:border-amber-900/40 text-amber-800 dark:text-amber-300'
                    : isSaved
                    ? 'bg-emerald-50/80 dark:bg-emerald-955/20 border-emerald-250/80 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300'
                    : 'bg-slate-50/60 dark:bg-slate-800/30 border-slate-200/60 dark:border-slate-750/50 text-slate-650 dark:text-slate-400'
                }`}>
                  {isEditable ? (
                    <>
                      <Edit2 className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5 sm:mt-0 animate-pulse" />
                      <span>
                        <strong className="font-extrabold text-amber-900 dark:text-amber-200">
                          {dateMode === 'Daily' ? 'Edit Mode Enabled:' : 'Monthly Edit Mode Enabled:'}
                        </strong>{' '}
                        {dateMode === 'Daily' ? (
                          <>
                            Click on{' '}
                            <span className="mx-1 px-1.5 py-0.5 rounded bg-emerald-500 text-white font-bold text-[9px] uppercase">Present</span>,{' '}
                            <span className="mx-1 px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold text-[9px] uppercase">Absent</span>,{' '}
                            <span className="mx-1 px-1.5 py-0.5 rounded bg-amber-400 text-amber-955 font-bold text-[9px] uppercase">Half Day</span>, or{' '}
                            <span className="mx-1 px-1.5 py-0.5 rounded bg-orange-500 text-white font-bold text-[9px] uppercase">Late</span>{' '}
                            to update any student's record. Click <strong>Save Attendance</strong> at the top right when you are finished.
                          </>
                        ) : (
                          <>
                            Click directly on any cell in the grid to cycle through student attendance statuses (<strong className="text-emerald-600">P</strong> → <strong className="text-amber-500">HD</strong> → <strong className="text-orange-500">L</strong> → <strong className="text-rose-600">A</strong> → <strong className="text-slate-400">-</strong>). Click <strong>Save Attendance</strong> at the top right when you are finished.
                          </>
                        )}
                      </span>
                    </>
                  ) : isSaved ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
                      <span>
                        <strong className="font-extrabold text-emerald-900 dark:text-emerald-200">Attendance Register Saved:</strong>{' '}
                        All attendance entries have been recorded and saved successfully. Click{' '}
                        <span className="mx-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-bold text-[9px]">Unlock Editing</span>{' '}
                        in the header if you need to modify attendance entries.
                      </span>
                    </>
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5 text-slate-450 shrink-0 mt-0.5 sm:mt-0" />
                      <span>
                        <strong className="font-extrabold text-slate-700 dark:text-slate-350">Read-Only Mode:</strong> Records are locked to prevent accidental modifications. Click the
                        <span className="mx-1.5 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[9px]">Unlock Editing</span>
                        button in the top header if you need to modify attendance entries.
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
 
            {/* Table View Toggle */}
            {dateMode === 'Daily' ? (
              <div id="printable-content" className="border border-slate-150 dark:border-slate-800/80 rounded-2xl overflow-hidden mt-2 p-4 print:p-0 print:border-none">
                <SchoolPrintHeader
                  title={`Daily Attendance Register - Class ${selectedClass} (${selectedSection})`}
                  subtitle={`Date: ${date}`}
                />
                <table className="w-full text-center border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/40 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                      <th className="py-3 px-4 w-28 whitespace-nowrap text-center">Student ID</th>
                      <th className="py-3 px-4 whitespace-nowrap text-center">Student Name</th>
                      <th className="py-3 px-4 text-center whitespace-nowrap">Attendance Status</th>
                      <th className="py-3 px-4 whitespace-nowrap text-center">Remarks (Optional)</th>
                    </tr>
                  </thead>
                  <tbody className="font-medium">
                    {loading ? (
                      <tr>
                        <td colSpan={4} className="py-12 text-center">
                          <LoadingSpinner text="Loading..." />
                        </td>
                      </tr>
                    ) : paginatedStudents.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-12 text-center text-slate-400 italic">No students found matching your filters.</td>
                      </tr>
                    ) : (
                      paginatedStudents.map((st, idx) => {
                        const status = getAttendanceStatus(st);
                        const remarkText = getStudentRemark(st.id, date);
                        const hasRemark = Boolean(remarkText && remarkText.trim());
                        const isLong = remarkText.length > 30;
                        const displayText = isLong ? `${remarkText.slice(0, 30)}...` : remarkText;

                        return (
                          <tr key={st.id} className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/30 text-slate-850 dark:text-slate-200 border-b border-slate-100/50 dark:border-slate-800/50 ${idx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/30 dark:bg-slate-800/10'}`}>
                            <td className="py-3.5 px-4 font-mono font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap text-center">
                              {st.id}
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <div className="flex flex-col items-center justify-center">
                                <span className="font-extrabold text-slate-900 dark:text-white block text-center">
                                  {st.firstName} {st.lastName}
                                </span>
                                {selectedClass === 'All Classes' && (
                                  <span className="text-[10px] text-slate-400 font-bold block text-center mt-0.5">
                                    {st.className}-{st.section}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <div className="flex items-center justify-center">
                                <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 gap-1 shadow-xs">
                                  {(['Present', 'Absent', 'HalfDay', 'Late'] as const).map(stType => {
                                    const isSelected = status === stType;
                                    const label = stType === 'HalfDay' ? 'Half Day' : stType;

                                    let activeClasses = '';
                                    let Icon = Check;
                                    if (stType === 'Present') {
                                      activeClasses = 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30 font-black';
                                      Icon = Check;
                                    } else if (stType === 'Absent') {
                                      activeClasses = 'bg-rose-600 text-white shadow-sm shadow-rose-600/30 font-black';
                                      Icon = X;
                                    } else if (stType === 'HalfDay') {
                                      activeClasses = 'bg-amber-500 text-white shadow-sm shadow-amber-500/30 font-black';
                                      Icon = Clock;
                                    } else if (stType === 'Late') {
                                      activeClasses = 'bg-orange-500 text-white shadow-sm shadow-orange-500/30 font-black';
                                      Icon = AlertCircle;
                                    }

                                    const unselectedClasses = 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/80 dark:hover:bg-slate-700/60 font-bold';

                                    return (
                                      <button
                                        key={stType}
                                        type="button"
                                        disabled={!isEditable}
                                        onClick={() => handleSingleMark(st.id, stType)}
                                        className={`px-3 py-1.5 rounded-lg text-[10.5px] uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed select-none ${
                                          isSelected ? activeClasses : unselectedClasses
                                        } ${!isEditable && !isSelected ? 'opacity-40' : ''}`}
                                      >
                                        <Icon className={`w-3 h-3 ${isSelected ? 'text-white stroke-[2.5]' : 'opacity-50 stroke-[2]'}`} />
                                        <span>{label}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              {hasRemark ? (
                                <div className="flex items-center justify-center">
                                  <div className="relative group inline-flex items-center justify-center max-w-[200px] w-full">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isEditable) {
                                          setRemarkModalStudent(st);
                                          setTempRemark(remarkText);
                                        }
                                      }}
                                      disabled={!isEditable}
                                      title={remarkText}
                                      className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50/80 dark:bg-amber-955/20 border border-amber-200/80 dark:border-amber-900/60 text-amber-800 dark:text-amber-300 text-xs font-bold cursor-pointer text-center hover:bg-amber-100/90 dark:hover:bg-amber-900/40 transition-all shadow-xs hover:shadow-sm active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100"
                                    >
                                      <span className="truncate max-w-[155px] text-center">{displayText}</span>
                                      {isEditable && (
                                        <Edit2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 stroke-[2.5] opacity-80 group-hover:opacity-100 transition-opacity" />
                                      )}
                                    </button>

                                    {/* Hover Tooltip displaying full remark */}
                                    {isLong && (
                                      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:flex flex-col items-center z-50 pointer-events-none min-w-[200px] max-w-xs animate-in fade-in zoom-in-95 duration-150">
                                        <div className="bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs rounded-xl py-2 px-3 shadow-2xl text-center whitespace-normal break-words font-medium border border-slate-700 dark:border-slate-300">
                                          {remarkText}
                                        </div>
                                        <div className="w-2.5 h-2.5 bg-slate-900 dark:bg-slate-100 rotate-45 -mt-1 shadow-sm"></div>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center justify-center">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRemarkModalStudent(st);
                                      setTempRemark('');
                                    }}
                                    disabled={!isEditable}
                                    title={isEditable ? 'Add attendance remark' : 'Unlock editing to add remarks'}
                                    className="mx-auto w-full max-w-[200px] px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/40 dark:hover:bg-brand-900/50 border border-brand-200/80 dark:border-brand-800/80 text-brand-700 dark:text-brand-300 hover:text-brand-800 dark:hover:text-brand-200 font-bold text-xs shadow-xs hover:shadow-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed select-none active:scale-95 disabled:active:scale-100 text-center"
                                  >
                                    <Plus className="w-3.5 h-3.5 stroke-[2.5] text-brand-600 dark:text-brand-400" />
                                    <span>Add Remark</span>
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="border border-slate-150 dark:border-slate-800/80 rounded-2xl overflow-hidden mt-2">
                <div className="overflow-x-auto scrollbar-thin">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/40 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                        <th className="py-3 px-3 min-w-[150px] sticky left-0 bg-slate-50 dark:bg-slate-800/90 z-10 shadow-sm border-r border-slate-200 dark:border-slate-700 text-center">Student Name</th>
                        {matrixDates.map(d => {
                          const dayNum = parseInt(d.split('-')[2], 10);
                          const holCheck = checkSundayOrHoliday(d, holidays);
                          return (
                            <th
                              key={d}
                              className={`py-3 px-1 text-center min-w-[28px] font-mono ${
                                holCheck.isHoliday
                                  ? 'bg-purple-100/90 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 font-black border-b-2 border-purple-400'
                                  : ''
                              }`}
                              title={holCheck.isHoliday ? `${d} - ${holCheck.name}` : d}
                            >
                              {dayNum}
                            </th>
                          );
                        })}
                        <th className="py-3 px-2 text-center text-emerald-600">P</th>
                        <th className="py-3 px-2 text-center text-amber-500">HD</th>
                        <th className="py-3 px-2 text-center text-orange-500">L</th>
                        <th className="py-3 px-2 text-center text-rose-600">A</th>
                        <th className="py-3 px-2 text-center text-purple-600">H</th>
                        <th className="py-3 px-2 text-center text-sky-600">%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                      {loading ? (
                        <tr>
                          <td colSpan={matrixDates.length + 6} className="py-12 text-center">
                            <LoadingSpinner text="Loading..." />
                          </td>
                        </tr>
                      ) : paginatedStudents.length === 0 ? (
                        <tr>
                          <td colSpan={matrixDates.length + 6} className="py-12 text-center text-slate-400 italic">No students found matching your filters.</td>
                        </tr>
                      ) : (
                        paginatedStudents.map((st, idx) => {
                          let pCount = 0;
                          let aCount = 0;
                          let hdCount = 0;
                          let lCount = 0;
                          let hCount = 0;
                         
                          return (
                            <tr key={st.id} className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/30 text-slate-855 dark:text-slate-200 ${idx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/30 dark:bg-slate-800/10'}`}>
                              <td className={`py-2 px-3 whitespace-nowrap sticky left-0 z-10 border-r border-slate-200 dark:border-slate-700 shadow-sm text-center ${idx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50 dark:bg-slate-800'}`}>
                                <span className="font-extrabold text-slate-900 dark:text-white block text-center">{st.firstName} {st.lastName}</span>
                                <span className="text-[9px] font-mono text-slate-400 block text-center">ID: {st.id} • {st.className}-{st.section}</span>
                              </td>
                              {matrixDates.map(d => {
                                const status = getMatrixStatus(st, d);
                                const holCheck = checkSundayOrHoliday(d, holidays);
                                let code = '-';
                                let badgeStyle = 'text-slate-400';
                                
                                if (status === 'Present') { code = 'P'; pCount++; badgeStyle = 'text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 dark:text-emerald-400 font-bold'; }
                                else if (status === 'Absent') { code = 'A'; aCount++; badgeStyle = 'text-rose-700 bg-rose-100 dark:bg-rose-500/10 dark:text-rose-400 font-black'; }
                                else if (status === 'HalfDay') { code = 'HD'; hdCount++; badgeStyle = 'text-amber-700 bg-amber-50 dark:bg-amber-500/10 dark:text-amber-400 font-bold'; }
                                else if (status === 'Late') { code = 'L'; lCount++; badgeStyle = 'text-orange-700 bg-orange-50 dark:bg-orange-500/10 dark:text-orange-400 font-bold'; }
                                else if (status === 'Holiday' || holCheck.isHoliday) {
                                  code = 'H';
                                  hCount++;
                                  badgeStyle = 'text-purple-700 bg-purple-100 dark:bg-purple-950/60 dark:text-purple-300 font-extrabold border border-purple-200/80 dark:border-purple-800/80';
                                }
                                
                                const cellTooltip = holCheck.isHoliday ? `${d} - ${holCheck.name}` : d;

                                return (
                                  <td key={d} className="py-2 px-0.5 text-center font-mono font-bold text-[10px]">
                                    {isEditable ? (
                                      <button
                                        onClick={() => handleMatrixCellClick(st, d)}
                                        className={`inline-block w-6 py-0.5 rounded transition-all hover:scale-110 active:scale-95 shadow-xs border border-dashed ${
                                          code !== '-'
                                            ? `${badgeStyle} border-transparent`
                                            : 'text-slate-400 bg-slate-50 dark:bg-slate-800/40 border-slate-300 dark:border-slate-700 hover:border-slate-450 dark:hover:border-slate-500 hover:text-slate-600 dark:hover:text-slate-300'
                                        }`}
                                        title={cellTooltip}
                                      >
                                        {code}
                                      </button>
                                    ) : (
                                      code !== '-' ? (
                                        <span className={`inline-block w-6 py-0.5 rounded ${badgeStyle}`} title={cellTooltip}>{code}</span>
                                      ) : (
                                        <span className={badgeStyle} title={cellTooltip}>{code}</span>
                                      )
                                    )}
                                  </td>
                                );
                              })}
                              <td className="py-2 px-2 text-center font-bold text-emerald-600">{pCount}</td>
                              <td className="py-2 px-2 text-center font-bold text-amber-500">{hdCount}</td>
                              <td className="py-2 px-2 text-center font-bold text-orange-500">{lCount}</td>
                              <td className="py-2 px-2 text-center font-bold text-rose-600">{aCount}</td>
                              <td className="py-2 px-2 text-center font-bold text-purple-600">{hCount}</td>
                              <td className="py-2 px-2 text-center font-extrabold text-sky-600 bg-sky-50/30 dark:bg-sky-900/10">
                                {(() => {
                                  const netDays = matrixDates.length - hCount;
                                  return netDays > 0 ? Math.round(((pCount + lCount + (hdCount * 0.5)) / netDays) * 100) : 100;
                                })()}%
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {/* Pagination Controls */}
            {filteredStudents.length > 0 && (
              <div className="pt-2">
                <Pagination
                  currentPage={currentPage}
                  totalItems={filteredStudents.length}
                  itemsPerPage={itemsPerPage}
                  onPageChange={setCurrentPage}
                  onItemsPerPageChange={(n) => { setItemsPerPage(n); setCurrentPage(1); }}
                  label="students"
                />
              </div>
            )}
          </div>
        </div>
      </>
      )}
 
      {/* ----------------- MODAL: Student Profile Detailed Viewer ----------------- */}
      {profileStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-805 rounded-2xl sm:rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl animate-in zoom-in-95 duration-150 my-auto text-slate-800 dark:text-slate-205">
           
            {/* Header profile details */}
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 flex items-center justify-between">
              <div className="flex items-center gap-4">
                {profileStudent.avatar ? (
                  <img src={profileStudent.avatar} className="w-12 h-12 rounded-2xl object-cover border-2 border-white dark:border-slate-800" />
                ) : (
                  <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-slate-800 flex items-center justify-center text-sky-650">
                    <User className="w-6 h-6" />
                  </div>
                )}
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">{profileStudent.firstName} {profileStudent.lastName}</h3>
                  <p className="text-[10px] text-slate-400 font-mono">Student ID: {profileStudent.id} &bull; Class {profileStudent.className}-{profileStudent.section}</p>
                </div>
              </div>
              <button onClick={() => setProfileStudent(null)} className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-500 font-bold">✕</button>
            </div>
 
            {/* Simple Inner modal close view */}
            <div className="p-12 text-center space-y-4">
              <p className="font-extrabold text-sm text-slate-855 dark:text-white">Viewing {profileStudent.firstName}'s full record profile inside Attendance Module.</p>
              <p className="text-slate-450 max-w-md mx-auto">To perform modifications, behaviour logging, or guardian communications, please open the dedicated Student Management module dashboard panel.</p>
              <button
                onClick={() => setProfileStudent(null)}
                className="px-6 py-2.5 bg-brand-600 hover:bg-brand-500 text-white rounded-xl font-black shadow-xs"
              >
                Close Profile
              </button>
            </div>
          </div>
        </div>
      )}
 
      {/* ----------------- MODAL: Add/Edit Remark ----------------- */}
      {remarkModalStudent && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl animate-in zoom-in-95">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-black text-lg text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="w-5 h-5 text-amber-500" />
                {tempRemark ? 'Edit Remark' : 'Add Remark'}
              </h3>
              <button onClick={() => setRemarkModalStudent(null)} className="p-1 text-slate-400 hover:text-slate-600 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
           
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 font-medium">
              Adding attendance remark for <strong className="text-slate-800 dark:text-slate-200">{remarkModalStudent.firstName} {remarkModalStudent.lastName}</strong>
            </p>
 
            <textarea
              value={tempRemark}
              onChange={e => setTempRemark(e.target.value)}
              placeholder="E.g., Doctor's appointment, delayed school bus, sick leave..."
              className="w-full h-32 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus:border-brand-500 text-sm font-medium resize-none"
              autoFocus
            />
 
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setRemarkModalStudent(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold transition-colors text-sm"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  handleRemarkChange(remarkModalStudent.id, tempRemark);
                  setRemarkModalStudent(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-black shadow-lg shadow-brand-500/20 transition-colors text-sm"
              >
                Save Remark
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
 
 