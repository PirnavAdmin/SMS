// @ts-nocheck
import React, { useMemo, useState, useEffect } from 'react';
import {
  UserCheck, Users, Calendar, Cake, ArrowRight, Sparkles, 
  WalletCards, ClipboardList, CheckSquare, Bell, BookOpen, Building, Sun, Moon,
  UserPlus, Megaphone, TrendingUp, AlertCircle, RefreshCw
} from 'lucide-react';
import { useData } from '../../../context/DataContext';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../common/Badge';
import { fetchDashboardSummaryApi, DashboardSummaryResponse } from '../../../api/dashboard';
import { fetchPendingStaffRequestsCountApi } from '../../../api/staffLetters';

import { TeacherDashboardView } from './TeacherDashboardView';
import { ParentDashboardView } from './ParentDashboardView';
import { StudentDashboardView } from './StudentDashboardView';
import { LibrarianDashboardView } from './LibrarianDashboardView';
import { WardenDashboardView } from './WardenDashboardView';
import { DriverDashboardView } from './DriverDashboardView';
import { FinanceDashboardView } from '../Finance/FinanceDashboardView';
import { AccessDeniedView } from '../../common/AccessDeniedView';
import { hasModuleAccess } from '../../../utils/rbac';
import { TransportDashboardView } from '../Transport/TransportDashboardView';
import { DashboardShimmer } from '../../common/DashboardShimmer';
import { EmployeesByDepartmentChart } from './EmployeesByDepartmentChart';
import { SpeedometerAttendanceCard } from './SpeedometerAttendanceCard';
import { PendingApprovalsCard } from './PendingApprovalsCard';
import { AnimatedCounter } from '../../common/AnimatedCounter';
import { DashboardReveal } from '../../common/DashboardReveal';

interface DashboardViewProps {
  onNavigate: (module: string) => void;
}

const PremiumDonutChart: React.FC<{
  stats: {
    present: number;
    absent: number;
    late: number;
    halfDay: number;
    total: number;
    presentPct: number;
    latePct: number;
    halfDayPct: number;
    absentPct: number;
  };
  type: 'students' | 'staff';
}> = ({ stats, type }) => {
  const [hoveredSegment, setHoveredSegment] = useState<{
    label: string;
    value: number;
    pct: number;
  } | null>(null);

  const total = stats.total || 1;
  const radius = 30;
  const circumference = 2 * Math.PI * radius; // ~188.5

  const presentVal = stats.present;
  const absentVal = stats.absent;
  const lateVal = stats.late;
  const halfDayVal = stats.halfDay;

  const presentPct = total > 0 && presentVal > 0 ? Math.round((presentVal / total) * 100) : 0;
  const absentPct = total > 0 && absentVal > 0 ? Math.round((absentVal / total) * 100) : 0;
  const latePct = total > 0 && lateVal > 0 ? Math.round((lateVal / total) * 100) : 0;
  const halfDayPct = total > 0 && halfDayVal > 0 ? Math.round((halfDayVal / total) * 100) : 0;

  const rotPresent = -90;
  const rotAbsent = rotPresent + (presentVal / total) * 360;
  const rotLate = rotAbsent + (absentVal / total) * 360;
  const rotHalfDay = rotLate + (lateVal / total) * 360;

  return (
    <div className="flex items-center justify-between w-full h-full gap-2.5 text-left">
      {/* Circle SVG */}
      <div className="relative flex items-center justify-center shrink-0 w-[105px] h-[105px] group/chart cursor-pointer">
        <svg className="w-full h-full transform rotate-0" viewBox="0 0 80 80">
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="transparent"
            stroke="#f1f5f9"
            strokeWidth="10"
          />
          {presentVal > 0 && (
            <circle
              cx="40"
              cy="40"
              r={radius}
              fill="transparent"
              stroke="#10b981"
              strokeWidth="10"
              strokeDasharray={`${(presentVal / total) * circumference} ${circumference}`}
              strokeDashoffset="0"
              transform={`rotate(${rotPresent} 40 40)`}
              className="transition-all duration-300 hover:stroke-[12px] cursor-pointer"
              onMouseEnter={() => setHoveredSegment({ label: 'Present', value: presentVal, pct: presentPct })}
              onMouseLeave={() => setHoveredSegment(null)}
            />
          )}
          {absentVal > 0 && (
            <circle
              cx="40"
              cy="40"
              r={radius}
              fill="transparent"
              stroke="#ef4444"
              strokeWidth="10"
              strokeDasharray={`${(absentVal / total) * circumference} ${circumference}`}
              strokeDashoffset="0"
              transform={`rotate(${rotAbsent} 40 40)`}
              className="transition-all duration-300 hover:stroke-[12px] cursor-pointer"
              onMouseEnter={() => setHoveredSegment({ label: 'Absent', value: absentVal, pct: absentPct })}
              onMouseLeave={() => setHoveredSegment(null)}
            />
          )}
          {lateVal > 0 && (
            <circle
              cx="40"
              cy="40"
              r={radius}
              fill="transparent"
              stroke="#f97316"
              strokeWidth="10"
              strokeDasharray={`${(lateVal / total) * circumference} ${circumference}`}
              strokeDashoffset="0"
              transform={`rotate(${rotLate} 40 40)`}
              className="transition-all duration-300 hover:stroke-[12px] cursor-pointer"
              onMouseEnter={() => setHoveredSegment({ label: 'Late', value: lateVal, pct: latePct })}
              onMouseLeave={() => setHoveredSegment(null)}
            />
          )}
          {halfDayVal > 0 && (
            <circle
              cx="40"
              cy="40"
              r={radius}
              fill="transparent"
              stroke="#f59e0b"
              strokeWidth="10"
              strokeDasharray={`${(halfDayVal / total) * circumference} ${circumference}`}
              strokeDashoffset="0"
              transform={`rotate(${rotHalfDay} 40 40)`}
              className="transition-all duration-300 hover:stroke-[12px] cursor-pointer"
              onMouseEnter={() => setHoveredSegment({ label: 'Half Day', value: halfDayVal, pct: halfDayPct })}
              onMouseLeave={() => setHoveredSegment(null)}
            />
          )}
        </svg>
        <div className="absolute flex flex-col items-center justify-center pointer-events-none group-hover/chart:opacity-0 transition-opacity duration-200">
          <span className="text-xs font-black text-slate-900 dark:text-white leading-none">
            {hoveredSegment ? `${hoveredSegment.pct}%` : `${presentPct}%`}
          </span>
          <span className="text-[6.5px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mt-0.5">
            {hoveredSegment ? hoveredSegment.label : 'Present'}
          </span>
        </div>

        {/* Tooltip Overlay displayed inside the circle on hover */}
        <div className="absolute inset-0 bg-slate-950/95 dark:bg-slate-900/95 text-white rounded-full opacity-0 group-hover/chart:opacity-100 transition-opacity duration-200 flex flex-col items-center justify-center p-2 text-center shadow-lg border border-slate-700/50 pointer-events-none">
          <p className="text-[7.5px] font-extrabold uppercase tracking-wider text-slate-400 mb-1 border-b border-slate-700 w-16 pb-0.5">Details</p>
          <div className="text-[7.5px] font-bold space-y-0.5 text-left">
            <div className="flex items-center gap-1">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>Pres: {presentVal} ({presentPct}%)</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              <span>Abs: {absentVal} ({absentPct}%)</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-1.5 h-1.5 rounded-full bg-orange-500" />
              <span>Late: {lateVal} ({latePct}%)</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              <span>Half: {halfDayVal} ({halfDayPct}%)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Legend list */}
      <div className="flex-1 flex flex-col justify-center space-y-1 pl-1.5 text-[10px]">
        <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <span className="font-bold text-slate-700 dark:text-slate-300">Present</span>
          </div>
          <span className="font-extrabold text-slate-900 dark:text-white">
            {presentVal} ({presentPct}%)
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
            <span className="font-bold text-slate-700 dark:text-slate-300">Absent</span>
          </div>
          <span className="font-extrabold text-slate-900 dark:text-white">
            {absentVal} ({absentPct}%)
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />
            <span className="font-bold text-slate-700 dark:text-slate-300">Late</span>
          </div>
          <span className="font-extrabold text-slate-900 dark:text-white">
            {lateVal} ({latePct}%)
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
            <span className="font-bold text-slate-700 dark:text-slate-300">Half Day</span>
          </div>
          <span className="font-extrabold text-slate-900 dark:text-white">
            {halfDayVal} ({halfDayPct}%)
          </span>
        </div>
        <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-[9.5px] text-slate-400 font-bold flex justify-between">
          <span>Total {type === 'students' ? 'Students' : type === 'teaching-staff' ? 'Teaching Staff' : type === 'non-teaching-staff' ? 'Non-Teaching Staff' : 'Staff'}</span>
          <span>{total}</span>
        </div>
      </div>
    </div>
  );
};

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const { user, role, selectedAcademicYear, selectedBranch, dynamicPermissions, permissionsLoaded, permissionsFallback } = useAuth();
  const {
    students = [], staff = [], announcements = [], holidays = [], schoolEvents = [], workshops = [],
    schoolProfile, admissions = [], leaveApplications = [], attendance = [],
    academicClasses = [], departments = [], birthdays = [], exams = [],
    branches = [], branchesLoaded = false,
    fetchStudents, fetchAdmissions, fetchAcademicClasses,
    fetchHolidays, fetchSchoolEvents, fetchFacultyTrainingData,
    totalStudentCount, todayStudentAttendanceSummary, fetchTodayStudentAttendanceSummary
  } = useData();
  const fetchStaff = (useData() as any).fetchStaff || (async () => {});
  const hasSelectedBranch = Boolean(selectedBranch && selectedBranch.trim());
  const canManageCampus = ['admin'].includes((role || user?.role || '').toLowerCase());

  const userRole = user?.role?.toLowerCase() || '';
  const hasRoleSpecificDashboard =
    userRole === 'student' ||
    userRole === 'parent' ||
    ['teacher', 'class-teacher'].includes(userRole) ||
    ['staff', 'non-teaching', 'non teaching'].includes(userRole) ||
    ['librarian', 'library'].includes(userRole) ||
    userRole.includes('warden') ||
    ['driver', 'bus driver', 'chauffeur'].includes(userRole) ||
    ['accountant', 'accounts', 'finance'].includes(userRole) ||
    ['transport manager', 'transport_manager', 'transport'].includes(userRole) ||
    userRole === 'canteen staff' ||
    userRole.includes('canteen');
  const [loading, setLoading] = useState<boolean>(() => {
    return (students || []).length === 0 && (staff || []).length === 0 && (academicClasses || []).length === 0;
  });
  const [summaryData, setSummaryData] = useState<DashboardSummaryResponse | null>(null);
  const [summaryLoading, setSummaryLoading] = useState<boolean>(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const loadSummaryData = async (branch?: string, ay?: string) => {
    const targetBranch = branch !== undefined ? branch : selectedBranch;
    if (!targetBranch || !targetBranch.trim()) {
      setSummaryData(null);
      setSummaryError(null);
      setSummaryLoading(false);
      return;
    }
    try {
      setSummaryLoading(true);
      setSummaryError(null);
      const targetAY = ay !== undefined ? ay : selectedAcademicYear;
      const res = await fetchDashboardSummaryApi(targetBranch, targetAY);
      if (res && res.success && res.data) {
        setSummaryData(res.data);
      } else if (res && (res as any).totalStudents !== undefined) {
        setSummaryData(res as any);
      }
    } catch (err: any) {
      console.warn("Real-time dashboard summary backend notice:", err);
      if (!students || students.length === 0) {
        setSummaryError("Failed to fetch real-time dashboard summary.");
      } else {
        setSummaryError(null);
      }
    } finally {
      setSummaryLoading(false);
    }
  };

  useEffect(() => {
    const isParentOrStudent = ['parent', 'student'].includes(userRole);
    if (isParentOrStudent) {
      setLoading(false);
      return;
    }

    if (!hasSelectedBranch) {
      setSummaryData(null);
      setSummaryError(null);
      setLoading(false);
      return;
    }

    let isMounted = true;
    const loadDashboardData = async () => {
      try {
        if (isMounted && (students || []).length === 0 && (staff || []).length === 0) {
          setLoading(true);
        }
        const canViewAdmissions = ['superadmin', 'super admin', 'admin', 'principal', 'staff', 'receptionist'].includes(userRole);
        await Promise.all([
          loadSummaryData(selectedBranch, selectedAcademicYear),
          typeof fetchStudents === 'function' ? fetchStudents(true) : Promise.resolve(),
          typeof fetchStaff === 'function' ? fetchStaff(true) : Promise.resolve(),
          canViewAdmissions && typeof fetchAdmissions === 'function' ? fetchAdmissions(true) : Promise.resolve(),
          typeof fetchAcademicClasses === 'function' ? fetchAcademicClasses(true) : Promise.resolve(),
          typeof fetchHolidays === 'function' ? fetchHolidays() : Promise.resolve(),
          typeof fetchSchoolEvents === 'function' ? fetchSchoolEvents() : Promise.resolve(),
          typeof fetchFacultyTrainingData === 'function' ? fetchFacultyTrainingData().catch(() => {}) : Promise.resolve(),
          typeof fetchTodayStudentAttendanceSummary === 'function' ? fetchTodayStudentAttendanceSummary(true) : Promise.resolve()
        ]);
      } catch (err) {
        console.error("Error loading dashboard data:", err);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadDashboardData();
    return () => { isMounted = false; };
  }, [userRole, selectedAcademicYear, selectedBranch]);

  const formatAcademicYearDisplay = (ay?: string) => {
    if (!ay) return '';
    const parts = ay.split(/[-–]/);
    if (parts.length === 2) {
      const start = parts[0].trim();
      let end = parts[1].trim();
      if (end.length === 4) {
        end = end.substring(2);
      }
      return `${start}-${end}`;
    }
    return ay;
  };

  const currentSessionDisplay = formatAcademicYearDisplay(selectedAcademicYear);

  const isLibrarian = ['librarian', 'library'].includes(userRole);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  }, []);

  const displayUserName = useMemo(() => {
    const rawName = (user?.name || '').trim();
    if (rawName && rawName.toLowerCase() !== 'user' && rawName.toLowerCase() !== 'administrator') {
      return rawName;
    }
    if (user?.email) {
      const username = user.email.split('@')[0];
      const parts = username.split(/[._-]/);
      const derived = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
      if (derived) return derived;
    }
    return rawName || (isLibrarian ? 'Librarian' : (user?.role || ''));
  }, [user, isLibrarian]);
  
  const isBranchMatch = useMemo(() => {
    return (s: any) => {
      if (!selectedBranch || !selectedBranch.trim()) return false;
      if (selectedBranch === 'All' || selectedBranch === 'All Branches' || selectedBranch === 'All Campuses') return true;
      const sBranch = (s.branch || s.branchName || s.campus || s.campusLocation || '').trim().toLowerCase();
      const selBranch = selectedBranch.trim().toLowerCase();
      if (!sBranch) return true;
      const sBranchBase = sBranch.replace(/ branch| campus/gi, '').trim();
      const selBranchBase = selBranch.replace(/ branch| campus/gi, '').trim();
      return (
        sBranch === selBranch ||
        sBranch.includes(selBranch) ||
        selBranch.includes(sBranch) ||
        (Boolean(sBranchBase && selBranchBase) && (sBranchBase === selBranchBase || sBranchBase.includes(selBranchBase) || selBranchBase.includes(sBranchBase)))
      );
    };
  }, [selectedBranch]);

  useEffect(() => {
    if (hasRoleSpecificDashboard || !hasSelectedBranch) return;

    const handleLiveSync = () => {
      if (typeof fetchStudents === 'function') fetchStudents();
      if (typeof fetchAdmissions === 'function') fetchAdmissions();
      loadSummaryData(selectedBranch, selectedAcademicYear);
    };
    window.addEventListener('storage', handleLiveSync);
    window.addEventListener('students_updated', handleLiveSync);
    window.addEventListener('admissions_updated', handleLiveSync);
    return () => {
      window.removeEventListener('storage', handleLiveSync);
      window.removeEventListener('students_updated', handleLiveSync);
      window.removeEventListener('admissions_updated', handleLiveSync);
    };
  }, [hasRoleSpecificDashboard, hasSelectedBranch, selectedBranch, selectedAcademicYear]);

  const displayTotalStudents = useMemo(() => {
    if (!hasSelectedBranch) return 0;
    if (summaryData?.totalStudents !== undefined) {
      return summaryData.totalStudents;
    }
    // Only count enrolled/active students for the selected branch
    const enrolledStudents = (students || []).filter(s => 
      isBranchMatch(s) && (s.status === 'Active' || s.status === 'Enrolled' || !s.status)
    );
    const existingAdmNos = new Set(
      students.flatMap(s => [
        String(s.admissionNo || '').trim().toLowerCase(),
        String(s.id || '').trim().toLowerCase(),
        String((s as any).admissionNumber || '').trim().toLowerCase(),
        String((s as any).rollNumber || '').trim().toLowerCase(),
        String(s.name || '').trim().toLowerCase()
      ]).filter(Boolean)
    );
    const enrolledAdmissions = (admissions || []).filter(a =>
      (a.status === 'Enrolled' || a.status === 'Admitted') &&
      isBranchMatch(a) &&
      !existingAdmNos.has(String(a.applicationNo || '').trim().toLowerCase()) &&
      !existingAdmNos.has(String((a as any).admissionNo || '').trim().toLowerCase()) &&
      !existingAdmNos.has(String(a.registrationNo || '').trim().toLowerCase()) &&
      !existingAdmNos.has(String(a.applicantName || '').trim().toLowerCase())
    );
    const liveEnrolledCount = enrolledStudents.length + enrolledAdmissions.length;
    if (liveEnrolledCount > 0) return liveEnrolledCount;
    if (summaryData?.enrolledAdmissions !== undefined && summaryData.enrolledAdmissions > 0) return summaryData.enrolledAdmissions;
    return totalStudentCount || enrolledStudents.length || 0;
  }, [students, admissions, isBranchMatch, summaryData, totalStudentCount, hasSelectedBranch]);

  const teachingStaff = useMemo(() => (staff || []).filter(s => {
    const isTeacher = s.employeeCategory === 'Teacher' || s.role === 'Teacher' || s.designation?.toLowerCase().includes('teacher') || s.department?.toLowerCase() === 'academic';
    return isTeacher && isBranchMatch(s);
  }), [staff, isBranchMatch]);

  const nonTeachingStaff = useMemo(() => (staff || []).filter(s => {
    const isTeacher = s.employeeCategory === 'Teacher' || s.role === 'Teacher' || s.designation?.toLowerCase().includes('teacher') || s.department?.toLowerCase() === 'academic';
    return !isTeacher && isBranchMatch(s);
  }), [staff, isBranchMatch]);

  const displayTeachingStaff = useMemo(() => {
    if (!hasSelectedBranch) return 0;
    if (summaryData?.teachingStaff !== undefined && summaryData.teachingStaff > 0) {
      return summaryData.teachingStaff;
    }
    return teachingStaff.length;
  }, [summaryData, teachingStaff, hasSelectedBranch]);

  const displayNonTeachingStaff = useMemo(() => {
    if (!hasSelectedBranch) return 0;
    if (summaryData?.nonTeachingStaff !== undefined && summaryData.nonTeachingStaff > 0) {
      return summaryData.nonTeachingStaff;
    }
    return nonTeachingStaff.length;
  }, [summaryData, nonTeachingStaff, hasSelectedBranch]);

  // Real-Time Student Attendance from Backend Summary
  const attendanceStats = useMemo(() => {
    if (!hasSelectedBranch) {
      return {
        present: 0, absent: 0, late: 0, halfDay: 0, total: 0,
        presentPct: 0, latePct: 0, halfDayPct: 0, absentPct: 0,
        pEnd: 0, lEnd: 0, hdEnd: 0
      };
    }
    let present = 0;
    let absent = 0;
    let late = 0;
    let halfDay = 0;
    let total = displayTotalStudents || summaryData?.totalStudents || students.filter(isBranchMatch).length || 0;

    if (summaryData?.studentAttendance && summaryData.studentAttendance.total > 0) {
      present = summaryData.studentAttendance.present || 0;
      absent = summaryData.studentAttendance.absent || 0;
      late = summaryData.studentAttendance.late || 0;
      halfDay = summaryData.studentAttendance.halfDay || 0;
      if (summaryData.studentAttendance.total > 0 && !displayTotalStudents) {
        total = summaryData.studentAttendance.total;
      }
    } else if (todayStudentAttendanceSummary && todayStudentAttendanceSummary.totalDays > 0) {
      present = todayStudentAttendanceSummary.present || 0;
      absent = todayStudentAttendanceSummary.absent || 0;
      late = todayStudentAttendanceSummary.late || 0;
      halfDay = todayStudentAttendanceSummary.halfDay || 0;
    }

    if (displayTotalStudents > 0) {
      total = displayTotalStudents;
    } else if (total === 0) {
      total = present + absent + late + halfDay;
    }

    // When attendance logging has begun for students today, any unrecorded students from the total roster are absent
    if ((present > 0 || late > 0 || halfDay > 0) && total > (present + absent + late + halfDay)) {
      absent = total - (present + late + halfDay);
    }

    const presentPct = total > 0 && present > 0 ? Math.round((present / total) * 100) : 0;
    const latePct = total > 0 && late > 0 ? Math.round((late / total) * 100) : 0;
    const halfDayPct = total > 0 && halfDay > 0 ? Math.round((halfDay / total) * 100) : 0;
    const absentPct = total > 0 && absent > 0 ? Math.round((absent / total) * 100) : 0;

    return { 
      present, absent, late, halfDay, total, 
      presentPct, latePct, halfDayPct, absentPct,
      pEnd: presentPct, lEnd: presentPct + latePct, hdEnd: presentPct + latePct + halfDayPct
    };
  }, [summaryData, todayStudentAttendanceSummary, students, isBranchMatch, displayTotalStudents, hasSelectedBranch]);

  // Pie chart calculation (Teaching & Non-Teaching Staff Attendance)
  const [staffAttendanceTab, setStaffAttendanceTab] = useState<'Teaching' | 'Non-Teaching'>('Teaching');
  
  const teacherAttendanceStats = useMemo(() => {
    if (!hasSelectedBranch) {
      return {
        present: 0, absent: 0, late: 0, halfDay: 0, total: 0,
        presentPct: 0, latePct: 0, halfDayPct: 0, absentPct: 0,
        pEnd: 0, lEnd: 0, hdEnd: 0
      };
    }
    let present = 0;
    let absent = 0;
    let late = 0;
    let halfDay = 0;
    let total = 0;

    if (summaryData?.teachingStaffAttendance && summaryData.teachingStaffAttendance.total > 0) {
      present = summaryData.teachingStaffAttendance.present || 0;
      absent = summaryData.teachingStaffAttendance.absent || 0;
      late = summaryData.teachingStaffAttendance.late || 0;
      halfDay = summaryData.teachingStaffAttendance.halfDay || 0;
      total = summaryData.teachingStaffAttendance.total;
    } else {
      const todayStr = new Date().toLocaleDateString('en-CA');

      teachingStaff.forEach((s) => {
        // 1. Check Approved Leave
        const isApprovedLeave = (leaveApplications || []).find((app) => {
          const isEmp =
            String(app.employeeId) === String(s.id) ||
            String(app.empId) === String(s.id) ||
            (s.empId && (String(app.employeeId) === String(s.empId) || String(app.empId) === String(s.empId)));
          const isApproved = (app.status || '').toLowerCase() === 'approved';
          const fromStr = String(app.fromDate || '').split('T')[0];
          const toStr = String(app.toDate || '').split('T')[0];
          return isEmp && isApproved && todayStr >= fromStr && todayStr <= toStr;
        });

        // 2. Check Recorded Attendance in DataContext
        const record = (attendance || []).find((a) => {
          const isStaff = !a.entityType || a.entityType.toLowerCase() === 'staff';
          const isDate = String(a.date || '').split('T')[0] === todayStr;
          const isId =
            String(a.entityId) === String(s.id) ||
            String(a.entityId) === String(s.empId) ||
            String((a as any).staffId) === String(s.id) ||
            String((a as any).staffId) === String(s.empId) ||
            String((a as any).employeeId) === String(s.id) ||
            String((a as any).employeeId) === String(s.empId);
          return isStaff && isDate && isId;
        });

        if (isApprovedLeave) {
          if (isApprovedLeave.isHalfDay) {
            halfDay++;
          } else {
            absent++;
          }
        } else if (record) {
          const st = (record.status || '').toLowerCase();
          if (st === 'present') present++;
          else if (st === 'late') late++;
          else if (st === 'halfday' || st === 'half day') halfDay++;
          else absent++;
        }
      });

      total = teachingStaff.length > 0 ? teachingStaff.length : (present + absent + late + halfDay);
    }

    // When attendance logging has begun for the day, any unrecorded staff from the total roster are absent
    if ((present > 0 || late > 0 || halfDay > 0) && total > (present + absent + late + halfDay) && absent === 0) {
      absent = total - (present + late + halfDay);
    }

    const presentPct = total > 0 && present > 0 ? Math.round((present / total) * 100) : 0;
    const latePct = total > 0 && late > 0 ? Math.round((late / total) * 100) : 0;
    const halfDayPct = total > 0 && halfDay > 0 ? Math.round((halfDay / total) * 100) : 0;
    const absentPct = total > 0 && absent > 0 ? Math.round((absent / total) * 100) : 0;

    return { 
      present, absent, late, halfDay, total, 
      presentPct, latePct, halfDayPct, absentPct,
      pEnd: presentPct, lEnd: presentPct + latePct, hdEnd: presentPct + latePct + halfDayPct
    };
  }, [attendance, teachingStaff, leaveApplications, user, summaryData, hasSelectedBranch]);

  // Section 2: Non-Teaching Staff Attendance calculation
  const nonTeachingAttendanceStats = useMemo(() => {
    if (!hasSelectedBranch) {
      return {
        present: 0, absent: 0, late: 0, halfDay: 0, total: 0,
        presentPct: 0, latePct: 0, halfDayPct: 0, absentPct: 0,
        pEnd: 0, lEnd: 0, hdEnd: 0
      };
    }
    let present = 0;
    let absent = 0;
    let late = 0;
    let halfDay = 0;
    let total = 0;

    if (summaryData?.nonTeachingStaffAttendance && summaryData.nonTeachingStaffAttendance.total > 0) {
      present = summaryData.nonTeachingStaffAttendance.present || 0;
      absent = summaryData.nonTeachingStaffAttendance.absent || 0;
      late = summaryData.nonTeachingStaffAttendance.late || 0;
      halfDay = summaryData.nonTeachingStaffAttendance.halfDay || 0;
      total = summaryData.nonTeachingStaffAttendance.total;
    } else {
      const todayStr = new Date().toLocaleDateString('en-CA');

      nonTeachingStaff.forEach((s) => {
        // 1. Check Approved Leave
        const isApprovedLeave = (leaveApplications || []).find((app) => {
          const isEmp =
            String(app.employeeId) === String(s.id) ||
            String(app.empId) === String(s.id) ||
            (s.empId && (String(app.employeeId) === String(s.empId) || String(app.empId) === String(s.empId)));
          const isApproved = (app.status || '').toLowerCase() === 'approved';
          const fromStr = String(app.fromDate || '').split('T')[0];
          const toStr = String(app.toDate || '').split('T')[0];
          return isEmp && isApproved && todayStr >= fromStr && todayStr <= toStr;
        });

        // 2. Check Recorded Attendance in DataContext
        const record = (attendance || []).find((a) => {
          const isStaff = !a.entityType || a.entityType.toLowerCase() === 'staff';
          const isDate = String(a.date || '').split('T')[0] === todayStr;
          const isId =
            String(a.entityId) === String(s.id) ||
            String(a.entityId) === String(s.empId) ||
            String((a as any).staffId) === String(s.id) ||
            String((a as any).staffId) === String(s.empId) ||
            String((a as any).employeeId) === String(s.id) ||
            String((a as any).employeeId) === String(s.empId);
          return isStaff && isDate && isId;
        });

        if (isApprovedLeave) {
          if (isApprovedLeave.isHalfDay) {
            halfDay++;
          } else {
            absent++;
          }
        } else if (record) {
          const st = (record.status || '').toLowerCase();
          if (st === 'present') present++;
          else if (st === 'late') late++;
          else if (st === 'halfday' || st === 'half day') halfDay++;
          else absent++;
        }
      });

      total = nonTeachingStaff.length > 0 ? nonTeachingStaff.length : (present + absent + late + halfDay);
    }

    // When attendance logging has begun for the day, any unrecorded staff from the total roster are absent
    if ((present > 0 || late > 0 || halfDay > 0) && total > (present + absent + late + halfDay) && absent === 0) {
      absent = total - (present + late + halfDay);
    }

    const presentPct = total > 0 && present > 0 ? Math.round((present / total) * 100) : 0;
    const latePct = total > 0 && late > 0 ? Math.round((late / total) * 100) : 0;
    const halfDayPct = total > 0 && halfDay > 0 ? Math.round((halfDay / total) * 100) : 0;
    const absentPct = total > 0 && absent > 0 ? Math.round((absent / total) * 100) : 0;

    return { 
      present, absent, late, halfDay, total, 
      presentPct, latePct, halfDayPct, absentPct,
      pEnd: presentPct, lEnd: presentPct + latePct, hdEnd: presentPct + latePct + halfDayPct
    };
  }, [attendance, nonTeachingStaff, leaveApplications, summaryData, hasSelectedBranch]);

  const activeStaffStats = staffAttendanceTab === 'Teaching' ? teacherAttendanceStats : nonTeachingAttendanceStats;

  // Real-time absent students list for Speedometer Attendance Card footer
  const absentStudents = useMemo(() => {
    const todayStr = new Date().toLocaleDateString('en-CA');
    const absentRecords = (attendance || []).filter(a => {
      const isStudent = !a.entityType || a.entityType.toLowerCase() === 'student';
      const isToday = String(a.date || '').split('T')[0] === todayStr;
      const isAbsent = (a.status || '').toLowerCase() === 'absent';
      return isStudent && isToday && isAbsent;
    });

    const studentMap = new Map((students || []).map(s => [String(s.id), s]));
    (students || []).forEach(s => {
      if (s.admissionNo) studentMap.set(String(s.admissionNo), s);
    });

    const list: { name: string; avatar?: string; roleOrClass?: string }[] = [];
    absentRecords.forEach(rec => {
      const match = studentMap.get(String(rec.entityId));
      if (match) {
        list.push({
          name: match.name || `${match.firstName || ''} ${match.lastName || ''}`.trim() || 'Student',
          avatar: (match as any).avatar || (match as any).photo,
          roleOrClass: match.className ? `${match.className}-${match.section || ''}` : undefined
        });
      }
    });

    // Graceful fallback if backend gave an absent count without raw logs
    if (list.length === 0 && attendanceStats.absent > 0) {
      const enrolledStudents = (students || []).filter(isBranchMatch);
      for (let i = 0; i < Math.min(attendanceStats.absent, 4); i++) {
        const s = enrolledStudents[i];
        if (s) {
          list.push({
            name: s.name || `${s.firstName || ''} ${s.lastName || ''}`.trim() || `Student ${i + 1}`,
            avatar: (s as any).avatar || (s as any).photo,
            roleOrClass: s.className ? `${s.className}-${s.section || ''}` : undefined
          });
        }
      }
    }

    return list;
  }, [attendance, students, attendanceStats.absent, isBranchMatch]);

  // Real-time absent staff list for Speedometer Attendance Card footer
  const absentStaffList = useMemo(() => {
    const todayStr = new Date().toLocaleDateString('en-CA');
    const targetStaff = staffAttendanceTab === 'Teaching' ? teachingStaff : nonTeachingStaff;
    const staffMap = new Map(targetStaff.map(s => [String(s.id), s]));
    targetStaff.forEach(s => {
      if (s.empId) staffMap.set(String(s.empId), s);
    });

    const list: { name: string; avatar?: string; roleOrClass?: string }[] = [];

    // 1. Check approved full-day leave
    (leaveApplications || []).forEach(app => {
      const isApproved = (app.status || '').toLowerCase() === 'approved';
      const fromStr = String(app.fromDate || '').split('T')[0];
      const toStr = String(app.toDate || '').split('T')[0];
      if (isApproved && !app.isHalfDay && todayStr >= fromStr && todayStr <= toStr) {
        const match = staffMap.get(String(app.employeeId)) || staffMap.get(String(app.empId));
        if (match && !list.some(item => item.name === (match.name || `${match.firstName} ${match.lastName}`))) {
          list.push({
            name: match.name || `${match.firstName || ''} ${match.lastName || ''}`.trim() || 'Staff',
            avatar: (match as any).avatar || (match as any).photo,
            roleOrClass: match.designation || match.department
          });
        }
      }
    });

    // 2. Check explicit absent records in attendance
    (attendance || []).forEach(rec => {
      const isStaff = !rec.entityType || rec.entityType.toLowerCase() === 'staff';
      const isToday = String(rec.date || '').split('T')[0] === todayStr;
      const isAbsent = (rec.status || '').toLowerCase() === 'absent';
      if (isStaff && isToday && isAbsent) {
        const match = staffMap.get(String(rec.entityId));
        if (match && !list.some(item => item.name === (match.name || `${match.firstName} ${match.lastName}`))) {
          list.push({
            name: match.name || `${match.firstName || ''} ${match.lastName || ''}`.trim() || 'Staff',
            avatar: (match as any).avatar || (match as any).photo,
            roleOrClass: match.designation || match.department
          });
        }
      }
    });

    // Graceful fallback if backend returned summary absent count
    if (list.length === 0 && activeStaffStats.absent > 0) {
      for (let i = 0; i < Math.min(activeStaffStats.absent, 4); i++) {
        const s = targetStaff[i];
        if (s) {
          list.push({
            name: s.name || `${s.firstName || ''} ${s.lastName || ''}`.trim() || `Staff ${i + 1}`,
            avatar: (s as any).avatar || (s as any).photo,
            roleOrClass: s.designation || s.department
          });
        }
      }
    }

    return list;
  }, [attendance, leaveApplications, staffAttendanceTab, teachingStaff, nonTeachingStaff, activeStaffStats.absent]);

  // Class wise strength calculation
  const classCounts = useMemo(() => {
    if (!hasSelectedBranch) return {};
    const counts: { [key: string]: number } = {};
    if (summaryData?.classWiseStrength && summaryData.classWiseStrength.length > 0) {
      summaryData.classWiseStrength.forEach(item => {
        const cName = item.className.startsWith('Class ') ? item.className : `Class ${item.className}`;
        counts[cName] = item.studentCount;
      });
      return counts;
    }
    academicClasses.forEach(c => { counts[c.name] = 0; });
    const enrolledStudents = (students || []).filter(s => isBranchMatch(s) && (s.status === 'Active' || s.status === 'Enrolled' || !s.status));
    const existingAdmNos = new Set(students.map(s => String(s.admissionNo || s.id || '').trim().toLowerCase()));
    const enrolledAdmissions = (admissions || []).filter(a =>
      (a.status === 'Enrolled' || a.status === 'Admitted') &&
      isBranchMatch(a) &&
      !existingAdmNos.has(String(a.applicationNo || a.id || '').trim().toLowerCase())
    );

    enrolledStudents.forEach(s => {
      const cName = s.className ? (s.className.startsWith('Class ') ? s.className : `Class ${s.className}`) : '';
      if (cName && counts[cName] !== undefined) {
        counts[cName]++;
      }
    });
    enrolledAdmissions.forEach(a => {
      const cName = (a.gradeApplied || a.classApplied || a.className) ? ((a.gradeApplied || a.classApplied || a.className)!.startsWith('Class ') ? (a.gradeApplied || a.classApplied || a.className)! : `Class ${a.gradeApplied || a.classApplied || a.className}`) : '';
      if (cName && counts[cName] !== undefined) {
        counts[cName]++;
      }
    });
    return counts;
  }, [summaryData, academicClasses, students, admissions, isBranchMatch, hasSelectedBranch]);

  const sortedClasses = Object.entries(classCounts).sort((a, b) => {
    const numA = parseInt(a[0].replace(/\D/g, '')) || 0;
    const numB = parseInt(b[0].replace(/\D/g, '')) || 0;
    return numA - numB;
  });
  const maxStrength = Math.max(...Object.values(classCounts), 1);

  // Pending Approvals
  const pendingLeaves = useMemo(
    () => (hasSelectedBranch ? (leaveApplications || []).filter(l => l.status === 'Pending' && isBranchMatch(l)) : []),
    [leaveApplications, hasSelectedBranch, isBranchMatch]
  );
  const pendingAdmissions = useMemo(
    () => (hasSelectedBranch ? (admissions || []).filter(a => a.status === 'Pending' && isBranchMatch(a)) : []),
    [admissions, hasSelectedBranch, isBranchMatch]
  );

  const [pendingStaffRequestsCount, setPendingStaffRequestsCount] = useState<number>(0);

  useEffect(() => {
    if (!hasSelectedBranch) {
      setPendingStaffRequestsCount(0);
      return;
    }
    let active = true;
    const fetchPendingRequests = async () => {
      try {
        const res = await fetchPendingStaffRequestsCountApi();
        if (active && typeof res?.count === 'number') {
          setPendingStaffRequestsCount(res.count);
        }
      } catch (err) {
        // silent
      }
    };
    fetchPendingRequests();
    window.addEventListener('staff_requests_updated', fetchPendingRequests);
    return () => {
      active = false;
      window.removeEventListener('staff_requests_updated', fetchPendingRequests);
    };
  }, [hasSelectedBranch]);

  const upcomingEventsAndHolidays = useMemo(() => {
    if (!hasSelectedBranch) return [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const matchesCalendarBranch = (item: any, allowUnscoped = false) => {
      if (!selectedBranch || !selectedBranch.trim()) return false;
      const selBranch = selectedBranch.trim().toLowerCase();
      if (['all', 'all branches', 'all campuses'].includes(selBranch)) return true;
      const rawBranch = String(
        item?.branch ||
        item?.applicableBranch ||
        item?.branchName ||
        item?.campus ||
        item?.campusName ||
        item?.campusLocation ||
        item?.branchId ||
        ''
      ).trim().toLowerCase();
      if (!rawBranch) return allowUnscoped;
      if (['all', 'all branches', 'all campuses'].includes(rawBranch)) return true;
      const matchedBranchObj = (branches || []).find((b: any) => String(b.id || b.branchId || '') === rawBranch);
      const resolvedBranch = String(matchedBranchObj?.name || (matchedBranchObj as any)?.branchName || rawBranch).trim().toLowerCase();
      const rawBase = resolvedBranch.replace(/\s*(branch|campus)\s*$/i, '').trim();
      const selBase = selBranch.replace(/\s*(branch|campus)\s*$/i, '').trim();
      return (
        resolvedBranch === selBranch ||
        resolvedBranch.includes(selBranch) ||
        selBranch.includes(resolvedBranch) ||
        (Boolean(rawBase && selBase) && (rawBase === selBase || rawBase.includes(selBase) || selBase.includes(rawBase)))
      );
    };

    const activeWorkshopKeys = new Set(
      (workshops || [])
        .filter(w => String(w.status || '').toLowerCase() !== 'cancelled')
        .map(w => (w.workshopName || '').toLowerCase().replace(/[^a-z0-9]/g, ''))
        .filter(Boolean)
    );

    const eventsList = (schoolEvents || [])
      .filter(e => {
        const st = String(e.status || '').toLowerCase();
        if (st === 'cancelled' || st === 'inactive' || st === 'draft') return false;
        // Hide orphaned [Workshop] rows whose underlying workshop was deleted or cancelled
        if (/^\[workshop\]\s*/i.test(e.title || '')) {
          const cleanName = (e.title || '').replace(/^\[workshop\]\s*/i, '').toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!activeWorkshopKeys.has(cleanName)) return false;
        }
        return matchesCalendarBranch(e, true);
      })
      .map(e => ({
        id: `SE-${e.id}`,
        title: e.title,
        category: e.category || 'School Event',
        date: e.startDate,
        type: 'Event'
      }));

    const announces = (announcements || [])
      .filter(a => matchesCalendarBranch(a, false))
      .map(a => ({
        id: `AN-${a.id}`,
        title: a.title,
        category: a.category || 'Event',
        date: a.date,
        type: 'Event'
      }));

    const hols = (holidays || [])
      .filter(h => {
        const st = String(h.status || '').toLowerCase();
        if (st === 'inactive' || st === 'cancelled') return false;
        return matchesCalendarBranch(h, true);
      })
      .map(h => ({
        id: `HL-${h.id}`,
        title: h.name,
        category: h.type || 'Holiday',
        date: h.startDate,
        type: 'Holiday'
      }));

    const all = [...eventsList, ...announces, ...hols].filter(item => Boolean(item.date));

    // Filter for upcoming items (today onwards) - only return future events
    const upcoming = all.filter(item => {
      const itemDate = new Date(item.date);
      itemDate.setHours(0, 0, 0, 0);
      return itemDate.getTime() >= today.getTime();
    });

    const seen = new Set<string>();
    const deduplicated = upcoming.filter(item => {
      const key = `${(item.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}_${item.date}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    return deduplicated.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()).slice(0, 8);
  }, [schoolEvents, announcements, holidays, workshops, hasSelectedBranch, selectedBranch, branches]);

  // Valid examinations (upcoming or ongoing, sorted by date)
  const validExams = useMemo(() => {
    if (!hasSelectedBranch) return [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return exams
      .filter(ex => ex.name && ex.name.trim() !== '')
      .filter(ex => {
        if (!ex.startDate) return true; // Keep TBD exams
        const examDate = new Date(ex.startDate);
        examDate.setHours(0, 0, 0, 0);
        return examDate.getTime() >= today.getTime();
      })
      .sort((a, b) => {
        if (!a.startDate) return 1;
        if (!b.startDate) return -1;
        return new Date(a.startDate).getTime() - new Date(b.startDate).getTime();
      });
  }, [exams, hasSelectedBranch]);

  // Upcoming Teacher Birthdays (within the next 30 days)
  const upcomingBirthdays = useMemo(() => {
    const today = new Date();
    const currentYear = today.getFullYear();
    
    const results: Array<{
      id: string | number;
      name: string;
      role: string;
      dob: string;
      avatar?: string;
      daysUntil: number;
    }> = [];

    staff.forEach(s => {
      if (!isBranchMatch(s)) return;
      if (!s.dob) return;
      
      // Parse dob string (expected YYYY-MM-DD or DD/MM/YYYY)
      let birthDate: Date;
      if (s.dob.includes('-')) {
        birthDate = new Date(s.dob);
      } else if (s.dob.includes('/')) {
        const [d, m, y] = s.dob.split('/');
        birthDate = new Date(Number(y), Number(m) - 1, Number(d));
      } else {
        return;
      }

      if (isNaN(birthDate.getTime())) return;

      // Calculate next occurrence of this birthday
      let nextBday = new Date(currentYear, birthDate.getMonth(), birthDate.getDate());
      
      // If birthday already passed this year, look at next year
      if (nextBday < new Date(today.getFullYear(), today.getMonth(), today.getDate())) {
        nextBday.setFullYear(currentYear + 1);
      }

      // Calculate difference in days
      const diffTime = nextBday.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      // Show birthday if it's within the next 30 days
      if (diffDays <= 30) {
        const formattedDay = nextBday.toLocaleDateString('en-US', { day: '2-digit', month: 'short' });
        const dobLabel = diffDays === 0 
          ? 'Today' 
          : diffDays === 1 
            ? 'Tomorrow' 
            : formattedDay;

        results.push({
          id: s.id,
          name: `${s.firstName} ${s.lastName}`.trim(),
          role: s.designation || 'Teacher',
          dob: dobLabel,
          avatar: s.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(s.firstName + ' ' + (s.lastName || ''))}`,
          daysUntil: diffDays
        });
      }
    });

    // Sort by days until birthday
    results.sort((a, b) => a.daysUntil - b.daysUntil);
    return results;
  }, [staff, isBranchMatch]);

  if (!permissionsLoaded) {
    return <DashboardShimmer />;
  }

  const effectiveRole = role || user?.role || '';
  const canViewFinanceDash = hasModuleAccess(effectiveRole, 'finance-dashboard', dynamicPermissions, permissionsLoaded, permissionsFallback);
  const canViewLibraryDash = hasModuleAccess(effectiveRole, 'library', dynamicPermissions, permissionsLoaded, permissionsFallback);
  const canViewHostelDash = hasModuleAccess(effectiveRole, 'hostel-dashboard', dynamicPermissions, permissionsLoaded, permissionsFallback);
  const canViewTransportDash = hasModuleAccess(effectiveRole, 'transport-dashboard', dynamicPermissions, permissionsLoaded, permissionsFallback);
  const canViewMainDash = hasModuleAccess(effectiveRole, 'dashboard', dynamicPermissions, permissionsLoaded, permissionsFallback);

  if (userRole === 'student') return <StudentDashboardView onNavigate={onNavigate} />;
  if (userRole === 'parent') return <ParentDashboardView onNavigate={onNavigate} />;
  if (['teacher', 'class-teacher', 'staff', 'non-teaching', 'non teaching', 'canteen staff'].includes(userRole) || userRole.includes('canteen')) {
    return canViewMainDash ? <TeacherDashboardView onNavigate={onNavigate} /> : <AccessDeniedView moduleName="Dashboard" />;
  }
  if (['librarian', 'library'].includes(userRole)) {
    return canViewLibraryDash ? <LibrarianDashboardView onNavigate={onNavigate} /> : <AccessDeniedView moduleName="Library Dashboard" />;
  }
  if (userRole.includes('warden') || userRole === 'hostel warden') {
    return canViewHostelDash ? <WardenDashboardView onNavigate={onNavigate} /> : <AccessDeniedView moduleName="Hostel Dashboard" />;
  }
  if (['driver', 'bus driver', 'chauffeur'].includes(userRole)) {
    return canViewTransportDash ? <DriverDashboardView onNavigate={onNavigate} /> : <AccessDeniedView moduleName="Transport Dashboard" />;
  }
  if (['accountant', 'accounts', 'finance'].includes(userRole)) {
    return canViewFinanceDash ? (
      <FinanceDashboardView
        isHomeDashboard
        onNavigate={(tab) => onNavigate(tab.startsWith('finance-') ? tab : `finance-${tab}`)}
      />
    ) : (
      <AccessDeniedView moduleName="Finance Dashboard" />
    );
  }
  if (['transport manager', 'transport_manager', 'transport'].includes(userRole)) {
    return canViewTransportDash ? (
      <TransportDashboardView
        onNavigateToSection={(s) =>
          onNavigate(
            s === 'setup'
              ? 'transport-masters'
              : s === 'reports'
              ? 'transport-reports'
              : 'transport-operations'
          )
        }
      />
    ) : (
      <AccessDeniedView moduleName="Transport Dashboard" />
    );
  }

  if (!canViewMainDash) {
    return <AccessDeniedView moduleName="Dashboard" />;
  }

  if (loading) {
    return <DashboardShimmer />;
  }  return (
    <div className="space-y-3 sm:space-y-3.5 animate-in fade-in">
      {/* Welcome Banner with School Illustration (Left Middle Aligned Greeting) */}
      <DashboardReveal innerClassName="">
      <div className="relative flex items-center justify-between text-slate-900 dark:text-white -mt-1 sm:-mt-2 mb-0.5 min-h-[48px] sm:min-h-[54px]">
        {/* Left side: Greeting (Left-aligned, vertically middle centered) */}
        <div className="relative z-10 flex items-center gap-2 flex-wrap text-left">
          <h1 className="text-base sm:text-lg md:text-xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-1.5">
            <span>{greeting}, {displayUserName}!</span>
            <span className="text-base sm:text-lg inline-block hover:rotate-12 transition-transform select-none" role="img" aria-label="wave">👋</span>
          </h1>
          {isLibrarian && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-300 border border-sky-300 dark:border-sky-800 flex items-center gap-1">
              👁️ Librarian Overview
            </span>
          )}
        </div>

        {/* Right side: School Building Graphic Illustration with Expanded Panorama Landscape */}
        <div className="hidden sm:block relative z-10 shrink-0 pointer-events-none select-none pl-3">
          <svg className="w-36 sm:w-52 md:w-64 h-12 sm:h-14 md:h-16 overflow-visible" viewBox="0 0 280 110" fill="none" xmlns="http://www.w3.org/2000/svg">
            {/* Sun */}
            <circle cx="248" cy="20" r="14" fill="#FDE68A" opacity="0.85" />
            <circle cx="248" cy="20" r="10" fill="#FBBF24" opacity="0.9" />

            {/* Clouds */}
            <ellipse cx="25" cy="20" rx="14" ry="7" fill="#E0F2FE" opacity="0.7" />
            <ellipse cx="35" cy="16" rx="11" ry="6" fill="#E0F2FE" opacity="0.8" />
            <ellipse cx="140" cy="24" rx="14" ry="7" fill="#E0F2FE" opacity="0.6" />
            <ellipse cx="210" cy="18" rx="12" ry="6" fill="#E0F2FE" opacity="0.7" />

            {/* Left Background Trees */}
            <circle cx="22" cy="80" r="13" fill="#86EFAC" />
            <circle cx="34" cy="74" r="14" fill="#4ADE80" />
            <circle cx="46" cy="76" r="12" fill="#22C55E" />

            {/* Main School Building Base */}
            <rect x="42" y="52" width="76" height="42" rx="3" fill="#FED7AA" stroke="#FDBA74" strokeWidth="1.5" />
            <rect x="64" y="38" width="32" height="56" rx="3" fill="#FFEDD5" stroke="#FDBA74" strokeWidth="1.5" />

            {/* Roof - Side Wings */}
            <path d="M38 52 L80 32 L80 52 Z" fill="#F87171" />
            <path d="M122 52 L80 32 L80 52 Z" fill="#EF4444" />
            
            {/* Central Tower Roof */}
            <polygon points="80,14 58,38 102,38" fill="#DC2626" />
            
            {/* Flagpole & Flag */}
            <line x1="80" y1="14" x2="80" y2="4" stroke="#78716C" strokeWidth="1.5" strokeLinecap="round" />
            <polygon points="80,4 93,8 80,12" fill="#EF4444" />

            {/* Central Clock */}
            <circle cx="80" cy="46" r="4.5" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1" />
            <line x1="80" y1="46" x2="80" y2="43.5" stroke="#475569" strokeWidth="1" strokeLinecap="round" />
            <line x1="80" y1="46" x2="82" y2="46" stroke="#475569" strokeWidth="1" strokeLinecap="round" />

            {/* Windows Left Wing */}
            <rect x="47" y="58" width="5.5" height="7.5" rx="1" fill="#BAE6FD" stroke="#38BDF8" strokeWidth="0.8" />
            <rect x="55" y="58" width="5.5" height="7.5" rx="1" fill="#BAE6FD" stroke="#38BDF8" strokeWidth="0.8" />
            <rect x="47" y="72" width="5.5" height="7.5" rx="1" fill="#BAE6FD" stroke="#38BDF8" strokeWidth="0.8" />
            <rect x="55" y="72" width="5.5" height="7.5" rx="1" fill="#BAE6FD" stroke="#38BDF8" strokeWidth="0.8" />

            {/* Windows Right Wing */}
            <rect x="99" y="58" width="5.5" height="7.5" rx="1" fill="#BAE6FD" stroke="#38BDF8" strokeWidth="0.8" />
            <rect x="107" y="58" width="5.5" height="7.5" rx="1" fill="#BAE6FD" stroke="#38BDF8" strokeWidth="0.8" />
            <rect x="99" y="72" width="5.5" height="7.5" rx="1" fill="#BAE6FD" stroke="#38BDF8" strokeWidth="0.8" />
            <rect x="107" y="72" width="5.5" height="7.5" rx="1" fill="#BAE6FD" stroke="#38BDF8" strokeWidth="0.8" />

            {/* Windows Center */}
            <rect x="70" y="58" width="7" height="8.5" rx="1" fill="#BAE6FD" stroke="#38BDF8" strokeWidth="0.8" />
            <rect x="83" y="58" width="7" height="8.5" rx="1" fill="#BAE6FD" stroke="#38BDF8" strokeWidth="0.8" />

            {/* Front Entrance Door */}
            <path d="M75 94 V78 Q80 74 85 78 V94 Z" fill="#60A5FA" stroke="#2563EB" strokeWidth="1" />
            <line x1="80" y1="76" x2="80" y2="94" stroke="#1D4ED8" strokeWidth="1" />

            {/* Extended Right-Side Landscape Trees & Bushes */}
            <circle cx="124" cy="74" r="13" fill="#4ADE80" />
            <circle cx="136" cy="76" r="14" fill="#86EFAC" />
            
            {/* Tree 1 */}
            <rect x="150" y="80" width="3.5" height="14" fill="#92400E" rx="1" />
            <circle cx="152" cy="68" r="13" fill="#22C55E" />
            <circle cx="148" cy="64" r="9" fill="#4ADE80" />

            {/* Tree 2 (Tall dense canopy) */}
            <rect x="170" y="74" width="4" height="20" fill="#78350F" rx="1" />
            <circle cx="172" cy="56" r="16" fill="#16A34A" />
            <circle cx="166" cy="60" r="11" fill="#4ADE80" />
            <circle cx="178" cy="62" r="10" fill="#86EFAC" />

            {/* Tree 3 (Pine / Conifer) */}
            <polygon points="196,52 186,72 206,72" fill="#15803D" />
            <polygon points="196,64 184,82 208,82" fill="#16A34A" />
            <rect x="194.5" y="82" width="3" height="12" fill="#78350F" rx="1" />

            {/* Tree 4 (Lush round tree) */}
            <rect x="220" y="76" width="3.5" height="18" fill="#92400E" rx="1" />
            <circle cx="222" cy="60" r="14" fill="#22C55E" />
            <circle cx="218" cy="64" r="10" fill="#4ADE80" />
            <circle cx="228" cy="64" r="9" fill="#86EFAC" />

            {/* Tree 5 (Far Right Fluffy Tree) */}
            <rect x="246" y="78" width="3.5" height="16" fill="#78350F" rx="1" />
            <circle cx="248" cy="64" r="13" fill="#16A34A" />
            <circle cx="244" cy="68" r="9" fill="#4ADE80" />
            <circle cx="254" cy="68" r="8" fill="#86EFAC" />

            {/* Far Right Bushes */}
            <circle cx="266" cy="78" r="12" fill="#4ADE80" />
            <circle cx="274" cy="80" r="10" fill="#86EFAC" />

            {/* Ground / Pathway */}
            <path d="M6 94 Q140 92 276 94" stroke="#86EFAC" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M70 94 L73 101 L87 101 L90 94 Z" fill="#E2E8F0" />
          </svg>
        </div>
      </div>
      </DashboardReveal>

      {!hasSelectedBranch && branchesLoaded && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-sky-50/90 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 text-sky-900 dark:text-sky-200 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Building className="w-4 h-4" />
            </div>
            <div>
              <p className="font-bold text-slate-900 dark:text-white">No Campus Selected</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {(branches || []).filter((b: any) => b && b.status !== 'Inactive').length === 0
                  ? 'Add a campus in Settings or from the header to view campus data.'
                  : 'Select a campus from the header dropdown to view campus data.'}
              </p>
            </div>
          </div>
          {canManageCampus && (
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('settings_tab_change', { detail: { tab: 'campus' } }));
                onNavigate('settings');
              }}
              className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shrink-0 cursor-pointer transition-colors self-start sm:self-auto"
            >
              Manage Campuses
            </button>
          )}
        </div>
      )}

      {summaryError && (
        <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 text-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{summaryError} (Displaying latest session state)</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => loadSummaryData(selectedBranch, selectedAcademicYear)}
              className="flex items-center gap-1 font-bold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> Retry
            </button>
            <button
              onClick={() => setSummaryError(null)}
              className="text-amber-600 hover:text-amber-800 dark:hover:text-amber-200 cursor-pointer font-bold px-1 text-sm"
              title="Dismiss warning"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Total Students */}
        <DashboardReveal delayMs={0}>
          <div onClick={() => onNavigate('students')} className="flex items-center justify-between gap-4 rounded-xl border border-sky-100/80 dark:border-slate-800 bg-gradient-to-br from-sky-50/95 via-sky-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-sky-300 dark:hover:border-[var(--primary-color)] hover:shadow-md cursor-pointer group h-full">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Total Students</p>
              <p className="mt-0.5 text-lg font-extrabold text-[#172334] dark:text-white leading-tight">
                <AnimatedCounter value={displayTotalStudents} duration={1400} />
              </p>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#087bae] text-white shadow-md shadow-sky-500/20">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
        </DashboardReveal>
        
        {/* Total Teaching Staff */}
        <DashboardReveal delayMs={50}>
          <div onClick={() => onNavigate('staff')} className="flex items-center justify-between gap-4 rounded-xl border border-emerald-100/80 dark:border-slate-800 bg-gradient-to-br from-emerald-50/95 via-emerald-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-emerald-300 dark:hover:border-[var(--primary-color)] hover:shadow-md cursor-pointer group h-full">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Teaching Staff</p>
              <p className="mt-0.5 text-lg font-extrabold text-[#172334] dark:text-white leading-tight">
                <AnimatedCounter value={displayTeachingStaff} duration={1400} />
              </p>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-md shadow-emerald-500/20">
              <UserCheck className="h-4 w-4" />
            </div>
          </div>
        </DashboardReveal>

        {/* Total Non-Teaching Staff */}
        <DashboardReveal delayMs={100}>
          <div onClick={() => onNavigate('staff-non-teaching')} className="flex items-center justify-between gap-4 rounded-xl border border-rose-100/80 dark:border-slate-800 bg-gradient-to-br from-rose-50/95 via-rose-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-rose-300 dark:hover:border-[var(--primary-color)] hover:shadow-md cursor-pointer group h-full">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Non-Teaching Staff</p>
              <p className="mt-0.5 text-lg font-extrabold text-[#172334] dark:text-white leading-tight">
                <AnimatedCounter value={displayNonTeachingStaff} duration={1400} />
              </p>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-500 text-white shadow-md shadow-rose-500/20">
              <Users className="h-4 w-4" />
            </div>
          </div>
        </DashboardReveal>

        {/* Total Classes */}
        <DashboardReveal delayMs={150}>
          <div onClick={() => onNavigate('academics')} className="flex items-center justify-between gap-4 rounded-xl border border-amber-100/80 dark:border-slate-800 bg-gradient-to-br from-amber-50/95 via-amber-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-amber-300 dark:hover:border-[var(--primary-color)] hover:shadow-md cursor-pointer group h-full">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">Total Classes</p>
              <p className="mt-0.5 text-lg font-extrabold text-[#172334] dark:text-white leading-tight">
                <AnimatedCounter value={hasSelectedBranch ? (summaryData ? summaryData.totalClasses : academicClasses.filter(isBranchMatch).length) : 0} duration={1400} />
              </p>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-white shadow-md shadow-amber-500/20">
              <BookOpen className="h-4 w-4" />
            </div>
          </div>
        </DashboardReveal>
      </div>

      <div className="space-y-3 sm:space-y-3.5">
        {/* Top Row: Student Attendance, Staff Attendance, Events & Holidays */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-3.5">
          {/* Dynamic Speedometer Student Attendance Card */}
          <DashboardReveal className="lg:col-span-4 min-h-[350px] lg:h-[355px]" delayMs={0}>
            {(visible) =>
              visible ? (
                <SpeedometerAttendanceCard
                  title="Student Attendance"
                  subtitle="Today's overall student attendance"
                  iconType="students"
                  stats={attendanceStats}
                  onViewDetails={() => onNavigate('attendance')}
                  className="min-h-[350px] lg:h-[355px]"
                />
              ) : (
                <div className="min-h-[350px] lg:h-[355px]" />
              )
            }
          </DashboardReveal>

          {/* Dynamic Speedometer Staff Attendance Card */}
          <DashboardReveal className="lg:col-span-4 min-h-[350px] lg:h-[355px]" delayMs={60}>
            {(visible) =>
              visible ? (
                <SpeedometerAttendanceCard
                  title="Staff Attendance"
                  subtitle={`Today's ${staffAttendanceTab.toLowerCase()} staff`}
                  iconType="staff"
                  headerRight={
                    <div
                      className="flex bg-slate-200/50 dark:bg-slate-800/80 p-0.5 rounded-xl border border-white/60 dark:border-white/10 shrink-0 backdrop-blur-md"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setStaffAttendanceTab('Teaching')}
                        className={`px-2.5 py-0.5 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                          staffAttendanceTab === 'Teaching'
                            ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-sky-400 shadow-xs'
                            : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        Teaching
                      </button>
                      <button
                        type="button"
                        onClick={() => setStaffAttendanceTab('Non-Teaching')}
                        className={`px-2.5 py-0.5 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                          staffAttendanceTab === 'Non-Teaching'
                            ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-sky-400 shadow-xs'
                            : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        Non-Teaching
                      </button>
                    </div>
                  }
                  stats={activeStaffStats}
                  onViewDetails={() => onNavigate('staff-attendance')}
                  className="min-h-[350px] lg:h-[355px]"
                />
              ) : (
                <div className="min-h-[350px] lg:h-[355px]" />
              )
            }
          </DashboardReveal>

          {/* Events & Holidays */}
          <DashboardReveal className="lg:col-span-4 min-h-[350px] lg:h-[355px]" delayMs={120}>
          <div onClick={() => onNavigate('events')} className="glass-card border-primary-interactive p-4 sm:p-4.5 rounded-2xl cursor-pointer flex flex-col justify-between min-h-[350px] lg:h-[355px] active:scale-[0.99] transition-all">
            <div className="shrink-0 space-y-0.5 text-left">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0 text-left">
                  <div className="w-8 h-8 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 border border-sky-500/20">
                    <Calendar className="w-4 h-4 stroke-[2.2]" />
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight truncate">Events & Holidays</h3>
                </div>
                <span className="text-[11px] font-bold text-sky-600 dark:text-sky-400 hover:underline shrink-0">View All</span>
              </div>
              <div className="min-h-[20px] flex items-center">
                <p className="text-[11px] text-slate-400 font-medium">Upcoming calendar activities</p>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 scrollbar-thin pt-2">
              {upcomingEventsAndHolidays.length === 0 ? (
                <p className="text-xs text-slate-500 py-2 text-center">No upcoming events.</p>
              ) : upcomingEventsAndHolidays.map(e => {
                const dObj = new Date(e.date);
                const dayStr = dObj.getDate().toString().padStart(2, '0');
                const monthStr = dObj.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
                
                const categoryLabel = e.type === 'Holiday' ? 'Holiday' : (e.category?.includes('Exam') ? 'Exam' : 'Meeting');
                const badgeColors: Record<string, string> = {
                  'Meeting': 'bg-purple-500/12 text-purple-700 dark:text-purple-300 border border-purple-500/25',
                  'Holiday': 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25',
                  'Exam': 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border border-sky-500/25',
                };
                
                return (
                  <div key={e.id} className="flex items-center justify-between p-2.5 rounded-2xl glass-surface border border-white/60 dark:border-white/5 hover:border-sky-400/50 transition-all text-xs active:scale-[0.98]">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1 mr-2">
                      <div className="flex flex-col items-center justify-center p-1 rounded-xl btn-glass-secondary font-mono shrink-0 w-9 h-9">
                        <span className="text-xs font-black text-slate-850 dark:text-white leading-none">{dayStr}</span>
                        <span className="text-[7.5px] font-black text-sky-600 dark:text-sky-400 mt-0.5 leading-none">{monthStr}</span>
                      </div>
                      <div className="text-left min-w-0 flex-1">
                        <p className="font-bold text-slate-850 dark:text-slate-100 text-xs truncate leading-snug">{e.title}</p>
                        <p className="text-[9.5px] text-slate-400 truncate mt-0.5">
                          {e.type === 'Holiday' ? 'School Closed' : 'Scheduled Event'}
                        </p>
                      </div>
                    </div>
                    <span className={`font-bold px-2 py-0.5 rounded-full text-[9px] shrink-0 ${badgeColors[categoryLabel] || 'bg-slate-100 text-slate-750'}`}>
                      {categoryLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          </DashboardReveal>
        </div>

        {/* Middle Row: Employees By Department (6 cols) + Pending Approvals (6 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-3.5">
          {/* Employees By Department */}
          <DashboardReveal className="lg:col-span-6 h-[280px]" delayMs={0}>
            {(visible) =>
              visible ? (
                <EmployeesByDepartmentChart onNavigate={onNavigate} className="h-[280px]" />
              ) : (
                <div className="h-[280px]" />
              )
            }
          </DashboardReveal>

          {/* Pending Approvals */}
          <DashboardReveal className="lg:col-span-6 h-[280px]" delayMs={80}>
            {(visible) =>
              visible ? (
                <PendingApprovalsCard
                  onNavigate={onNavigate}
                  admissionsCount={hasSelectedBranch ? (summaryData ? summaryData.pendingAdmissions : pendingAdmissions.length) : 0}
                  staffCount={hasSelectedBranch ? (((staff || []).filter(s => s.profileStatus === 'Incomplete' && isBranchMatch(s)).length) + pendingStaffRequestsCount) : 0}
                  leavesCount={pendingLeaves.length}
                  feeCount={hasSelectedBranch ? (summaryData?.pendingFeeConcessions ?? 0) : 0}
                  isLibrarian={isLibrarian}
                  className="h-[280px]"
                />
              ) : (
                <div className="h-[280px]" />
              )
            }
          </DashboardReveal>
        </div>

        {/* Bottom Row: Upcoming Examinations (6 cols) and Upcoming Birthdays (6 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-3.5">
          {/* Upcoming Examinations */}
          <DashboardReveal className="lg:col-span-6 h-[280px]" delayMs={0}>
          <div className="glass-card border-primary-interactive p-4 sm:p-4.5 rounded-2xl flex flex-col justify-between h-[280px]">
            <div className="flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <ClipboardList className="w-3.5 h-3.5 stroke-[2.2]" />
                </div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">Upcoming Examinations</h3>
              </div>
              <button onClick={() => onNavigate('examination')} className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:text-sky-700 cursor-pointer">View All</button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 scrollbar-thin max-h-[190px] pt-3 no-scrollbar">
              {validExams.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No exams scheduled.</p>
              ) : validExams.map(ex => {
                const classLabel = (ex.applicableClasses && ex.applicableClasses.length > 0)
                  ? `${ex.applicableClasses.length} Classes`
                  : '2 Classes';
                return (
                  <div key={ex.id} className="flex items-center justify-between p-3 rounded-2xl glass-surface border border-white/60 dark:border-white/5 hover:border-sky-400/50 text-xs transition-all active:scale-[0.98]">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                        <Calendar className="w-4 h-4 stroke-[2]" />
                      </div>
                      <div className="text-left min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white truncate">{ex.name}</p>
                        <p className="text-[10px] text-slate-400 truncate mt-0.5">
                          {ex.startDate ? new Date(ex.startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Aug 28, 2026'}
                        </p>
                      </div>
                    </div>
                    <span className="font-bold px-2.5 py-0.5 rounded-full text-[10px] shrink-0 bg-sky-500/12 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                      {classLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          </DashboardReveal>

          {/* Upcoming Birthdays */}
          <DashboardReveal className="lg:col-span-6 h-[280px]" delayMs={80}>
          <div className="glass-card border-primary-interactive p-4 sm:p-4.5 rounded-2xl flex flex-col justify-between h-[280px]">
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-6 h-6 rounded-lg bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Cake className="w-3.5 h-3.5 stroke-[2.2]" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">Upcoming Birthdays</h3>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 scrollbar-thin max-h-[190px] pt-3 no-scrollbar">
              {upcomingBirthdays.length === 0 ? (
                 <p className="text-xs text-slate-500 py-4 text-center">No upcoming birthdays.</p>
              ) : upcomingBirthdays.map(b => (
                <div key={b.id} className="flex items-center justify-between gap-3 p-2.5 rounded-2xl glass-surface border border-white/60 dark:border-white/5 text-xs transition-colors border-l-4 border-l-rose-500">
                  <div className="flex items-center gap-3 min-w-0 text-left">
                    <img src={b.avatar || 'https://ui-avatars.com/api/?name='+b.name} alt="" className="w-8 h-8 rounded-full object-cover shrink-0 ring-2 ring-rose-500/20" />
                    <div className="min-w-0 text-left">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{b.name}</p>
                      <p className="text-[10px] text-slate-400 truncate mt-0.5">{b.role}</p>
                    </div>
                  </div>
                  <span className="font-bold px-2.5 py-0.5 rounded-full text-[10px] shrink-0 bg-rose-500/12 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                    {b.dob}
                  </span>
                </div>
              ))}
            </div>
          </div>
          </DashboardReveal>
        </div>

        {/* Quick Actions Panel - Placed at the bottom */}
        <DashboardReveal innerClassName="">
        <div className="glass-card border-primary-interactive p-3.5 sm:p-4 rounded-2xl flex flex-col gap-2.5 sm:gap-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">Quick Actions</h3>
            </div>
            <button 
              onClick={() => onNavigate('events')} 
              className="btn-glass-pill btn-quick-action flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold text-sky-600 dark:text-sky-400 shrink-0 cursor-pointer active:scale-95"
            >
              <Calendar className="w-3.5 h-3.5 text-sky-500 stroke-[2.2]" />
              <span>View Calendar</span>
              <ArrowRight className="w-3 h-3 stroke-[2.5]" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 sm:gap-2.5">
            <button 
              onClick={() => onNavigate('students')} 
              className="btn-glass-pill btn-quick-action flex flex-col sm:flex-row items-center justify-center gap-2 px-2.5 py-2 sm:py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 group active:scale-95 transition-all cursor-pointer min-w-0"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
              </div>
              <span className="truncate text-[11px] sm:text-xs">Add Student</span>
            </button>
            <button 
              onClick={() => onNavigate('staff')} 
              className="btn-glass-pill btn-quick-action flex flex-col sm:flex-row items-center justify-center gap-2 px-2.5 py-2 sm:py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 group active:scale-95 transition-all cursor-pointer min-w-0"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
              </div>
              <span className="truncate text-[11px] sm:text-xs">Add Staff</span>
            </button>
            <button 
              onClick={() => onNavigate('academics')} 
              className="btn-glass-pill btn-quick-action flex flex-col sm:flex-row items-center justify-center gap-2 px-2.5 py-2 sm:py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 group active:scale-95 transition-all cursor-pointer min-w-0"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
              </div>
              <span className="truncate text-[11px] sm:text-xs">Create Class</span>
            </button>
            <button 
              onClick={() => onNavigate('examination')} 
              className="btn-glass-pill btn-quick-action flex flex-col sm:flex-row items-center justify-center gap-2 px-2.5 py-2 sm:py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 group active:scale-95 transition-all cursor-pointer min-w-0"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-400 border border-rose-500/20 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                <ClipboardList className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
              </div>
              <span className="truncate text-[11px] sm:text-xs">Create Exam</span>
            </button>
            <button 
              onClick={() => onNavigate('attendance')} 
              className="btn-glass-pill btn-quick-action flex flex-col sm:flex-row items-center justify-center gap-2 px-2.5 py-2 sm:py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 group active:scale-95 transition-all cursor-pointer min-w-0"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                <UserCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
              </div>
              <span className="truncate text-[11px] sm:text-xs">Attendance</span>
            </button>
            <button 
              onClick={() => onNavigate('communication')} 
              className="btn-glass-pill btn-quick-action flex flex-col sm:flex-row items-center justify-center gap-2 px-2.5 py-2 sm:py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 group active:scale-95 transition-all cursor-pointer min-w-0"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-purple-500/12 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                <Megaphone className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
              </div>
              <span className="truncate text-[11px] sm:text-xs">Announcement</span>
            </button>
          </div>
        </div>
        </DashboardReveal>
      </div>
    </div>
  );
};
