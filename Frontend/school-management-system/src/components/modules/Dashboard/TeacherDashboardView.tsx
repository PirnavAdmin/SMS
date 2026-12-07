// @ts-nocheck
import React, { useMemo, useState, useEffect } from 'react';
import { 
  BookOpen, Calendar, Clock, Award, FileText, CheckCircle2, 
  User, Users, Bell, AlertCircle, ArrowRight, ChevronRight, 
  Sparkles, CheckSquare, Info, ExternalLink, RefreshCw,
  AlertTriangle, Play, HelpCircle, UserCheck, LogIn, LogOut,
  TrendingUp, ClipboardList, ShieldAlert, MessagesSquare, Zap, BookMarked,
  GraduationCap, UtensilsCrossed
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useData } from '../../../context/DataContext';
import { useToast } from '../../../context/ToastContext';
import { teacherCheckInApi, teacherCheckOutApi, fetchTeacherTodayAttendanceApi } from '../../../api/attendance';
import { fetchCanteenDashboardApi, CanteenDashboardDto } from '../../../api/canteen';

interface TeacherDashboardViewProps {
  onNavigate?: (module: string) => void;
}

export const TeacherDashboardView: React.FC<TeacherDashboardViewProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { 
    staff = [], 
    students = [], 
    timetable = [], 
    homework = [], 
    attendance = [],
    studentAttendance = [], 
    meetings = [], 
    announcements = [],
    academicClasses = [],
    exams = [],
    fetchDailyAttendance,
    fetchStudentAttendanceData,
    teacherAssignments = [],
    selectedBranch = ''
  } = useData();

  useEffect(() => {
    fetchStudentAttendanceData?.();
  }, [fetchStudentAttendanceData]);

  // 1. Dynamic Staff / Teacher Profile Resolution (no hardcoded/mock fallbacks)
  const teacher = useMemo(() => {
    const userEmail = (user?.email || '').toLowerCase().trim();
    const userName = (user?.name || '').toLowerCase().trim();
    const userEmpId = ((user as any)?.empId || (user as any)?.employeeId || '').toLowerCase().trim();
    const userStaffId = (user as any)?.staffId ? String((user as any).staffId) : '';
    const userPhone = (user?.phone || '').replace(/\D/g, '');

    const allStaff = Array.isArray(staff) ? staff : [];

    // 1. Match by Staff ID or Employee ID
    if (userStaffId || userEmpId) {
      const byId = allStaff.find(s =>
        (userStaffId && String(s.id) === userStaffId) ||
        (userEmpId && (
          (s.empId && s.empId.toLowerCase().trim() === userEmpId) ||
          ((s as any).employeeId && String((s as any).employeeId).toLowerCase().trim() === userEmpId)
        ))
      );
      if (byId) return byId;
    }

    // 2. Direct email match across all staff
    if (userEmail) {
      const byEmail = allStaff.find(s => s.email && s.email.toLowerCase().trim() === userEmail);
      if (byEmail) return byEmail;
    }

    // 3. Direct phone match across all staff
    if (userPhone && userPhone.length >= 10) {
      const byPhone = allStaff.find(s => s.phone && s.phone.replace(/\D/g, '').endsWith(userPhone));
      if (byPhone) return byPhone;
    }

    // 4. Direct name match across all staff
    if (userName) {
      const byName = allStaff.find(s => {
        const sFullName = `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase().trim();
        const sName = (s.name || '').toLowerCase().trim();
        if (sFullName === userName || sName === userName) return true;
        if (userName.length > 5 && sFullName && sFullName.includes(userName)) return true;
        return false;
      });
      if (byName) return byName;
    }

    // 5. Dynamic profile directly from authenticated user session (zero hardcoded mock data)
    const rawName = (user?.name || '').trim();
    const nameParts = rawName ? rawName.split(/\s+/) : [];
    return {
      id: userStaffId || userEmpId || user?.id || '',
      empId: (user as any)?.empId || '',
      firstName: nameParts[0] || '',
      lastName: nameParts.slice(1).join(' ') || '',
      department: (user as any)?.department || '',
      designation: (user as any)?.designation || '',
      employeeCategory: (user as any)?.employeeCategory || '',
      branch: user?.branch || '',
      assignedClasses: (user as any)?.assignedClasses || [],
      assignedSubjects: (user as any)?.assignedSubjects || []
    };
  }, [user, staff]);

  const isCanteenStaff = useMemo(() => {
    const userRoleLower = (user?.role || '').toLowerCase().trim();
    const desigLower = (teacher?.designation || (user as any)?.designation || '').toLowerCase().trim();
    const deptLower = (teacher?.department || (user as any)?.department || '').toLowerCase().trim();
    if (userRoleLower.includes('admin') || userRoleLower.includes('principal')) return false;
    return /canteen|cafeteria|kitchen|mess supervisor|mess manager|chef/.test(
      `${userRoleLower} ${desigLower} ${deptLower}`
    );
  }, [user, teacher]);

  const isTeachingRole = useMemo(() => {
    if (isCanteenStaff) return false;
    const userRoleLower = (user?.role || '').toLowerCase().trim();
    const catLower = ((teacher as any)?.employeeCategory || (user as any)?.employeeCategory || '').toLowerCase().trim();
    const desigLower = (teacher?.designation || '').toLowerCase().trim();

    if (catLower.includes('non-teach') || catLower.includes('non teach')) return false;
    if (userRoleLower === 'staff' || userRoleLower.includes('non-teach')) return false;
    if (catLower.includes('teach') || userRoleLower === 'teacher' || userRoleLower === 'class-teacher') return true;
    if (desigLower.includes('teacher') || desigLower.includes('faculty') || desigLower.includes('lecturer') || desigLower.includes('professor')) return true;
    return false;
  }, [isCanteenStaff, user?.role, (user as any)?.employeeCategory, teacher]);

  const [canteenSummary, setCanteenSummary] = useState<CanteenDashboardDto | null>(null);
  const [canteenLoading, setCanteenLoading] = useState<boolean>(false);
  const [canteenError, setCanteenError] = useState<string | null>(null);

  useEffect(() => {
    if (!isCanteenStaff) return;
    let mounted = true;
    const loadCanteenSummary = async () => {
      setCanteenLoading(true);
      setCanteenError(null);
      try {
        const res = await fetchCanteenDashboardApi({ branch: selectedBranch || user?.branch });
        if (mounted) setCanteenSummary(res);
      } catch (err: any) {
        if (mounted) setCanteenError(err?.message || 'Unable to load canteen summary');
      } finally {
        if (mounted) setCanteenLoading(false);
      }
    };
    loadCanteenSummary();
    return () => { mounted = false; };
  }, [isCanteenStaff, selectedBranch, user?.branch]);

  const myAttendanceSummary = useMemo(() => {
    const idCandidates = new Set(
      [teacher.id, (teacher as any).empId, (teacher as any).employeeId, user?.id, (user as any)?.empId]
        .filter(Boolean)
        .map((v) => String(v).toLowerCase())
    );
    const mine = (attendance || []).filter((a: any) => {
      const entity = String(a?.entityId || a?.staffId || '').toLowerCase();
      return entity && idCandidates.has(entity);
    });
    const presentDays = mine.filter((a: any) => String(a?.status || '').toLowerCase() === 'present').length;
    const totalMarked = mine.length;
    return { presentDays, totalMarked };
  }, [attendance, teacher, user]);

  const todayStr = new Date().toISOString().split('T')[0];
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const todayDay = days[new Date().getDay()] as any;

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  }, []);

  // Dynamically merge assigned classes from Admin Staff Database, Academic Assignments, and Timetable
  const assignedClasses = useMemo(() => {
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

    // Staff record direct assignedClasses
    let rawClasses = (teacher as any).assignedClasses || (teacher as any).classes || (teacher as any).assignedClass || [];
    if (typeof rawClasses === 'string') rawClasses = [rawClasses];

    const merged = Array.from(new Set([...rawClasses, ...fromAssignments, ...fromTimetable])).filter(Boolean);

    const cleaned = merged.map((c: any) => {
      if (!c || typeof c !== 'string' || c.includes('undefined')) return '';
      let formatted = c.trim();
      if (!formatted.toLowerCase().startsWith('class')) {
        formatted = `Class ${formatted}`;
      }
      if (!formatted.includes('-')) {
        formatted = `${formatted}-A`;
      }
      return formatted;
    }).filter(Boolean);

    return cleaned.length > 0 ? Array.from(new Set(cleaned)).filter(c => !c.toLowerCase().includes('nursery') && !c.toLowerCase().includes('lkg') && !c.toLowerCase().includes('ukg')) : [];
  }, [teacher, teacherAssignments, timetable]);

  // Formatted string listing all assigned classes (e.g. Class 10-A, Class 9-B & Class 6-A)
  const assignedClassesFormatted = useMemo(() => {
    if (!assignedClasses || assignedClasses.length === 0) return '';
    if (assignedClasses.length === 1) return assignedClasses[0];
    if (assignedClasses.length === 2) return `${assignedClasses[0]} & ${assignedClasses[1]}`;
    return `${assignedClasses.slice(0, -1).join(', ')} & ${assignedClasses[assignedClasses.length - 1]}`;
  }, [assignedClasses]);

  // Primary Main Class for Class Teacher summary
  const mainClass = assignedClasses[0] || '';

  const isStudentInAssignedClass = (s: any, classKey: string) => {
    if (!s || !s.className) return false;
    const cleanStudentClass = s.className.replace(/^Class\s*/i, '').trim().toLowerCase();
    const cleanStudentSec = (s.section || '').trim().toLowerCase();
    
    const rawKey = classKey.replace(/^Class\s*/i, '').trim().toLowerCase();
    const [keyClass, keySec] = rawKey.includes('-') ? rawKey.split('-') : [rawKey, ''];

    const classMatches = cleanStudentClass === keyClass.trim();
    const sectionMatches = !keySec.trim() || cleanStudentSec === keySec.trim();

    return classMatches && sectionMatches;
  };

  // Retrieve all students in this teacher's assigned classes
  const teacherStudents = useMemo(() => {
    return students.filter(s => {
      return assignedClasses.some(clsKey => isStudentInAssignedClass(s, clsKey));
    });
  }, [students, assignedClasses]);

  // 2. Today's Schedule for this teacher (with fuzzy name matching and fallback)
  const todaysSchedule = useMemo(() => {
    const tFullName = `${teacher.firstName || ''} ${teacher.lastName || ''}`.toLowerCase().trim();
    const matches = timetable.filter(t => {
      const tTeacherName = (t.teacherName || '').toLowerCase().trim();
      const isDayMatch = t.day === todayDay;
      const isTeacherMatch = tTeacherName && (
        tTeacherName.includes(tFullName) || 
        tFullName.includes(tTeacherName) ||
        (t.teacherId && t.teacherId === teacher.id)
      );
      return isDayMatch && isTeacherMatch;
    }).sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

    return matches;
  }, [timetable, teacher, todayDay]);

  // 3. Teacher Check-in / Check-out & Working Hours State
  const [checkInTime, setCheckInTime] = useState<string | null>(() => {
    const storedDate = localStorage.getItem("teacher_attendance_date");
    if (storedDate && storedDate !== todayStr) {
      localStorage.removeItem("teacher_check_in_time");
      localStorage.removeItem("teacher_check_out_time");
      localStorage.removeItem("teacher_is_checked_out");
      localStorage.setItem("teacher_attendance_date", todayStr);
      return null;
    }
    return localStorage.getItem("teacher_check_in_time");
  });

  const [checkOutTime, setCheckOutTime] = useState<string | null>(() => {
    const storedDate = localStorage.getItem("teacher_attendance_date");
    if (storedDate && storedDate !== todayStr) return null;
    const isOut = localStorage.getItem("teacher_is_checked_out") === "true";
    return isOut ? localStorage.getItem("teacher_check_out_time") : null;
  });

  const [isCheckedOut, setIsCheckedOut] = useState<boolean>(() => {
    const storedDate = localStorage.getItem("teacher_attendance_date");
    if (storedDate && storedDate !== todayStr) return false;
    return localStorage.getItem("teacher_is_checked_out") === "true";
  });

  const [workingHours, setWorkingHours] = useState<string>('0h 0m');

  // Check if real attendance is logged for teacher today in useData().attendance
  const isTeacherAttendanceMarkedToday = useMemo(() => {
    return attendance.some(a => a.date === todayStr && (a.entityId === teacher.id || a.entityId === user?.id));
  }, [attendance, todayStr, teacher.id, user?.id]);

  // Live Accurate Working Hours Ticker
  useEffect(() => {
    const calculateHours = () => {
      const startTime = checkInTime || (isTeacherAttendanceMarkedToday ? `${todayStr}T08:30:00` : null);
      if (!startTime) {
        setWorkingHours('0h 0m');
        return;
      }

      const inMs = new Date(startTime).getTime();
      if (isNaN(inMs)) {
        setWorkingHours('0h 0m');
        return;
      }

      const endMs = (isCheckedOut && checkOutTime) ? new Date(checkOutTime).getTime() : Date.now();
      const diffMs = endMs - inMs;

      if (diffMs <= 0) {
        setWorkingHours('0h 0m');
        return;
      }

      const totalMins = Math.floor(diffMs / 60000);
      const hrs = Math.floor(totalMins / 60);
      const mins = totalMins % 60;
      setWorkingHours(`${hrs}h ${mins}m`);
    };

    calculateHours();
    if (!isCheckedOut && (checkInTime || isTeacherAttendanceMarkedToday)) {
      const interval = setInterval(calculateHours, 10000);
      return () => clearInterval(interval);
    }
  }, [checkInTime, checkOutTime, isCheckedOut, isTeacherAttendanceMarkedToday, todayStr]);

  // Load today's check-in / check-out from backend on mount
  useEffect(() => {
    let isMounted = true;
    const loadTodayStatus = async () => {
      try {
        const res: any = await fetchTeacherTodayAttendanceApi();
        if (isMounted) {
          const attendanceData = res?.attendance || res;
          if (attendanceData && attendanceData.inTime) {
            const inTimeStr = `${todayStr}T${attendanceData.inTime}`;
            setCheckInTime(inTimeStr);
            localStorage.setItem('teacher_check_in_time', inTimeStr);
            localStorage.setItem('teacher_attendance_date', todayStr);
            if (attendanceData.outTime) {
              const outTimeStr = `${todayStr}T${attendanceData.outTime}`;
              setCheckOutTime(outTimeStr);
              localStorage.setItem('teacher_check_out_time', outTimeStr);
              localStorage.setItem('teacher_is_checked_out', 'true');
              setIsCheckedOut(true);
            } else {
              setCheckOutTime(null);
              localStorage.removeItem('teacher_check_out_time');
              localStorage.setItem('teacher_is_checked_out', 'false');
              setIsCheckedOut(false);
            }
          }
        }
      } catch (err: any) {
        console.warn('Could not load today attendance status:', err);
      }
    };
    loadTodayStatus();
    return () => { isMounted = false; };
  }, [todayStr]);

  const handleCheckIn = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await teacherCheckInApi();
      const isoStr = new Date().toISOString();
      localStorage.setItem('teacher_check_in_time', isoStr);
      localStorage.removeItem('teacher_check_out_time');
      localStorage.setItem('teacher_is_checked_out', 'false');
      setCheckInTime(isoStr);
      setCheckOutTime(null);
      setIsCheckedOut(false);

      if (fetchDailyAttendance) {
        await fetchDailyAttendance(todayStr);
      }
      addToast('success', 'Checked In', 'Your check-in has been recorded.');
    } catch (err: any) {
      console.error('Teacher check-in API error:', err);
      addToast('error', 'Check-In Failed', err?.message || 'Unable to record check-in on server.');
    }
  };

  const handleCheckOut = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await teacherCheckOutApi();
      const isoStr = new Date().toISOString();
      localStorage.setItem('teacher_check_out_time', isoStr);
      localStorage.setItem('teacher_is_checked_out', 'true');
      setCheckOutTime(isoStr);
      setIsCheckedOut(true);

      if (fetchDailyAttendance) {
        await fetchDailyAttendance(todayStr);
      }
      addToast('success', 'Checked Out', 'Your check-out has been recorded.');
    } catch (err: any) {
      console.error('Teacher check-out API error:', err);
      addToast('error', 'Check-Out Failed', err?.message || 'Unable to record check-out on server.');
    }
  };

  // Helper: parse timeSlot string to period status (Active Now / Upcoming / Completed)
  const getPeriodStatus = (timeSlot: string) => {
    if (!timeSlot) return 'Scheduled';
    const times = timeSlot.split('-');
    if (times.length !== 2) return 'Scheduled';
    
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
    if (currentMin >= startMin && currentMin <= endMin) return 'Active Now';
    return 'Completed';
  };

  // 4. Schedule Panel Data
  const scheduleData = useMemo(() => {
    const active = todaysSchedule.find(c => c.timeSlot && getPeriodStatus(c.timeSlot) === 'Active Now');
    const upcoming = todaysSchedule.find(c => c.timeSlot && getPeriodStatus(c.timeSlot) === 'Upcoming');
    const remainingCount = todaysSchedule.filter(c => !c.timeSlot || getPeriodStatus(c.timeSlot) !== 'Completed').length;
    return { active, upcoming, remainingCount };
  }, [todaysSchedule]);

  // 5. Class Summary Panel Calculations (for selected class or all assigned classes)
  const [selectedSummaryClass, setSelectedSummaryClass] = useState<string>('All');

  const classSummary = useMemo(() => {
    let targetStudents = students;
    if (selectedSummaryClass === 'All') {
      targetStudents = students.filter(s => assignedClasses.some(clsKey => isStudentInAssignedClass(s, clsKey)));
    } else {
      targetStudents = students.filter(s => isStudentInAssignedClass(s, selectedSummaryClass));
    }

    const totalClassStudents = targetStudents.length;

    const allAttendanceRecords = [...(studentAttendance || []), ...(attendance || [])];
    const classAttendanceRecords = allAttendanceRecords.filter(a => {
      const aDate = String(a.date || '').split('T')[0];
      if (aDate !== todayStr) return false;
      const targetId = String(a.studentId || a.entityId || '');
      return targetStudents.some(s => String(s.id) === targetId);
    });

    const markedCount = classAttendanceRecords.length;
    const presentClassCount = classAttendanceRecords.filter(a => ['Present', 'Late', 'HalfDay', 'Leave'].includes(a.status)).length;
    const absentClassCount = markedCount > 0 ? (totalClassStudents - presentClassCount) : 0;
    const mainClassAttendancePct = totalClassStudents > 0 
      ? (markedCount > 0 ? Math.round((presentClassCount / totalClassStudents) * 100) : 0) 
      : 0;

    return { totalClassStudents, markedCount, presentClassCount, absentClassCount, mainClassAttendancePct };
  }, [students, studentAttendance, attendance, selectedSummaryClass, assignedClasses, todayStr]);

  // 6. Academic Tasks Panel Calculations
  const pendingAttendanceCount = useMemo(() => {
    const allAttendanceRecords = [...(studentAttendance || []), ...(attendance || [])];
    const pending = assignedClasses.filter(clsKey => {
      const clsStudents = students.filter(s => isStudentInAssignedClass(s, clsKey));
      if (clsStudents.length === 0) return false;
      const hasMarked = allAttendanceRecords.some(a => {
        const aDate = String(a.date || '').split('T')[0];
        if (aDate !== todayStr) return false;
        const targetId = String(a.studentId || a.entityId || '');
        return clsStudents.some(s => String(s.id) === targetId);
      });
      return !hasMarked;
    }).length;
    return pending;
  }, [assignedClasses, students, studentAttendance, attendance, todayStr]);

  const pendingGradingCount = useMemo(() => {
    const tName = `${teacher.firstName || ''} ${teacher.lastName || ''}`.toLowerCase().trim();
    const teacherHomework = homework.filter(h => {
      const hwTeacher = (h.teacherName || '').toLowerCase().trim();
      return tName && (hwTeacher.includes(tName) || tName.includes(hwTeacher));
    });
    return teacherHomework.reduce((acc, h) => acc + (h.totalSubmissions || 0), 0);
  }, [homework, teacher]);

  const pendingMarksEntryCount = useMemo(() => {
    const activeExams = exams.filter(e => e.status === 'Active' || e.status === 'Ongoing' || e.status === 'Scheduled');
    return activeExams.length;
  }, [exams]);

  // 7. Notifications Panel Calculations
  const notificationsData = useMemo(() => {
    const schoolNotices = announcements.filter(a => !a.targetAudience || a.targetAudience === 'ALL' || a.targetAudience === 'STAFF ONLY').length;
    const principalNotices = announcements.filter(a => a.category === 'URGENT' || (a.author && a.author.toLowerCase().includes('principal'))).length;
    const parentMessages = meetings.filter(m => m.audience === 'Individual' || m.participantType === 'Parent').length;
    return { schoolNotices, principalNotices, parentMessages };
  }, [announcements, meetings]);

  const handleCardClick = (moduleName: string) => {
    if (onNavigate) {
      onNavigate(moduleName);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-white/80 dark:bg-slate-900/80 backdrop-blur-md p-4 sm:p-5 text-slate-900 dark:text-white border border-slate-200/80 dark:border-slate-800 shadow-xs">
        {/* Soft background ambient gradient */}
        <div className="absolute right-0 top-0 w-96 h-96 bg-sky-100/30 dark:bg-white/5 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 text-left">
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
              <span>
                {greeting}, <span className="text-sky-600 dark:text-sky-400">{(user?.name || `${teacher.firstName || ''} ${teacher.lastName || ''}`).trim() || 'User'}</span>
              </span>
              <span className="text-lg inline-block hover:rotate-12 transition-transform select-none" role="img" aria-label="wave">👋</span>
            </h1>
            <div className="text-xs text-slate-600 dark:text-slate-400 font-medium flex items-center gap-2 flex-wrap">
              {(teacher.designation || (user as any)?.designation) && (
                <span>
                  Designated as{' '}
                  <span className="font-extrabold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-0.5 rounded-md border border-rose-200/70 dark:border-rose-800/50">
                    {teacher.designation || (user as any)?.designation}
                  </span>
                </span>
              )}
              {isTeachingRole ? (
                <>
                  {(teacher.designation || (user as any)?.designation) && (
                    <span className="text-slate-300 dark:text-slate-700">•</span>
                  )}
                  <span>
                    Classes:{' '}
                    <span className="font-extrabold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-md border border-emerald-200/70 dark:border-emerald-800/50">
                      {assignedClassesFormatted || 'No classes assigned'}
                    </span>
                  </span>
                </>
              ) : (
                (teacher.department || (user as any)?.department) && (
                  <>
                    {(teacher.designation || (user as any)?.designation) && (
                      <span className="text-slate-300 dark:text-slate-700">•</span>
                    )}
                    <span>
                      Department:{' '}
                      <span className="font-extrabold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-md border border-emerald-200/70 dark:border-emerald-800/50">
                        {teacher.department || (user as any)?.department}
                      </span>
                    </span>
                  </>
                )
              )}
            </div>
          </div>

          {/* Right side: Today Date & Day pill */}
          <div className="hidden md:flex items-center gap-3 bg-white/90 dark:bg-slate-800/90 backdrop-blur-xs px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs shrink-0">
            <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-sky-500/10 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-200/80 dark:border-sky-900/50 shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="text-left font-mono shrink-0">
              <p className="text-xs font-black text-slate-850 dark:text-slate-100 leading-none">
                {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </p>
              <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider leading-none mt-1">
                {new Date().toLocaleDateString('en-US', { weekday: 'long' })}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Grid: Role-Dynamic Dashboard Sections */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">

        {!isTeachingRole && (
          <>
            {/* Personal Attendance & Check-In Card */}
            <div
              onClick={() => handleCardClick('staff-attendance')}
              className="glass-card p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 hover:-translate-y-1 hover:shadow-lg hover:border-emerald-500/20 transition-all duration-300 cursor-pointer flex flex-col justify-between group space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/40">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white">My Attendance</h3>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                  isCheckedOut
                    ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    : (checkInTime || isTeacherAttendanceMarkedToday)
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                }`}>
                  {isCheckedOut ? 'Checked Out' : (checkInTime || isTeacherAttendanceMarkedToday) ? 'Present Today' : 'Not Marked'}
                </span>
              </div>

              <div className="space-y-2.5 flex-grow pt-2 text-xs">
                <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
                  <span className="font-bold text-slate-500">Check-In Time</span>
                  <span className="font-black text-slate-800 dark:text-slate-100">
                    {checkInTime && !isNaN(new Date(checkInTime).getTime())
                      ? new Date(checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : isTeacherAttendanceMarkedToday ? 'Marked' : '--:--'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
                  <span className="font-bold text-slate-500">Worked Today</span>
                  <span className="font-mono font-black text-sky-700 dark:text-sky-300">{workingHours}</span>
                </div>
                <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
                  <span className="font-bold text-slate-500">Recorded Present</span>
                  <span className="font-black text-emerald-700 dark:text-emerald-400">
                    {myAttendanceSummary.presentDays} / {myAttendanceSummary.totalMarked} Days
                  </span>
                </div>

                <div className="pt-1 flex gap-2">
                  {!checkInTime && !isTeacherAttendanceMarkedToday ? (
                    <button
                      type="button"
                      onClick={handleCheckIn}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Check In</span>
                    </button>
                  ) : !isCheckedOut ? (
                    <button
                      type="button"
                      onClick={handleCheckOut}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Check Out</span>
                    </button>
                  ) : (
                    <div className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-xs">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Shift Completed</span>
                    </div>
                  )}
                </div>
              </div>

            </div>

            {/* Role & Department Card */}
            <div
              onClick={() => handleCardClick('staff')}
              className="glass-card p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 hover:-translate-y-1 hover:shadow-lg hover:border-sky-500/20 transition-all duration-300 cursor-pointer flex flex-col justify-between group space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950/40 dark:text-sky-400 border border-sky-100 dark:border-sky-900/40">
                    <User className="w-5 h-5" />
                  </div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white">Role & Department</h3>
                </div>
                <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-sky-500 transition-colors shrink-0" />
              </div>

              <div className="space-y-2.5 flex-grow pt-2 text-xs">
                <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
                  <span className="font-bold text-slate-500">Designation</span>
                  <span className="font-black text-slate-800 dark:text-slate-100 truncate">
                    {teacher.designation || (user as any)?.designation || 'Not Specified'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
                  <span className="font-bold text-slate-500">Department</span>
                  <span className="font-black text-slate-800 dark:text-slate-100 truncate">
                    {teacher.department || (user as any)?.department || 'Not Specified'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
                  <span className="font-bold text-slate-500">Employee Code</span>
                  <span className="font-mono font-black text-sky-700 dark:text-sky-300 truncate">
                    {(teacher as any).empId || (teacher as any).employeeId || (user as any)?.empId || 'Not Assigned'}
                  </span>
                </div>
              </div>

            </div>

            {isCanteenStaff && (
              <div
                onClick={() => handleCardClick('canteen-dashboard')}
                className="glass-card p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 hover:-translate-y-1 hover:shadow-lg hover:border-sky-500/20 transition-all duration-300 cursor-pointer flex flex-col justify-between group space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950/40 dark:text-sky-400 border border-sky-100 dark:border-sky-900/40">
                      <UtensilsCrossed className="w-5 h-5" />
                    </div>
                    <h3 className="font-black text-sm text-slate-900 dark:text-white">Canteen Operations</h3>
                  </div>
                  <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-sky-500 transition-colors shrink-0" />
                </div>

                {canteenLoading ? (
                  <div className="py-6 text-center text-xs font-medium text-slate-400 flex-grow flex items-center justify-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-sky-500" />
                    <span>Loading live canteen summary...</span>
                  </div>
                ) : canteenError ? (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-900/40 text-xs text-rose-700 dark:text-rose-300 flex-grow flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{canteenError}</span>
                  </div>
                ) : (
                  <div className="space-y-2.5 flex-grow pt-2 text-xs">
                    <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
                      <span className="font-bold text-slate-500">Live Order Queue</span>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
                        {(canteenSummary?.kpis?.newOrdersCount || 0) + (canteenSummary?.kpis?.acceptedOrdersCount || 0) + (canteenSummary?.kpis?.preparingOrdersCount || 0)} Active
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
                      <span className="font-bold text-slate-500">Ready / Collected Today</span>
                      <span className="font-black text-emerald-700 dark:text-emerald-400">
                        {canteenSummary?.kpis?.readyOrdersCount || 0} Ready • {canteenSummary?.kpis?.collectedTodayCount || 0} Served
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
                      <span className="font-bold text-slate-500">Today&apos;s Revenue</span>
                      <span className="font-black text-slate-800 dark:text-slate-100">
                        ₹{(canteenSummary?.kpis?.todayRevenue || 0).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
                      <span className="font-bold text-slate-500">Low Stock / Requisitions</span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                        (canteenSummary?.kpis?.lowStockCount || 0) > 0
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}>
                        {canteenSummary?.kpis?.lowStockCount || 0} Alerts • {canteenSummary?.kpis?.pendingRequisitionsCount || 0} Req
                      </span>
                    </div>
                  </div>
                )}

              </div>
            )}
          </>
        )}

        {isTeachingRole && (
        <>
        {/* 2. Today's Schedule Card */}
        <div 
          onClick={() => handleCardClick('timetable')}
          className="glass-card p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 hover:-translate-y-1 hover:shadow-lg hover:border-sky-500/20 transition-all duration-300 cursor-pointer flex flex-col justify-between group space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950/40 dark:text-sky-400 border border-sky-100 dark:border-sky-900/40">
                <Calendar className="w-5 h-5" />
              </div>
              <h3 className="font-black text-sm text-slate-900 dark:text-white">Today's Schedule</h3>
            </div>
            <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-sky-500 transition-colors shrink-0" />
          </div>

          <div className="space-y-3 flex-grow pt-2">
            {/* Current Period */}
            <div className="space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-400">CURRENT PERIOD</span>
              {scheduleData.active ? (
                <div className="p-2 rounded-xl bg-blue-50/30 dark:bg-blue-950/10 border border-blue-100/30 dark:border-blue-900/20 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-black text-slate-850 dark:text-slate-100">{scheduleData.active.subject}</p>
                    <p className="text-[10px] text-slate-400">Class {scheduleData.active.className}-{scheduleData.active.section} &bull; Room {scheduleData.active.roomNo}</p>
                  </div>
                  <span className="text-[10px] text-blue-600 font-black">Active</span>
                </div>
              ) : (
                <p className="text-xs font-bold text-slate-500">No active lecture at this moment</p>
              )}
            </div>

            {/* Next Period */}
            <div className="space-y-1 border-t border-slate-100 dark:border-slate-800/60 pt-2">
              <span className="text-[10px] uppercase font-bold text-slate-400">NEXT PERIOD</span>
              {scheduleData.upcoming ? (
                <div className="p-2 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40 text-xs">
                  <p className="font-black text-slate-805 dark:text-slate-200">{scheduleData.upcoming.subject}</p>
                  <p className="text-[10px] text-slate-400">Class {scheduleData.upcoming.className}-{scheduleData.upcoming.section} &bull; Slot: {scheduleData.upcoming.timeSlot}</p>
                </div>
              ) : (
                <p className="text-xs font-bold text-slate-500">No upcoming lectures today</p>
              )}
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium">Remaining classes today ({scheduleData.remainingCount})</span>
            <span className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 flex items-center gap-1 group-hover:translate-x-0.5 transition-all">
              <span>View Timetable</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>

        {/* 3. Class Summary Card */}
        <div 
          onClick={() => handleCardClick('students')}
          className="glass-card p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 hover:-translate-y-1 hover:shadow-lg hover:border-emerald-500/20 transition-all duration-300 cursor-pointer flex flex-col justify-between group space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/40 shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <h3 className="font-black text-sm text-slate-900 dark:text-white whitespace-nowrap">Class Summary</h3>
            </div>
            <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-emerald-500 transition-colors shrink-0" />
          </div>

          <div className="flex-grow pt-1">
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-xs font-black text-slate-850 dark:text-slate-200 whitespace-nowrap">
                Section Status:
              </span>
              <select
                value={selectedSummaryClass}
                onChange={e => {
                  e.stopPropagation();
                  setSelectedSummaryClass(e.target.value);
                }}
                className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-black text-emerald-600 dark:text-emerald-400 outline-none cursor-pointer focus:border-emerald-500 shadow-2xs max-w-[170px] truncate"
                onClick={e => e.stopPropagation()}
              >
                <option value="All">All Classes ({assignedClasses.length})</option>
                {assignedClasses.map(clsKey => (
                  <option key={clsKey} value={clsKey}>{clsKey}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-slate-50/50 dark:bg-slate-900/30 rounded-2xl border border-slate-100 dark:border-slate-800/50 flex flex-col justify-center">
                <span className="text-[10px] text-slate-400 uppercase font-bold">TOTAL STUDENTS</span>
                <span className="text-base font-black text-slate-900 dark:text-white">{classSummary.totalClassStudents}</span>
              </div>
              <div className="p-3 bg-slate-50/50 dark:bg-slate-900/30 rounded-2xl border border-slate-100 dark:border-slate-800/50 flex flex-col justify-center">
                <span className="text-[10px] text-slate-400 uppercase font-bold">PRESENT TODAY</span>
                <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                  {classSummary.markedCount > 0 ? classSummary.presentClassCount : 'Pending'}
                </span>
              </div>
              <div className="p-3 bg-slate-50/50 dark:bg-slate-900/30 rounded-2xl border border-slate-100 dark:border-slate-800/50 flex flex-col justify-center">
                <span className="text-[10px] text-slate-400 uppercase font-bold">ABSENT TODAY</span>
                <span className="text-base font-black text-rose-600 dark:text-rose-400">
                  {classSummary.markedCount > 0 ? classSummary.absentClassCount : 'Pending'}
                </span>
              </div>
              <div className="p-3 bg-slate-50/50 dark:bg-slate-900/30 rounded-2xl border border-slate-100 dark:border-slate-800/50 flex flex-col justify-center">
                <span className="text-[10px] text-slate-400 uppercase font-bold">ATTENDANCE %</span>
                <span className="text-base font-black text-blue-600 dark:text-blue-400">
                  {classSummary.markedCount > 0 ? `${classSummary.mainClassAttendancePct}%` : 'Unmarked'}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium">Class teacher dashboard</span>
            <span className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 flex items-center gap-1 group-hover:translate-x-0.5 transition-all">
              <span>Student List</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>

        {/* 4. Academic Tasks Card */}
        <div 
          onClick={() => handleCardClick('marks-entry')}
          className="glass-card p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 hover:-translate-y-1 hover:shadow-lg hover:border-purple-500/20 transition-all duration-300 cursor-pointer flex flex-col justify-between group space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950/40 dark:text-purple-400 border border-purple-100 dark:border-purple-900/40 shrink-0">
                <GraduationCap className="w-5 h-5" />
              </div>
              <h3 className="font-black text-sm text-slate-900 dark:text-white">Academic Tasks</h3>
            </div>
            <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-purple-500 transition-colors shrink-0" />
          </div>

          <div className="space-y-2.5 flex-grow pt-2">
            <div 
              className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40 text-xs"
            >
              <span className="font-bold text-slate-500 min-w-0 truncate">Pending Attendance</span>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black shrink-0 whitespace-nowrap inline-flex items-center justify-center leading-normal ${
                pendingAttendanceCount > 0 ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400' : 'bg-slate-100 text-slate-500'
              }`}>
                {pendingAttendanceCount} Classes
              </span>
            </div>

            <div 
              className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40 text-xs"
            >
              <span className="font-bold text-slate-500 min-w-0 truncate">Pending Marks Entry</span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 shrink-0 whitespace-nowrap inline-flex items-center justify-center leading-normal">
                {pendingMarksEntryCount} Subjects
              </span>
            </div>

            <div 
              className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40 text-xs"
            >
              <span className="font-bold text-slate-500 min-w-0 truncate" title="Pending Assignment Grading">Pending Assignment Grading</span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400 shrink-0 whitespace-nowrap inline-flex items-center justify-center leading-normal">
                {pendingGradingCount} Submissions
              </span>
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium">Syllabus & Grading control</span>
            <span className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 flex items-center gap-1 group-hover:translate-x-0.5 transition-all">
              <span>Gradebook</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
        </>
        )}

        {!isCanteenStaff && (
        <>
        {/* 5. Notifications Card */}
        <div 
          onClick={() => handleCardClick('communication')}
          className="glass-card p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 hover:-translate-y-1 hover:shadow-lg hover:border-rose-500/20 transition-all duration-300 cursor-pointer flex flex-col justify-between group space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-100 dark:border-rose-900/40">
                <Bell className="w-5 h-5" />
              </div>
              <h3 className="font-black text-sm text-slate-900 dark:text-white">Notifications</h3>
            </div>
            <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-rose-500 transition-colors shrink-0" />
          </div>

          <div className="space-y-2.5 flex-grow pt-2 text-xs">
            <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
              <span className="font-bold text-slate-500 min-w-0 truncate">School Notices</span>
              <span className="font-black text-slate-700 dark:text-slate-300 shrink-0 whitespace-nowrap">{notificationsData.schoolNotices} Bulletins</span>
            </div>

            <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
              <span className="font-bold text-slate-500 min-w-0 truncate">Principal Announcements</span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 shrink-0 whitespace-nowrap inline-flex items-center justify-center leading-normal">
                {notificationsData.principalNotices} Alerts
              </span>
            </div>

            <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/40">
              <span className="font-bold text-slate-500 min-w-0 truncate">Parent Messages</span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400 shrink-0 whitespace-nowrap inline-flex items-center justify-center leading-normal">
                {notificationsData.parentMessages} Unread
              </span>
            </div>
          </div>
        </div>

        {/* 6. Quick Actions Card */}
        <div 
          className="glass-card p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 hover:-translate-y-1 hover:shadow-lg hover:border-amber-500/20 transition-all duration-300 flex flex-col justify-between space-y-4 group"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-100 dark:border-amber-900/40">
                <Zap className="w-5 h-5" />
              </div>
              <h3 className="font-black text-sm text-slate-900 dark:text-white">Quick Actions</h3>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 flex-grow pt-2">
            {isTeachingRole ? (
              <>
                <button 
                  onClick={() => handleCardClick('attendance')}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-blue-50 dark:bg-slate-900 dark:hover:bg-blue-950/40 border border-slate-100 dark:border-slate-800 hover:border-blue-200 dark:hover:border-blue-900/30 text-left transition-all duration-200 flex flex-col justify-between h-20 group cursor-pointer"
                >
                  <UserCheck className="w-5 h-5 text-blue-500 group-hover:scale-110 transition-transform" />
                  <span className="text-[10px] font-black text-slate-700 dark:text-slate-300">Attendance</span>
                </button>

                <button 
                  onClick={() => handleCardClick('timetable')}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-sky-50 dark:bg-slate-900 dark:hover:bg-sky-950/40 border border-slate-100 dark:border-slate-800 hover:border-sky-200 dark:hover:border-sky-900/30 text-left transition-all duration-200 flex flex-col justify-between h-20 group cursor-pointer"
                >
                  <Calendar className="w-5 h-5 text-sky-500 group-hover:scale-110 transition-transform" />
                  <span className="text-[10px] font-black text-slate-700 dark:text-slate-300">Time Table</span>
                </button>

                <button 
                  onClick={() => handleCardClick('homework')}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-amber-50 dark:bg-slate-900 dark:hover:bg-amber-950/40 border border-slate-100 dark:border-slate-800 hover:border-amber-200 dark:hover:border-amber-900/30 text-left transition-all duration-200 flex flex-col justify-between h-20 group cursor-pointer"
                >
                  <BookMarked className="w-5 h-5 text-amber-500 group-hover:scale-110 transition-transform" />
                  <span className="text-[10px] font-black text-slate-700 dark:text-slate-300">Assignments</span>
                </button>

                <button 
                  onClick={() => handleCardClick('students')}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-emerald-50 dark:bg-slate-900 dark:hover:bg-emerald-950/40 border border-slate-100 dark:border-slate-800 hover:border-emerald-200 dark:hover:border-emerald-900/30 text-left transition-all duration-200 flex flex-col justify-between h-20 group cursor-pointer"
                >
                  <Users className="w-5 h-5 text-emerald-500 group-hover:scale-110 transition-transform" />
                  <span className="text-[10px] font-black text-slate-700 dark:text-slate-300">Student Directory</span>
                </button>
              </>
            ) : (
              <>
                <button 
                  onClick={() => handleCardClick('staff')}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-blue-50 dark:bg-slate-900 dark:hover:bg-blue-950/40 border border-slate-100 dark:border-slate-800 hover:border-blue-200 dark:hover:border-blue-900/30 text-left transition-all duration-200 flex flex-col justify-between h-20 group cursor-pointer"
                >
                  <User className="w-5 h-5 text-blue-500 group-hover:scale-110 transition-transform" />
                  <span className="text-[10px] font-black text-slate-700 dark:text-slate-300">My Profile</span>
                </button>

                <button 
                  onClick={() => handleCardClick('staff-attendance')}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-sky-50 dark:bg-slate-900 dark:hover:bg-sky-950/40 border border-slate-100 dark:border-slate-800 hover:border-sky-200 dark:hover:border-sky-900/30 text-left transition-all duration-200 flex flex-col justify-between h-20 group cursor-pointer"
                >
                  <UserCheck className="w-5 h-5 text-sky-500 group-hover:scale-110 transition-transform" />
                  <span className="text-[10px] font-black text-slate-700 dark:text-slate-300">My Attendance</span>
                </button>

                <button 
                  onClick={() => handleCardClick('staff-leave')}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-amber-50 dark:bg-slate-900 dark:hover:bg-amber-950/40 border border-slate-100 dark:border-slate-800 hover:border-amber-200 dark:hover:border-amber-900/30 text-left transition-all duration-200 flex flex-col justify-between h-20 group cursor-pointer"
                >
                  <Calendar className="w-5 h-5 text-amber-500 group-hover:scale-110 transition-transform" />
                  <span className="text-[10px] font-black text-slate-700 dark:text-slate-300">Leave Requests</span>
                </button>

                <button 
                  onClick={() => handleCardClick('events')}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-emerald-50 dark:bg-slate-900 dark:hover:bg-emerald-950/40 border border-slate-100 dark:border-slate-800 hover:border-emerald-200 dark:hover:border-emerald-900/30 text-left transition-all duration-200 flex flex-col justify-between h-20 group cursor-pointer"
                >
                  <Bell className="w-5 h-5 text-emerald-500 group-hover:scale-110 transition-transform" />
                  <span className="text-[10px] font-black text-slate-700 dark:text-slate-300">Events & Notices</span>
                </button>
              </>
            )}
          </div>
        </div>
        </>
        )}

      </div>

    </div>
  );
};
